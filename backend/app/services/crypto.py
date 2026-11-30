import base64
import hashlib
from cryptography.fernet import Fernet
from ..config import settings

_f = Fernet(base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest()))


def encrypt_str(s: str) -> str:
    return _f.encrypt(s.encode()).decode()


def decrypt_str(s: str) -> str:
    return _f.decrypt(s.encode()).decode()
