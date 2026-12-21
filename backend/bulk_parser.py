"""Parses an uploaded bulk-recipient file (.xlsx / .xls / .csv) into a
list of {"name": ..., "email": ...} records for the Bulk Upload preview
popup on the Email Sent page.

The file MUST have a column titled "Email ID" (capital/small letters and
extra spaces don't matter). Emails are taken ONLY from that column; email
addresses in any other column are never used. A sheet without an
"Email ID" column is skipped; a file with none is refused (BulkFileError).
A cell may hold several addresses ("a@x.com; b@y.com"). If the sheet has
a "Name"-like column, the name on the same row is used for that email.
Repeated emails are kept but marked "dup" (the page hides them unless
"Allow Duplicate" is ticked).

The column titles are returned too, and every record carries its whole
row as "fields", so the Compose page can offer /Column placeholders and
the sender can fill them in per person (mail merge).
"""

import csv
import datetime
import io
import re

EMAIL_COLUMN = "email id"     # the only column emails are read from (compared as _label())


class BulkFileError(ValueError):
    """The file can't be used; the message is shown to the user as is."""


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


def _fmt_value(val):
    """Cell value as the text a person would see in Excel."""
    if val is None:
        return ""
    if isinstance(val, datetime.datetime):
        return val.strftime("%d-%m-%Y") if val.time() == datetime.time(0) else val.strftime("%d-%m-%Y %H:%M")
    if isinstance(val, datetime.date):
        return val.strftime("%d-%m-%Y")
    if isinstance(val, float):
        return str(int(val)) if val.is_integer() else f"{val:.10g}"
    return str(val).strip()


def _cell_text(row, idx):
    if idx is None or idx >= len(row):
        return ""
    return _fmt_value(row[idx])


def _find_email_header(rows, max_scan=20):
    """(header_row_index, email_column_index) of the first row in the top of
    the sheet that has an "Email ID" title; (None, None) if there is none."""
    for r_idx, row in enumerate(rows[:max_scan]):
        for c_idx, cell in enumerate(row or []):
            if _label(_fmt_value(cell)) == EMAIL_COLUMN:
                return r_idx, c_idx
    return None, None


def _column_names(header_row):
    """Header cells as column names: blanks get "Column N", repeats get "Name 2"."""
    names, seen = [], {}
    for i, cell in enumerate(header_row):
        base = re.sub(r"\s+", " ", _fmt_value(cell)) or f"Column {i + 1}"
        n = seen.get(base.lower(), 0) + 1
        seen[base.lower()] = n
        names.append(base if n == 1 else f"{base} {n}")
    return names


def _extract_from_rows(rows):
    """Read the emails of one sheet from its "Email ID" column only.

    Returns (has_email_column, records, columns). Each record also carries
    "fields": the whole row as {column name: value}, used to fill
    {{Column}} placeholders.
    """
    header_idx, email_idx = _find_email_header(rows)
    if header_idx is None:
        return False, [], []
    records = []
    header = rows[header_idx]
    columns = _column_names(header)
    _, name_idx, first_idx, last_idx = _find_name_columns([header])
    for row in rows[header_idx + 1:]:
        if not row:
            continue
        cell = _cell_text(row, email_idx)
        if not cell:
            continue
        name = _cell_text(row, name_idx)
        if not name and first_idx is not None:
            name = " ".join(p for p in (_cell_text(row, first_idx), _cell_text(row, last_idx)) if p)
        fields = {col: _cell_text(row, i) for i, col in enumerate(columns)}
        for email in EMAIL_RE.findall(cell):
            records.append({"name": name, "email": email.strip(".'"), "fields": fields})
    # drop columns that are empty in every row (stray formatting at the sheet's edge)
    used = [c for c in columns if any(r["fields"].get(c) for r in records)]
    return True, records, used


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

    records, columns, found_column = [], [], False
    for rows in sheets:
        has_col, sheet_records, sheet_columns = _extract_from_rows(rows)
        found_column = found_column or has_col
        records.extend(sheet_records)
        columns.extend(c for c in sheet_columns if c not in columns)
    if not found_column:
        raise BulkFileError('This file has no "Email ID" column. Name the column with the email '
                            'addresses "Email ID" and upload it again.')
    if not records:
        raise BulkFileError('The "Email ID" column has no email addresses.')

    # Every row is kept. A repeat of an earlier email (capitals ignored) gets "dup": True;
    # the page leaves those out unless "Allow Duplicate" is ticked (each row may carry
    # its own name / file, so the same person can get one email per row).
    seen = set()
    for r in records:
        key = r["email"].lower()
        r["dup"] = key in seen
        seen.add(key)
    return records, columns
