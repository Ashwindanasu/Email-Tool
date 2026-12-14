# MailDesk — Mapping + Bulk Email Sender

Frontend: HTML / CSS / JS (no build step)
Backend: Python (Flask)
Database: Microsoft SQL Server

## 1. Database

Run `database_mssql.sql` (shipped separately from this zip) in SSMS,
connected to your **Tesepr_invoice_Demo** database. It creates two
tables there:
- `dbo.mail_mapping` — the configurations saved from the Mapping page
- `dbo.compose_email` — one row per email actually sent (history/auditing)

## 2. Backend

You need the **ODBC Driver for SQL Server** installed on the machine
running this app (Driver 17 or 18). On Windows it's usually already
present; otherwise download it from Microsoft.

```
cd backend
python -m venv venv
venv\Scripts\activate        # Linux/Mac: source venv/bin/activate
pip install -r requirements.txt
```

### Configure `.env`

Copy `backend/.env.example` to `backend/.env`, then open it and fill in
your real values:

```
DB_SERVER=localhost
DB_PORT=1433
DB_NAME=Tesepr_invoice_Demo
DB_USER=sa
DB_PASSWORD=your_sql_server_password
DB_DRIVER={ODBC Driver 17 for SQL Server}
DB_TRUST_SERVER_CERT=yes

FERNET_KEY=paste-your-generated-key-here
SECRET_KEY=any-long-random-text

FLASK_DEBUG=1
```

- `DB_SERVER` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` — your
  SQL Server login. If you connect with Windows Authentication instead,
  tell me and I'll switch the connection string to use Trusted_Connection.
- `DB_DRIVER` — must exactly match an ODBC driver installed on this
  machine. Check the installed name by running, in PowerShell:
  `Get-OdbcDriver | Where-Object {$_.Name -like "*SQL Server*"}`
- `FERNET_KEY` — generate your own, don't keep the sample value:
  ```
  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
  ```
  (mail-account passwords are encrypted with this key before being
  stored in `mail_mapping.password_enc` — replace the key and back it
  up; a lost key means stored passwords can't be decrypted.)

`.env.example` is the same file without real-looking defaults, kept as
a template — `.env` is the one the app actually reads (via
`python-dotenv`, in `config.py`). Don't commit `.env` to source control
once it holds real credentials.

Run it:

```
python app.py
```

The app serves both the API and the frontend at **http://localhost:5055**.

## 3. Using the tool

1. Open `http://localhost:5055/` (Mapping page) and add one or more mail
   accounts: Username, Configuration Mail ID, Password, Host Name
   (SMTP host — e.g. `smtp.gmail.com`). It connects over STARTTLS on
   port 587.
2. Open **Compose Email** from the top tab. Pick a **From** address —
   the dropdown is populated from what you saved on the Mapping page.
3. Type recipients into **To** (press Enter/comma after each address),
   or click **Bulk Upload** to pick an `.xlsx`/`.xls`/`.csv` file. Once
   it's parsed, a **View List (N)** button appears — click it to review
   the full recipient list in a full-screen table before sending.
4. Fill in **Subject** and the message body (basic rich-text toolbar:
   bold/italic/underline, font, size, color, link, bullet list).
   Attach files with the paperclip icon.
5. Click **Send**.
   - If a **Bulk Upload** list is loaded, one individual email is sent
     to each person on that list (same subject/body/attachments/Cc/Bcc).
   - Otherwise, a single email is sent to everyone in the To chip list.
   - Every attempt is written to `dbo.compose_email` with
     `status = 'Success'` or `'Failed'`.
6. Open **History** to see every send: who received it, who didn't and
   why, with search, a Success / Failed filter, a date-range calendar
   and CSV export. The extra columns it needs (`batch_id`,
   `recipient_name`) are added automatically on startup — see
   `backend/sql/history_upgrade.sql`.

## 4. Install as an app (PWA)

MailDesk can be installed like a normal app, with its own icon and
window, from Chrome or Edge:

1. Start the server (`python app.py`) and open `http://localhost:5055`.
2. Click **Install app** in the top bar (or the install icon at the
   right end of the address bar), then **Install**.
3. MailDesk now opens from the Start menu / desktop / taskbar in its own
   window. Right-click the icon for shortcuts to Compose, History and
   Mail Accounts.

### Start the server automatically (no terminal window)

`backend/run_server.pyw` runs the server silently in the background and
logs to `backend/logs/server.log`. To start it at every Windows login,
put a shortcut in the Startup folder (`Win+R` → `shell:startup`):

- Target: `<project>\backend\venv\Scripts\pythonw.exe "<project>\backend\run_server.pyw"`
- Start in: `<project>\backend`

It won't start twice if MailDesk is already running. To stop it, in
PowerShell:

```
Get-NetTCPConnection -LocalPort 5055 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }
```

Notes:
- The server must be running for the app to work. If it isn't, the app
  shows a "Can't reach the MailDesk server" page with the start command.
- Browsers only allow installing from `localhost` or an `https://`
  address. Installing from another PC via `http://<this-pc-ip>:5055`
  needs the site to be served over HTTPS.

## Notes

- Most providers (Gmail, Microsoft 365, etc.) automatically copy
  SMTP-sent mail into that account's own Sent folder — nothing extra
  to configure on this end for that to show up.
- `mail_mapping.password_enc` is encrypted with Fernet, not stored in
  plain text — keep `FERNET_KEY` private and back it up.
