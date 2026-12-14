"""Background launcher for MailDesk (no terminal window).

Run with pythonw.exe (the windowless Python), e.g. from the Windows
Startup folder, so the server starts automatically when you log in:

    venv\\Scripts\\pythonw.exe run_server.pyw

- Output goes to backend/logs/server.log instead of a terminal.
- If MailDesk is already running on its port, this exits quietly
  (so it never starts twice).
- Debug/auto-reload is turned off here; use `python app.py` while
  developing.
"""

import os
import socket
import sys
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
sys.path.insert(0, HERE)

# Send all output to a log file (pythonw has no console).
LOG_DIR = os.path.join(HERE, "logs")
os.makedirs(LOG_DIR, exist_ok=True)
log = open(os.path.join(LOG_DIR, "server.log"), "a", encoding="utf-8", buffering=1)
sys.stdout = sys.stderr = log
print(f"\n===== MailDesk starting {datetime.now():%Y-%m-%d %H:%M:%S} =====")

# Background mode: no debugger, no auto-reloader. Real environment
# variables win over .env, so this overrides FLASK_DEBUG=1 in .env.
os.environ["FLASK_DEBUG"] = "0"

import config  # noqa: E402  (reads .env)


def already_running(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


if already_running(config.APP_PORT):
    print(f"Port {config.APP_PORT} is already in use - MailDesk is probably running. Exiting.")
    sys.exit(0)

from app import app  # noqa: E402
from schema import ensure_schema  # noqa: E402

ensure_schema()
print(f"Serving on http://localhost:{config.APP_PORT}")
app.run(host="0.0.0.0", port=config.APP_PORT, debug=False, use_reloader=False)
