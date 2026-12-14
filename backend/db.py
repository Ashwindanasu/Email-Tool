"""SQL Server connection helper. Uses pyodbc."""

import pyodbc
import config


def get_connection():
    # A named instance (e.g. "192.168.1.10\\SQLEXPRESS") uses a dynamic
    # port resolved by the SQL Browser service, so no ",port" is added
    # in that case. A plain host (e.g. "192.168.1.10") uses DB_PORT.
    server = config.DB_SERVER
    if config.DB_PORT and "\\" not in server:
        server = f"{server},{config.DB_PORT}"

    conn_str = (
        f"DRIVER={config.DB_DRIVER};"
        f"SERVER={server};"
        f"DATABASE={config.DB_NAME};"
        f"UID={config.DB_USER};"
        f"PWD={config.DB_PASSWORD};"
        f"TrustServerCertificate={config.DB_TRUST_SERVER_CERT};"
    )
    return pyodbc.connect(conn_str, autocommit=True)


def _rows_to_dicts(cursor, rows):
    cols = [c[0] for c in cursor.description]
    return [dict(zip(cols, row)) for row in rows]


def fetch_all(query, params=None):
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params or ())
        rows = cur.fetchall()
        result = _rows_to_dicts(cur, rows)
        cur.close()
        return result
    finally:
        conn.close()


def fetch_one(query, params=None):
    rows = fetch_all(query, params)
    return rows[0] if rows else None


def execute(query, params=None):
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params or ())
        cur.close()
    finally:
        conn.close()