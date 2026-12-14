"""
Central configuration for the Email Sending Tool backend.

All values are read from environment variables, loaded from the
`.env` file in this folder (see .env / .env.example). Edit `.env`,
not this file.
"""

import os
from dotenv import load_dotenv

load_dotenv()  # reads backend/.env if it exists

# ---- SQL Server connection ---------------------------------------------
DB_SERVER = os.environ.get("DB_SERVER", "localhost")
DB_PORT = os.environ.get("DB_PORT", "1433")
DB_NAME = os.environ.get("DB_NAME", "Tesepr_invoice_Demo")
DB_USER = os.environ.get("DB_USER", "sa")
DB_PASSWORD = os.environ.get("DB_PASSWORD", "")
DB_DRIVER = os.environ.get("DB_DRIVER", "{ODBC Driver 17 for SQL Server}")
DB_TRUST_SERVER_CERT = os.environ.get("DB_TRUST_SERVER_CERT", "yes")

# ---- Encryption key -----------------------------------------------------
# Used to encrypt/decrypt the mail-account passwords stored in
# mail_mapping.password_enc. Generate your own with:
#   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
# and put the result in .env as FERNET_KEY.
# There is deliberately no built-in default: a key written in the source
# code would be public, and anyone with it could decrypt stored passwords.
FERNET_KEY = os.environ.get("FERNET_KEY", "").strip()
if not FERNET_KEY or FERNET_KEY.startswith("paste-"):
    raise SystemExit(
        "FERNET_KEY is missing in backend/.env.\n"
        "Generate one with:\n"
        '  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"\n'
        "and add it to backend/.env as FERNET_KEY=<the key>."
    )

# ---- Uploads --------------------------------------------------------------
UPLOAD_FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
MAX_CONTENT_LENGTH = 25 * 1024 * 1024  # 25 MB, covers excel + attachments

ALLOWED_BULK_EXTENSIONS = {"xlsx", "xls", "csv"}

# ---- Flask ------------------------------------------------------------
SECRET_KEY = os.environ.get("SECRET_KEY", "change-this-secret-key")
DEBUG = os.environ.get("FLASK_DEBUG", "1") == "1"

# Port the web app listens on (5000 is used by another app on this machine).
APP_PORT = int(os.environ.get("APP_PORT", "5055"))
