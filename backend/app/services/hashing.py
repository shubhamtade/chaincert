import json
from web3 import Web3


def keccak_hex(data: bytes) -> str:
    return "0x" + Web3.keccak(data).hex().removeprefix("0x").lower()


def canonical_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def hash_metadata(meta: dict) -> str:
    return keccak_hex(canonical_json(meta).encode("utf-8"))
