"""Chain service: EvmChain (web3.py -> Hardhat/any EVM) and MockChain (Mongo, same semantics as the contract)."""
import asyncio
import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from eth_account import Account
from web3 import Web3

from ..config import settings
from ..db import get_db
from .crypto import decrypt_str

log = logging.getLogger("chaincert.chain")

ZERO = "0x" + "00" * 20
MOCK_ADDRESS = Web3.to_checksum_address("0x" + Web3.keccak(text="chaincert-mock-registry").hex().removeprefix("0x")[:40])

ERROR_MESSAGES = {
    "AlreadyExists": "A certificate with this ID already exists on-chain.",
    "NotFound": "Certificate not found on-chain.",
    "NotOriginalIssuer": "Only the original issuer can revoke this certificate.",
    "AlreadyRevoked": "This certificate is already revoked.",
    "InvalidInput": "The contract rejected the input (invalid ID, hash, expiry or reason).",
    "EnforcedPause": "Issuing and revoking are paused by the platform admin.",
    "ExpectedPause": "The contract is not paused.",
    "AccessControlUnauthorizedAccount": "This account does not have the required role (issuer not approved or no longer active).",
}
# builtin error signatures (used if the ABI lacks them)
BUILTIN_ERRORS = ["AlreadyExists(bytes32)", "NotFound(bytes32)", "NotOriginalIssuer()", "AlreadyRevoked()", "InvalidInput()",
                  "EnforcedPause()", "ExpectedPause()", "AccessControlUnauthorizedAccount(address,bytes32)"]


class ChainError(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def _hex(b) -> str:
    return "0x" + (b.hex() if isinstance(b, (bytes, bytearray)) else bytes(b).hex()).removeprefix("0x").lower()


def _b32(h: str) -> bytes:
    return bytes.fromhex(h[2:] if h.startswith("0x") else h)


def _addr(a: str) -> str:
    return Web3.to_checksum_address(a)


def load_deployment():
    p = Path(settings.DEPLOYMENT_FILE)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None


class EvmChain:
    mode = "evm"

    def __init__(self, deployment: dict):
        self.w3 = Web3(Web3.HTTPProvider(settings.RPC_URL, request_kwargs={"timeout": 30}))
        self.deployment = deployment
        self.chain_id = int(deployment.get("chainId", settings.CHAIN_ID))
        self.contract_address = _addr(deployment["address"])
        self.deployed_at = deployment.get("deployedAt")
        self.abi = deployment["abi"]
        self.contract = self.w3.eth.contract(address=self.contract_address, abi=self.abi)
        self.admin = Account.from_key(settings.ADMIN_PRIVATE_KEY)
        self.admin_address = self.admin.address
        self.offset = 0
        self._lock = threading.Lock()
        self._selectors = {}
        for sig in BUILTIN_ERRORS:
            self._selectors[_hex(Web3.keccak(text=sig))[:10]] = sig.split("(")[0]
        for item in self.abi:
            if item.get("type") == "error":
                sig = f"{item['name']}({','.join(i['type'] for i in item.get('inputs', []))})"
                self._selectors[_hex(Web3.keccak(text=sig))[:10]] = item["name"]

    # ---- helpers (sync) ----
    def _decode_error(self, e: Exception) -> ChainError:
        text = f"{e} {getattr(e, 'args', '')}"
        for m in re.finditer(r"0x[0-9a-fA-F]{8}(?:[0-9a-fA-F]{64})*", text):
            name = self._selectors.get(m.group(0)[:10].lower())
            if name:
                return ChainError(ERROR_MESSAGES.get(name, name))
        low = text.lower()
        if "insufficient funds" in low:
            return ChainError("Signer has insufficient funds for gas.")
        return ChainError(f"Chain call failed: {str(e)[:300]}")

    def _send(self, pk: str, fn=None, raw: dict | None = None) -> dict:
        acct = Account.from_key(pk)
        with self._lock:
            try:
                base = {"from": acct.address, "nonce": self.w3.eth.get_transaction_count(acct.address, "pending"),
                        "chainId": self.chain_id}
                if fn is not None:
                    tx = fn.build_transaction(base)
                else:
                    tx = {**base, **raw}
                signed = acct.sign_transaction(tx)
                h = self.w3.eth.send_raw_transaction(signed.rawTransaction)
                rcpt = self.w3.eth.wait_for_transaction_receipt(h, timeout=60)
            except ChainError:
                raise
            except Exception as e:  # noqa
                raise self._decode_error(e)
        if rcpt["status"] != 1:
            raise ChainError("Transaction reverted on-chain.")
        return {"tx_hash": _hex(h), "block_number": int(rcpt["blockNumber"])}

    def _call(self, fn):
        try:
            return fn.call()
        except Exception as e:  # noqa
            raise self._decode_error(e)

    # ---- sync internals ----
    def _connected(self) -> bool:
        try:
            return self.w3.is_connected()
        except Exception:
            return False

    def _latest_ts(self) -> int:
        return int(self.w3.eth.get_block("latest")["timestamp"])

    def _refresh_offset(self):
        self.offset = max(0, self._latest_ts() - int(time.time()))

    def _info(self) -> dict:
        d = {"mode": "evm", "chain_id": self.chain_id, "contract_address": self.contract_address,
             "rpc_url": settings.RPC_URL, "connected": False, "block_number": None, "paused": None,
             "total_issued": None, "admin_address": self.admin_address}
        if self._connected():
            try:
                d["connected"] = True
                d["block_number"] = int(self.w3.eth.block_number)
                d["paused"] = bool(self.contract.functions.paused().call())
                d["total_issued"] = int(self.contract.functions.totalIssued().call())
            except Exception:
                pass
        return d

    # ---- public async API ----
    def now(self) -> int:
        return int(time.time()) + self.offset

    async def info(self):
        return await asyncio.to_thread(self._info)

    async def chain_now(self) -> int:
        return await asyncio.to_thread(self._latest_ts)

    async def add_issuer(self, address, name, meta_cid=""):
        fn = self.contract.functions.addIssuer(_addr(address), name, meta_cid)
        return await asyncio.to_thread(self._send, settings.ADMIN_PRIVATE_KEY, fn)

    async def remove_issuer(self, address):
        fn = self.contract.functions.removeIssuer(_addr(address))
        return await asyncio.to_thread(self._send, settings.ADMIN_PRIVATE_KEY, fn)

    def _fund(self, address):
        a = _addr(address)
        if self.w3.eth.get_balance(a) >= Web3.to_wei(1, "ether"):
            return {"tx_hash": None, "block_number": None}
        return self._send(settings.ADMIN_PRIVATE_KEY, raw={"to": a, "value": Web3.to_wei(10, "ether"), "gas": 21000,
                                                             "gasPrice": self.w3.eth.gas_price})

    async def fund(self, address):
        return await asyncio.to_thread(self._fund, address)

    async def issue(self, private_key, cert_id, data_hash, file_hash, expires_at, cid):
        fn = self.contract.functions.issue(_b32(cert_id), _b32(data_hash), _b32(file_hash), int(expires_at), cid)
        return await asyncio.to_thread(self._send, private_key, fn)

    async def revoke(self, private_key, cert_id, reason):
        fn = self.contract.functions.revoke(_b32(cert_id), int(reason))
        return await asyncio.to_thread(self._send, private_key, fn)

    def _get_cert(self, cert_id):
        t = self._call(self.contract.functions.getCertificate(_b32(cert_id)))
        if t[2].lower() == ZERO:
            return None
        return {"data_hash": _hex(t[0]), "file_hash": _hex(t[1]), "issuer": t[2], "issued_at": int(t[3]),
                "expires_at": int(t[4]), "revoked_at": int(t[5]), "revoke_reason": int(t[6]), "cid": t[7]}

    async def get_certificate(self, cert_id):
        return await asyncio.to_thread(self._get_cert, cert_id)

    async def verify(self, cert_id, data_hash) -> int:
        return int(await asyncio.to_thread(self._call, self.contract.functions.verify(_b32(cert_id), _b32(data_hash))))

    async def verify_file(self, cert_id, file_hash) -> int:
        return int(await asyncio.to_thread(self._call, self.contract.functions.verifyFile(_b32(cert_id), _b32(file_hash))))

    def _is_issuer(self, address):
        role = self.contract.functions.ISSUER_ROLE().call()
        return bool(self.contract.functions.hasRole(role, _addr(address)).call())

    async def is_issuer(self, address) -> bool:
        return await asyncio.to_thread(self._is_issuer, address)

    async def issuer_active(self, address) -> bool:
        t = await asyncio.to_thread(self._call, self.contract.functions.issuers(_addr(address)))
        return bool(t[2])

    async def paused(self) -> bool:
        return bool(await asyncio.to_thread(self._call, self.contract.functions.paused()))

    async def total_issued(self) -> int:
        return int(await asyncio.to_thread(self._call, self.contract.functions.totalIssued()))

    async def pause(self):
        return await asyncio.to_thread(self._send, settings.ADMIN_PRIVATE_KEY, self.contract.functions.pause())

    async def unpause(self):
        return await asyncio.to_thread(self._send, settings.ADMIN_PRIVATE_KEY, self.contract.functions.unpause())

    def _advance(self, seconds):
        self.w3.provider.make_request("evm_increaseTime", [int(seconds)])
        self.w3.provider.make_request("evm_mine", [])
        self._refresh_offset()

    async def advance_time(self, seconds):
        await asyncio.to_thread(self._advance, seconds)

    async def reset(self):
        pass


class MockChain:
    """Python re-implementation of ChainCertRegistry semantics persisted in Mongo (collection mock_chain)."""
    mode = "mock"

    def __init__(self):
        self.chain_id = settings.CHAIN_ID
        self.contract_address = MOCK_ADDRESS
        self.deployed_at = "mock"
        self.admin_address = Account.from_key(settings.ADMIN_PRIVATE_KEY).address
        self.offset = 0
        self._lock = asyncio.Lock()

    @property
    def col(self):
        return get_db().mock_chain

    async def load(self):
        st = await self.col.find_one({"_id": "state"})
        if not st:
            await self.col.insert_one({"_id": "state", "paused": False, "total_issued": 0, "offset": 0, "block": 1})
            st = {"offset": 0}
        self.offset = int(st.get("offset", 0))

    async def reset(self):
        await self.col.delete_many({})
        await self.load()

    def now(self) -> int:
        return int(time.time()) + self.offset

    async def _tx(self, pk_or_addr_note="") -> dict:
        st = await self.col.find_one_and_update({"_id": "state"}, {"$inc": {"block": 1}}, return_document=True)
        return {"tx_hash": "0x" + os.urandom(32).hex(), "block_number": int(st["block"])}

    async def _state(self):
        return await self.col.find_one({"_id": "state"})

    async def info(self):
        st = await self._state()
        return {"mode": "mock", "chain_id": self.chain_id, "contract_address": self.contract_address,
                "rpc_url": "mock://mongo", "connected": True, "block_number": int(st["block"]), "paused": bool(st["paused"]),
                "total_issued": int(st["total_issued"]), "admin_address": self.admin_address}

    async def chain_now(self) -> int:
        return self.now()

    async def _issuer(self, address):
        return await self.col.find_one({"_id": "issuer:" + address.lower()})

    async def add_issuer(self, address, name, meta_cid=""):
        if not name or address.lower() == ZERO:
            raise ChainError(ERROR_MESSAGES["InvalidInput"])
        await self.col.update_one({"_id": "issuer:" + address.lower()},
                                  {"$set": {"name": name, "meta_cid": meta_cid, "active": True, "role": True,
                                            "added_at": self.now()}}, upsert=True)
        return await self._tx()

    async def remove_issuer(self, address):
        await self.col.update_one({"_id": "issuer:" + address.lower()}, {"$set": {"active": False, "role": False}}, upsert=True)
        return await self._tx()

    async def fund(self, address):
        return {"tx_hash": None, "block_number": None}

    async def issue(self, private_key, cert_id, data_hash, file_hash, expires_at, cid):
        sender = Account.from_key(private_key).address
        async with self._lock:
            iss = await self._issuer(sender)
            if not iss or not iss.get("role"):
                raise ChainError(ERROR_MESSAGES["AccessControlUnauthorizedAccount"])
            if (await self._state())["paused"]:
                raise ChainError(ERROR_MESSAGES["EnforcedPause"])
            z = "0x" + "00" * 32
            if cert_id == z or data_hash == z:
                raise ChainError(ERROR_MESSAGES["InvalidInput"])
            if expires_at and expires_at <= self.now():
                raise ChainError(ERROR_MESSAGES["InvalidInput"])
            if await self.col.find_one({"_id": "cert:" + cert_id}):
                raise ChainError(ERROR_MESSAGES["AlreadyExists"])
            await self.col.insert_one({"_id": "cert:" + cert_id, "data_hash": data_hash, "file_hash": file_hash,
                                       "issuer": sender, "issued_at": self.now(), "expires_at": int(expires_at),
                                       "revoked_at": 0, "revoke_reason": 0, "cid": cid})
            await self.col.update_one({"_id": "state"}, {"$inc": {"total_issued": 1}})
            return await self._tx()

    async def revoke(self, private_key, cert_id, reason):
        sender = Account.from_key(private_key).address
        async with self._lock:
            if (await self._state())["paused"]:
                raise ChainError(ERROR_MESSAGES["EnforcedPause"])
            c = await self.col.find_one({"_id": "cert:" + cert_id})
            if not c:
                raise ChainError(ERROR_MESSAGES["NotFound"])
            if c["issuer"].lower() != sender.lower():
                raise ChainError(ERROR_MESSAGES["NotOriginalIssuer"])
            if c["revoked_at"]:
                raise ChainError(ERROR_MESSAGES["AlreadyRevoked"])
            if reason < 1 or reason > 5:
                raise ChainError(ERROR_MESSAGES["InvalidInput"])
            await self.col.update_one({"_id": "cert:" + cert_id}, {"$set": {"revoked_at": self.now(), "revoke_reason": int(reason)}})
            return await self._tx()

    async def get_certificate(self, cert_id):
        c = await self.col.find_one({"_id": "cert:" + cert_id})
        if not c:
            return None
        return {k: c[k] for k in ("data_hash", "file_hash", "issuer", "issued_at", "expires_at", "revoked_at", "revoke_reason", "cid")}

    async def _status(self, c) -> int:
        if c["revoked_at"]:
            return 2
        if c["expires_at"] and self.now() > c["expires_at"]:
            return 3
        iss = await self._issuer(c["issuer"])
        if not iss or not iss.get("active"):
            return 5
        return 1

    async def verify(self, cert_id, data_hash) -> int:
        c = await self.col.find_one({"_id": "cert:" + cert_id})
        if not c:
            return 0
        if c["data_hash"] != data_hash:
            return 4
        return await self._status(c)

    async def verify_file(self, cert_id, file_hash) -> int:
        c = await self.col.find_one({"_id": "cert:" + cert_id})
        if not c:
            return 0
        if c["file_hash"] != file_hash:
            return 4
        return await self._status(c)

    async def is_issuer(self, address) -> bool:
        i = await self._issuer(address)
        return bool(i and i.get("role"))

    async def issuer_active(self, address) -> bool:
        i = await self._issuer(address)
        return bool(i and i.get("active"))

    async def paused(self) -> bool:
        return bool((await self._state())["paused"])

    async def total_issued(self) -> int:
        return int((await self._state())["total_issued"])

    async def pause(self):
        if await self.paused():
            raise ChainError(ERROR_MESSAGES["EnforcedPause"])
        await self.col.update_one({"_id": "state"}, {"$set": {"paused": True}})
        return await self._tx()

    async def unpause(self):
        if not await self.paused():
            raise ChainError(ERROR_MESSAGES["ExpectedPause"])
        await self.col.update_one({"_id": "state"}, {"$set": {"paused": False}})
        return await self._tx()

    async def advance_time(self, seconds):
        self.offset += int(seconds)
        await self.col.update_one({"_id": "state"}, {"$set": {"offset": self.offset}})


_chain = None


def get_chain():
    if _chain is None:
        raise RuntimeError("Chain service not initialised")
    return _chain


async def _evm_available() -> EvmChain | None:
    dep = load_deployment()
    if not dep or "address" not in dep or "abi" not in dep:
        return None
    try:
        c = EvmChain(dep)
        if not await asyncio.to_thread(c._connected):
            return None
        code = await asyncio.to_thread(c.w3.eth.get_code, c.contract_address)
        if not code or len(code) == 0:
            return None
        await asyncio.to_thread(c._refresh_offset)
        return c
    except Exception as e:  # noqa
        log.warning("EVM chain unavailable: %s", e)
        return None


async def init_chain():
    global _chain
    mode = settings.CHAIN_MODE.lower()
    chain = None
    if mode in ("auto", "evm"):
        chain = await _evm_available()
        if chain is None and mode == "evm":
            log.error("CHAIN_MODE=evm but RPC/deployment/contract is unavailable; falling back to mock")
    if chain is None:
        chain = MockChain()
        await chain.load()
    _chain = chain
    log.info("Chain mode: %s (%s)", chain.mode, chain.contract_address)
    try:
        await sync_chain(chain)
    except Exception:
        log.exception("Chain replay failed")
    return chain


async def _needs_replay(chain, st, issuers, n_certs) -> bool:
    if not issuers and not n_certs:
        return False
    if not st or st.get("contract_address") != chain.contract_address or st.get("deployed_at") != chain.deployed_at:
        return True
    if chain.mode == "evm":
        for i in issuers:
            if i.get("active") and not await chain.issuer_active(i["address"]):
                return True
        if n_certs and await chain.total_issued() == 0:
            return True
    return False


async def sync_chain(chain):
    """Replay Mongo state onto a fresh chain (Hardhat is in-memory; address is identical after restart)."""
    db = get_db()
    st = await db.sync_state.find_one({"key": "chain"})
    issuers = await db.issuers.find({}).to_list(None)
    n_certs = await db.certificates.count_documents({})
    if await _needs_replay(chain, st, issuers, n_certs):
        t0 = time.time()
        log.info("Replaying %d issuers / %d certificates onto %s chain", len(issuers), n_certs, chain.mode)
        if chain.mode == "mock":
            await chain.reset()
        now = await chain.chain_now()
        needs_advance = False
        for i in issuers:
            try:
                await chain.fund(i["address"])
                await chain.add_issuer(i["address"], i["name"], "")
            except ChainError as e:
                log.warning("replay add_issuer %s: %s", i["address"], e.message)
        n_ok = 0
        async for c in db.certificates.find({}).sort("issued_at", 1):
            iss = next((i for i in issuers if i["address"] == c["issuer_address"]), None)
            if not iss:
                continue
            pk = decrypt_str(iss["enc_private_key"])
            exp = c.get("expires_at") or 0
            if exp and exp <= now + 5:
                exp = now + 30
                needs_advance = True
            try:
                r = await chain.issue(pk, c["cert_id"], c["data_hash"], c["file_hash"], exp, c["cid"])
            except ChainError as e:
                log.warning("replay issue %s: %s", c["human_id"], e.message)
                continue
            upd = {"tx_hash": r["tx_hash"], "block_number": r["block_number"], "chain_id": chain.chain_id,
                   "chain_mode": chain.mode, "contract_address": chain.contract_address}
            if exp != (c.get("expires_at") or 0):
                upd["expires_at"] = c["expires_at"]  # keep original in Mongo
            if c.get("revoked_at"):
                try:
                    rr = await chain.revoke(pk, c["cert_id"], c.get("revoke_reason") or 5)
                    upd["revoke_tx"] = rr["tx_hash"]
                except ChainError as e:
                    log.warning("replay revoke %s: %s", c["human_id"], e.message)
            await db.certificates.update_one({"_id": c["_id"]}, {"$set": upd})
            n_ok += 1
        for i in issuers:
            if not i.get("active"):
                try:
                    await chain.remove_issuer(i["address"])
                except ChainError:
                    pass
        if needs_advance:
            await chain.advance_time(60)
        log.info("Replay done: %d certificates in %.1fs", n_ok, time.time() - t0)
    await db.sync_state.update_one({"key": "chain"}, {"$set": {"key": "chain", "contract_address": chain.contract_address,
                                                             "chain_id": chain.chain_id, "deployed_at": chain.deployed_at,
                                                             "mode": chain.mode,
                                                             "synced_at": datetime.now(timezone.utc)}}, upsert=True)
