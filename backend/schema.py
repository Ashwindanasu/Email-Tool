"""Small, safe schema upgrades for the History page.

Runs once when the app starts. Every step checks first and only ADDS
things (two nullable columns + one index) — no existing data is changed
except filling the new batch_id column for rows sent before this upgrade.

  compose_email.batch_id        NVARCHAR(36)  -- one id per "Send" click
  compose_email.recipient_name  NVARCHAR(200) -- name from the bulk file

The same SQL is in sql/history_upgrade.sql if you prefer to run it in SSMS.
"""

import uuid
from datetime import timedelta

import db

# Rows logged before this upgrade have no batch_id. They're grouped into
# one "send" when they share From + Subject + type and each row was sent
# within this many minutes of the previous one.
_LEGACY_GAP = timedelta(minutes=15)


def _column_exists(table, column):
    row = db.fetch_one(
        "SELECT 1 AS x FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ? AND COLUMN_NAME = ?",
        (table, column),
    )
    return row is not None


def _backfill_legacy_batches():
    rows = db.fetch_all(
        "SELECT id, from_email, subject, source, sent_at FROM compose_email "
        "WHERE batch_id IS NULL ORDER BY id"
    )
    if not rows:
        return 0

    assignments = []
    prev, current = None, None
    for r in rows:
        same_send = (
            prev is not None
            and r["from_email"] == prev["from_email"]
            and r["subject"] == prev["subject"]
            and r["source"] == prev["source"]
            and r["sent_at"] is not None and prev["sent_at"] is not None
            and r["sent_at"] - prev["sent_at"] <= _LEGACY_GAP
        )
        if not same_send:
            current = str(uuid.uuid4())
        assignments.append((current, r["id"]))
        prev = r

    conn = db.get_connection()
    try:
        cur = conn.cursor()
        cur.fast_executemany = True
        cur.executemany("UPDATE compose_email SET batch_id = ? WHERE id = ?", assignments)
        cur.close()
    finally:
        conn.close()
    return len(assignments)


def ensure_schema():
    """Add the History columns if they're missing. Safe to run every start."""
    try:
        if not _column_exists("compose_email", "batch_id"):
            db.execute("ALTER TABLE compose_email ADD batch_id NVARCHAR(36) NULL")
        if not _column_exists("compose_email", "recipient_name"):
            db.execute("ALTER TABLE compose_email ADD recipient_name NVARCHAR(200) NULL")
        db.execute(
            "IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_compose_email_batch' "
            "AND object_id = OBJECT_ID('compose_email')) "
            "CREATE INDEX IX_compose_email_batch ON compose_email (batch_id, status)"
        )
        n = _backfill_legacy_batches()
        if n:
            print(f"[history] grouped {n} earlier sent-mail rows into sends")
    except Exception as exc:  # never stop the app from starting
        print(f"[history] schema upgrade skipped: {exc}")
