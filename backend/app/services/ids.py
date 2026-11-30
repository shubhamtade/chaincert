import secrets
from datetime import datetime, timezone
from web3 import Web3

ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"


def new_human_id() -> str:
    return f"CC-{datetime.now(timezone.utc).year}-" + "".join(secrets.choice(ALPHABET) for _ in range(6))


def compute_cert_id(issuer_address: str, human_id: str) -> str:
    h = Web3.solidity_keccak(["address", "string"], [Web3.to_checksum_address(issuer_address), human_id]).hex()
    return "0x" + h.removeprefix("0x").lower()
