"""Parses an uploaded bulk-recipient file (.xlsx / .xls / .csv) into a
list of {"name": ..., "email": ...} records for the Bulk Upload preview
popup on the Email Sent page.

The file can have any layout: every sheet, every row and every cell is
scanned, and every email address found is collected (a cell may even
hold several addresses, e.g. "a@x.com; b@y.com"). Column names don't
matter. If a sheet has a "Name"-like column, the name on the same row is
used for that email; otherwise the name is left blank. Duplicates are
removed (case-insensitive), keeping the first occurrence.
"""

import csv
import io
import re

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+'\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}")

# Exact header labels that hold a person's name (checked first).
_NAME_EXACT = {
    "name", "full name", "fullname", "recipient", "recipient name",
    "customer name", "contact name", "client name", "student name",
    "employee name", "passenger name", "member name", "candidate name",
    "person name", "contact", "customer", "client",
}
# Labels containing "name" that are NOT a person's name.
_NAME_EXCLUDE = ("user", "file", "company", "sheet", "host", "domain",
                 "product", "item", "org", "firm", "business", "account",
                 "first", "last", "middle", "sur")


def _label(cell):
    return re.sub(r"\s+", " ", str(cell or "").strip().lower().replace("_", " "))


def _find_name_columns(rows, max_scan=10):
    """Look in the first few rows for a header row.

    Returns (header_row_index, name_idx, first_idx, last_idx); any may be None.
    """
    for r_idx, row in enumerate(rows[:max_scan]):
        if not row:
            continue
        labels = [_label(c) for c in row]
        name_idx = first_idx = last_idx = None
        for i, lab in enumerate(labels):
            if lab in _NAME_EXACT and name_idx is None:
                name_idx = i
        if name_idx is None:
            for i, lab in enumerate(labels):
                if "name" in lab and not any(x in lab for x in _NAME_EXCLUDE):
                    name_idx = i
                    break
        for i, lab in enumerate(labels):
            if lab in ("first name", "firstname", "given name") and first_idx is None:
                first_idx = i
            elif lab in ("last name", "lastname", "surname", "family name") and last_idx is None:
                last_idx = i
        if name_idx is not None or first_idx is not None:
            return r_idx, name_idx, first_idx, last_idx
    return None, None, None, None


def _cell_text(row, idx):
    if idx is None or idx >= len(row) or row[idx] is None:
        return ""
    val = row[idx]
    if isinstance(val, float) and val.is_integer():
        val = int(val)
    return str(val).strip()


def _extract_from_rows(rows):
    """Pull every email out of a 2-D list of cell values."""
    records = []
    header_idx, name_idx, first_idx, last_idx = _find_name_columns(rows)
    for r_idx, row in enumerate(rows):
        if not row or r_idx == header_idx:
            continue
        name = _cell_text(row, name_idx)
        if not name and first_idx is not None:
            name = " ".join(p for p in (_cell_text(row, first_idx), _cell_text(row, last_idx)) if p)
        for cell in row:
            if cell is None:
                continue
            for email in EMAIL_RE.findall(str(cell)):
                records.append({"name": name, "email": email.strip(".'")})
    return records


def _rows_from_csv(file_storage):
    raw = file_storage.read()
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            content = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    try:
        dialect = csv.Sniffer().sniff(content[:4096], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    return [list(csv.reader(io.StringIO(content), dialect))]


def _rows_from_xlsx(file_storage):
    from openpyxl import load_workbook
    wb = load_workbook(file_storage, data_only=True, read_only=True)
    sheets = []
    for ws in wb.worksheets:
        sheets.append([list(r) for r in ws.iter_rows(values_only=True)])
    wb.close()
    return sheets


def _rows_from_xls(file_storage):
    import xlrd
    book = xlrd.open_workbook(file_contents=file_storage.read())
    return [[sh.row_values(i) for i in range(sh.nrows)] for sh in book.sheets()]


def parse_bulk_file(file_storage, filename):
    ext = filename.rsplit(".", 1)[-1].lower()
    if ext == "csv":
        sheets = _rows_from_csv(file_storage)
    elif ext == "xls":
        sheets = _rows_from_xls(file_storage)
    else:  # xlsx / xlsm
        sheets = _rows_from_xlsx(file_storage)

    records = []
    for rows in sheets:
        records.extend(_extract_from_rows(rows))

    # de-duplicate while preserving order (keep a name if a later duplicate has one)
    seen = {}
    unique = []
    for r in records:
        key = r["email"].lower()
        if key not in seen:
            seen[key] = r
            unique.append(r)
        elif not seen[key]["name"] and r["name"]:
            seen[key]["name"] = r["name"]
    return unique
