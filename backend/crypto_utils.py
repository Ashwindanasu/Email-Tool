"""Small helper to encrypt/decrypt the mail-account passwords before they
are stored in MySQL, so plain-text passwords never touch the database."""

from cryptography.fernet import Fernet
import config

_fernet = Fernet(config.FERNET_KEY.encode() if isinstance(config.FERNET_KEY, str) else config.FERNET_KEY)


def encrypt_password(plain_text: str) -> str:
    if not plain_text:
        return ""
    return _fernet.encrypt(plain_text.encode("utf-8")).decode("utf-8")


def decrypt_password(encrypted_text: str) -> str:
    if not encrypted_text:
        return ""
    return _fernet.decrypt(encrypted_text.encode("utf-8")).decode("utf-8")
