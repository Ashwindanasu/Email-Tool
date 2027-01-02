import os
import csv
import hmac
import html
import io
import json
import re
import subprocess
import sys
import time
import uuid
from datetime import timedelta
from urllib.parse import urlparse

from flask import Flask, request, jsonify, send_from_directory, send_file, Response, session, redirect
from werkzeug.utils import secure_filename

import config
import db
from crypto_utils import encrypt_password, decrypt_password
from mailer import send_email, _DATA_IMG_RE
from bulk_parser import parse_bulk_file, BulkFileError
from schema import ensure_schema

FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend")

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = config.MAX_CONTENT_LENGTH
app.secret_key = config.SECRET_KEY
app.config.update(
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),  # stay logged in on the phone app
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
)

os.makedirs(config.UPLOAD_FOLDER, exist_ok=True)

# Mail merge: {{Column}} in the subject / body is replaced with that
# recipient's value from the uploaded Excel row (column names: any case).
MERGE_RE = re.compile(r"\{\{\s*([^{}]+?)\s*\}\}")


def _merge(text, fields, html_body):
    lookup = {str(k).strip().lower(): "" if v is None else str(v) for k, v in fields.items()}

    def repl(m):
        key = m.group(1)
        if html_body:  # in HTML a column like "R&D" arrives as "R&amp;D"
            key = html.unescape(re.sub(r"<[^>]+>", "", key))
        value = lookup.get(key.strip().lower(), "")
        return html.escape(value) if html_body else value

    return MERGE_RE.sub(repl, text)


# ---------------------------------------------------------------- login --
# Every page and /api/ call needs a logged-in session. Only the login page
# and the files needed to show it / install the app are public.
PUBLIC_PATHS = {"/login", "/logout", "/manifest.webmanifest", "/sw.js", "/favicon.ico", "/offline.html"}
PUBLIC_PREFIXES = ("/css/", "/icons/", "/js/pwa.js")
PROTECTED_PAGES = {"/", "/mapping", "/email-sent", "/history", "/mapping.html", "/email.html", "/history.html"}

_failed = {}          # ip -> [count, first_failure_time]
_MAX_FAILS, _LOCK_SECONDS = 5, 300


def _client_ip():
    # Behind the Cloudflare tunnel every request comes from 127.0.0.1;
    # Cloudflare passes the real visitor address in this header.
    if request.remote_addr in ("127.0.0.1", "::1"):
        return request.headers.get("CF-Connecting-IP", request.remote_addr)
    return request.remote_addr


def _safe_next(target):
    """Only allow redirects back into this site after login."""
    if not target:
        return "/email-sent"
    p = urlparse(target)
    if p.scheme or p.netloc or not target.startswith("/") or target.startswith("//"):
        return "/email-sent"
    return target


@app.before_request
def require_login():
    path = request.path
    if path in PUBLIC_PATHS or path.startswith(PUBLIC_PREFIXES):
        return None
    if session.get("auth"):
        return None
    if path.startswith("/api/"):
        return jsonify({"ok": False, "error": "Please log in again.", "login_required": True}), 401
    if path in PROTECTED_PAGES:
        return redirect("/login?next=" + path)
    return None  # other static files (js/css) hold no data


@app.route("/login", methods=["GET"])
def login_page():
    if session.get("auth"):
        return redirect(_safe_next(request.args.get("next")))
    return send_from_directory(FRONTEND_DIR, "login.html")


@app.route("/login", methods=["POST"])
def login_submit():
    ip = _client_ip()
    now = time.time()
    count, first = _failed.get(ip, [0, now])
    if now - first > _LOCK_SECONDS:
        count, first = 0, now
    if count >= _MAX_FAILS:
        wait = int(_LOCK_SECONDS - (now - first)) + 1
        return jsonify({"ok": False, "error": f"Too many wrong tries. Try again in {wait // 60 + 1} min."}), 429

    data = request.get_json(silent=True) or {}
    password = str(data.get("password") or "")
    if hmac.compare_digest(password.encode(), config.APP_PASSWORD.encode()):
        _failed.pop(ip, None)
        session.clear()
        session.permanent = True
        session["auth"] = True
        return jsonify({"ok": True, "next": _safe_next(data.get("next"))})

    _failed[ip] = [count + 1, first]
    time.sleep(0.6)  # slow down guessing
    left = _MAX_FAILS - count - 1
    return jsonify({"ok": False, "error": "Wrong password." + (f" {left} tries left." if left <= 2 else "")}), 401


@app.route("/logout", methods=["GET", "POST"])
def logout():
    session.clear()
    return redirect("/login")


# ---------------------------------------------------------------- pages --
@app.route("/")
def home_page():
    return redirect("/email-sent")   # MailDesk opens on Compose Email


@app.route("/mapping")
def mapping_page():
    return send_from_directory(FRONTEND_DIR, "mapping.html")


@app.route("/email-sent")
def email_sent_page():
    return send_from_directory(FRONTEND_DIR, "email.html")


@app.route("/history")
def history_page():
    return send_from_directory(FRONTEND_DIR, "history.html")


# ------------------------------------------------- installable app (PWA) --
@app.route("/manifest.webmanifest")
def web_manifest():
    resp = send_from_directory(FRONTEND_DIR, "manifest.webmanifest", mimetype="application/manifest+json")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.route("/sw.js")
def service_worker():
    # Served from the site root so it can control every page; never cached,
    # so a new version is picked up straight away.
    resp = send_from_directory(FRONTEND_DIR, "sw.js", mimetype="application/javascript")
    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    resp.headers["Service-Worker-Allowed"] = "/"
    return resp


@app.route("/favicon.ico")
def favicon():
    return send_from_directory(os.path.join(FRONTEND_DIR, "icons"), "favicon.png", mimetype="image/png")


# ----------------------------------------------------------- mapping API --
@app.route("/api/mapping", methods=["POST"])
def create_mapping():
    data = request.get_json(force=True, silent=True) or {}
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""
    host_name = (data.get("host_name") or "").strip()
    smtp_port = int(data.get("smtp_port") or 587)
    use_tls = 1 if data.get("use_tls", True) else 0

    if not all([username, email, password, host_name]):
        return jsonify({"ok": False, "error": "Username, Email, Password and Host Name are all required."}), 400

    try:
        enc = encrypt_password(password)
        existing = db.fetch_one("SELECT id FROM mail_mapping WHERE email = ?", (email,))
        if existing:
            db.execute(
                """UPDATE mail_mapping
                   SET username = ?, password_enc = ?, host_name = ?, smtp_port = ?, use_tls = ?
                   WHERE email = ?""",
                (username, enc, host_name, smtp_port, use_tls, email),
            )
        else:
            db.execute(
                """INSERT INTO mail_mapping
                   (username, email, password_enc, host_name, smtp_port, use_tls)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (username, email, enc, host_name, smtp_port, use_tls),
            )
        return jsonify({"ok": True})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/api/mapping/list", methods=["GET"])
def list_mapping():
    rows = db.fetch_all(
        "SELECT id, username, email, host_name FROM mail_mapping ORDER BY created_at DESC"
    )
    return jsonify({"ok": True, "data": rows})


# ------------------------------------------------- local folder picker --
# "Upload Folder" on the Bulk File page. A browser folder picker always makes
# Chrome/Edge ask "Upload N files to this site?", and a page can't turn that off.
# When the browser runs on this same PC, the server opens the Windows folder
# window itself and hands the files to the page, so the browser never asks.
# Only for a browser on this PC: not over the LAN and not through the Cloudflare
# tunnel (those requests carry CF-Connecting-IP), and files can only be read
# from the folder that was just picked.
_PICKED = {}   # token -> folder picked in the Windows folder window
_PICK_SCRIPT = r'''
import sys, tkinter as tk
from tkinter import filedialog
root = tk.Tk()
root.attributes("-alpha", 0.0)
root.attributes("-topmost", True)
root.geometry(f"1x1+{max(0, root.winfo_screenwidth() // 2 - 350)}+{max(0, root.winfo_screenheight() // 2 - 240)}")
root.update()
p = filedialog.askdirectory(parent=root, title="Choose the Bulk File folder", mustexist=True)
root.destroy()
sys.stdout.buffer.write((p or "").encode("utf-8"))
'''
_SKIP_LOCAL = re.compile(r"^(\.|~\$)|^(thumbs\.db|desktop\.ini)$", re.I)
_MAX_LOCAL_FILES = 3000


def _is_local_browser():
    return (request.remote_addr in ("127.0.0.1", "::1")
            and not request.headers.get("CF-Connecting-IP")
            and not request.headers.get("X-Forwarded-For")
            and request.host.split(":")[0] in ("localhost", "127.0.0.1"))


@app.route("/api/local/pick-folder", methods=["POST"])
def pick_local_folder():
    if not _is_local_browser():
        return jsonify({"ok": False, "error": "not_local"}), 403
    exe = sys.executable
    if exe.lower().endswith("pythonw.exe"):   # need stdout from the helper
        exe = exe[:-len("pythonw.exe")] + "python.exe"
    try:
        out = subprocess.run([exe, "-c", _PICK_SCRIPT], capture_output=True, timeout=900,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        return jsonify({"ok": True, "cancelled": True})
    folder = out.stdout.decode("utf-8", "replace").strip()
    if not folder:
        if out.returncode:
            return jsonify({"ok": False, "error": "not_local"}), 500
        return jsonify({"ok": True, "cancelled": True})
    folder = os.path.realpath(folder)
    files = []
    for base, dirs, names in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for n in sorted(names):
            if _SKIP_LOCAL.search(n):
                continue
            full = os.path.join(base, n)
            try:
                size = os.path.getsize(full)
            except OSError:
                continue
            files.append({"rel": os.path.relpath(full, folder).replace("\\", "/"), "size": size})
            if len(files) > _MAX_LOCAL_FILES:
                return jsonify({"ok": False, "error": f"That folder has more than {_MAX_LOCAL_FILES} files."}), 400
    token = uuid.uuid4().hex
    _PICKED[token] = folder
    while len(_PICKED) > 20:
        _PICKED.pop(next(iter(_PICKED)))
    return jsonify({"ok": True, "token": token, "name": os.path.basename(folder) or folder, "files": files})


@app.route("/api/local/file", methods=["GET"])
def local_file():
    if not _is_local_browser():
        return jsonify({"ok": False, "error": "not_local"}), 403
    folder = _PICKED.get(request.args.get("t", ""))
    if not folder:
        return jsonify({"ok": False, "error": "Pick the folder again."}), 404
    full = os.path.realpath(os.path.join(folder, request.args.get("p", "")))
    if not full.startswith(folder.rstrip("\\/") + os.sep) or not os.path.isfile(full):
        return jsonify({"ok": False, "error": "File not found."}), 404
    return send_file(full, download_name=os.path.basename(full), max_age=0)


# --------------------------------------------------------- bulk upload --
@app.route("/api/bulk-upload", methods=["POST"])
def bulk_upload():
    if "file" not in request.files:
        return jsonify({"ok": False, "error": "No file received."}), 400

    file = request.files["file"]
    filename = secure_filename(file.filename or "")
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext not in config.ALLOWED_BULK_EXTENSIONS:
        return jsonify({"ok": False, "error": "Only .xlsx, .xls or .csv files are supported."}), 400

    try:
        records, columns = parse_bulk_file(file, filename)   # emails only from the "Email ID" column
        return jsonify({"ok": True, "count": len(records), "records": records, "columns": columns})
    except BulkFileError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "error": f"Could not read file: {exc}"}), 500


# ----------------------------------------------------------- send email --
@app.route("/api/send-email", methods=["POST"])
def api_send_email():
    form = request.form
    from_email = (form.get("from_email") or "").strip()
    # name shown in the inbox; may hold {{Column}} so each person sees their own
    from_name = " ".join((form.get("from_name") or "").split())[:200]
    subject =(form.get("subject") or "").strip()
    body_html = form.get("body") or ""
    cc = (form.get("cc") or "").strip() or None
    bcc = (form.get("bcc") or "").strip() or None

    try:
        to_list = json.loads(form.get("to_list") or "[]")
    except json.JSONDecodeError:
        to_list = []

    try:
        bulk_list = json.loads(form.get("bulk_list") or "[]")
    except json.JSONDecodeError:
        bulk_list = []

    if not from_email or not subject or not body_html:
        return jsonify({"ok": False, "error": "From, Subject and Body are mandatory."}), 400
    if not to_list and not bulk_list:
        return jsonify({"ok": False, "error": "Add at least one recipient or a bulk upload list."}), 400
    if not bulk_list and (MERGE_RE.search(subject) or MERGE_RE.search(body_html) or MERGE_RE.search(from_name)):
        return jsonify({"ok": False, "error": "Fields like {{Name}} need a Bulk Upload list to fill them in."}), 400

    mapping = db.fetch_one("SELECT * FROM mail_mapping WHERE email = ?", (from_email,))
    if not mapping:
        return jsonify({"ok": False, "error": "Unknown From address. Create it on the Mapping page first."}), 400

    password = decrypt_password(mapping["password_enc"])

    attachments = []
    for f in request.files.getlist("attachments"):
        if f and f.filename:
            # keep only the file's own name ("Folder/sub/1.pdf" -> "1.pdf")
            own_name = f.filename.replace("\\", "/").rsplit("/", 1)[-1]
            attachments.append({"filename": secure_filename(own_name), "data": f.read()})
    # static : every attached file goes to every bulk recipient
    # dynamic: each bulk record lists in "attach" the indexes of its own files
    #          (the page matched the Excel "File Name" column to the attachments)
    attach_mode = "dynamic" if form.get("attach_mode") == "dynamic" and bulk_list else "static"
    if attach_mode == "dynamic" and not attachments:
        return jsonify({"ok": False, "error": "Dynamic attachments: attach the files first."}), 400

    results = {"sent": 0, "failed": 0, "errors": []}
    batch_id = str(uuid.uuid4())  # groups every email from this one Send click (History page)

    def _names(atts):
        return ", ".join(a["filename"] for a in atts)[:1000] or None  # compose_email.attachments is NVARCHAR(1000)

    logged = {"images": False}

    def _log(to_email, name, source, status, error=None, subj=None, body=None, att_names=None):
        content = body or body_html
        # Pictures in the body are stored once per send (the first row, which
        # History shows); later rows skip them so a bulk send doesn't repeat them.
        if logged["images"]:
            content = _DATA_IMG_RE.sub('src=""', content)
        elif _DATA_IMG_RE.search(content):
            logged["images"] = True
        db.execute(
            """INSERT INTO compose_email
               (mapping_id, from_email, to_email, recipient_name, cc_email, bcc_email, subject,
                content, attachments, source, status, error_message, batch_id)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (mapping["id"], from_email, to_email[:190], (name or "")[:200] or None, cc, bcc,
             subj or subject, content, att_names, source, status,
             error[:1000] if error else None, batch_id),
        )

    def _do_send(to_emails, source, names=None, fields=None, atts=None):
        """Send one email to to_emails (a list) and log one History row per address.

        fields (bulk only): this person's Excel row, filled into {{Column}} placeholders.
        atts: the files for this email (default: every attached file)."""
        names = names or {}
        atts = attachments if atts is None else atts
        subj, body, sender = subject, body_html, from_name
        if fields is not None:
            subj = _merge(subject, fields, html_body=False)
            body = _merge(body_html, fields, html_body=True)
            sender = _merge(from_name, fields, html_body=False)
        try:
            send_email(
                host=mapping["host_name"], port=mapping["smtp_port"], use_tls=bool(mapping["use_tls"]),
                username=mapping["email"], password=password, from_email=from_email,
                to_email=", ".join(to_emails), subject=subj, html_body=body, cc=cc, bcc=bcc,
                attachments=atts, from_name=sender,
            )
            status, error = "Success", None
        except Exception as exc:
            status, error = "Failed", str(exc)

        for addr in to_emails:
            try:
                _log(addr, names.get(addr), source, status, error, subj, body, _names(atts))
            except Exception as log_exc:  # a logging problem must not hide the send result
                print(f"[history] could not log {addr}: {log_exc}")
            if status == "Success":
                results["sent"] += 1
            else:
                results["failed"] += 1
                results["errors"].append(f"{addr}: {error}")

    if bulk_list:
        # Mail-merge style: one individual email per bulk recipient.
        for rec in bulk_list:
            addr = rec.get("email") if isinstance(rec, dict) else rec
            name = (rec.get("name") or "").strip() if isinstance(rec, dict) else ""
            fields = rec.get("fields") if isinstance(rec, dict) and isinstance(rec.get("fields"), dict) else {}
            # {{Name}} / {{Email}} also work when the sheet has no such column title
            fields = {"Name": name, "Email": addr, **{k: v for k, v in fields.items() if v not in (None, "")}}
            if not addr:
                continue
            atts = attachments
            if attach_mode == "dynamic":
                idxs = rec.get("attach") if isinstance(rec, dict) else None
                idxs = [i for i in (idxs or []) if isinstance(i, int) and 0 <= i < len(attachments)]
                atts = [attachments[i] for i in dict.fromkeys(idxs)]
            _do_send([addr], "bulk", {addr: name}, fields, atts)
    else:
        # Normal send: all manually typed recipients together in one email.
        _do_send(to_list, "manual")

    results["batch_id"] = batch_id
    return jsonify({"ok": results["failed"] == 0, **results})


# -------------------------------------------------------------- history --
# compose_email.sent_at is stored in UTC (DEFAULT SYSUTCDATETIME()).
# Show it, and filter by date, in Indian time (IST = UTC+5:30, no daylight saving).
IST_OFFSET = timedelta(hours=5, minutes=30)
IST_MINUTES = 330


def _fmt_dt(dt):
    return (dt + IST_OFFSET).strftime("%Y-%m-%d %H:%M:%S") if dt else None


@app.route("/api/history", methods=["GET"])
def api_history():
    """One row per Send click, newest first, with sent / failed counts."""
    search = (request.args.get("search") or "").strip()
    status = (request.args.get("status") or "").strip().lower()  # '', 'failed', 'success'
    date_from = (request.args.get("date_from") or "").strip()
    date_to = (request.args.get("date_to") or "").strip()
    try:
        page = max(int(request.args.get("page") or 1), 1)
        page_size = min(max(int(request.args.get("page_size") or 25), 1), 200)
    except ValueError:
        page, page_size = 1, 25

    where, params = ["batch_id IS NOT NULL"], []
    if date_from:
        # Midnight IST of the chosen day, converted back to UTC.
        where.append(f"sent_at >= DATEADD(minute, -{IST_MINUTES}, CAST(CAST(? AS date) AS datetime2))")
        params.append(date_from)
    if date_to:
        where.append(f"sent_at < DATEADD(minute, -{IST_MINUTES}, "
                     "DATEADD(day, 1, CAST(CAST(? AS date) AS datetime2)))")
        params.append(date_to)
    if search:
        like = f"%{search}%"
        where.append(
            "batch_id IN (SELECT batch_id FROM compose_email WHERE subject LIKE ? OR from_email LIKE ? "
            "OR to_email LIKE ? OR recipient_name LIKE ? OR attachments LIKE ?)"
        )
        params += [like, like, like, like, like]
    having = ""
    if status == "failed":
        having = "HAVING SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) > 0"
    elif status == "success":
        having = "HAVING SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) = 0"

    grouped = f"""
        SELECT batch_id,
               MIN(sent_at) AS started_at, MAX(sent_at) AS finished_at,
               MAX(from_email) AS from_email, MAX(subject) AS subject, MAX(source) AS source,
               MAX(attachments) AS attachments,
               COUNT(DISTINCT attachments) AS att_kinds,
               SUM(CASE WHEN attachments IS NOT NULL THEN 1 ELSE 0 END) AS att_rows,
               COUNT(*) AS total,
               SUM(CASE WHEN status = 'Success' THEN 1 ELSE 0 END) AS sent,
               SUM(CASE WHEN status = 'Failed'  THEN 1 ELSE 0 END) AS failed
        FROM compose_email
        WHERE {' AND '.join(where)}
        GROUP BY batch_id
        {having}"""

    try:
        totals = db.fetch_one(
            f"""SELECT COUNT(*) AS sends, ISNULL(SUM(total), 0) AS total,
                       ISNULL(SUM(sent), 0) AS sent, ISNULL(SUM(failed), 0) AS failed
                FROM ({grouped}) g""",
            params,
        )
        rows = db.fetch_all(
            f"{grouped} ORDER BY MIN(sent_at) DESC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY",
            params + [(page - 1) * page_size, page_size],
        )
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500

    for r in rows:
        r["started_at"] = _fmt_dt(r["started_at"])
        r["finished_at"] = _fmt_dt(r["finished_at"])
    return jsonify({"ok": True, "page": page, "page_size": page_size, "totals": totals, "data": rows})


def _batch_rows(batch_id):
    return db.fetch_all(
        """SELECT id, to_email, recipient_name, status, error_message, sent_at, attachments
           FROM compose_email WHERE batch_id = ? ORDER BY id""",
        (batch_id,),
    )


@app.route("/api/history/<batch_id>", methods=["GET"])
def api_history_detail(batch_id):
    """Every recipient of one send, with Success / Failed and the error."""
    try:
        meta = db.fetch_one(
            """SELECT TOP 1 from_email, subject, cc_email, bcc_email, attachments, source, content
               FROM compose_email WHERE batch_id = ? ORDER BY id""",
            (batch_id,),
        )
        if not meta:
            return jsonify({"ok": False, "error": "Send not found."}), 404
        rows = _batch_rows(batch_id)
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500
    for r in rows:
        r["sent_at"] = _fmt_dt(r["sent_at"])
    return jsonify({"ok": True, "meta": meta, "recipients": rows})


@app.route("/api/history/<batch_id>/export", methods=["GET"])
def api_history_export(batch_id):
    """Download one send's recipient list (with status) as a CSV file."""
    status = (request.args.get("status") or "").strip().lower()
    rows = _batch_rows(batch_id)
    if status in ("success", "failed"):
        rows = [r for r in rows if r["status"].lower() == status]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["#", "Name", "Email", "Files", "Status", "Error", "Sent At (IST)"])
    for i, r in enumerate(rows, 1):
        w.writerow([i, r["recipient_name"] or "", r["to_email"], r["attachments"] or "", r["status"],
                    r["error_message"] or "", _fmt_dt(r["sent_at"]) or ""])
    suffix = f"-{status}" if status in ("success", "failed") else ""
    return Response(
        "﻿" + buf.getvalue(),  # BOM so Excel opens it as UTF-8
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename=send-history{suffix}.csv"},
    )


if __name__ == "__main__":
    # With debug on, Flask starts twice (reloader); upgrade the schema only once.
    if not config.DEBUG or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        ensure_schema()
    app.run(host="0.0.0.0", port=config.APP_PORT, debug=config.DEBUG)
