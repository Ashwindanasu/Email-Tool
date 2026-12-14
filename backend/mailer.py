"""Sends email through SMTP using the host/username/password that was
saved for a mapping (Configuration Mail ID)."""

import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication


def send_email(host, port, use_tls, username, password, from_email,
                to_email, subject, html_body, cc=None, bcc=None,
                attachments=None):
    """
    attachments: list of dicts {"filename": str, "data": bytes}
    to_email: single recipient string (for bulk sends we call this once
              per recipient from app.py)
    cc / bcc: comma separated strings or None
    """
    msg = MIMEMultipart("mixed")
    msg["From"] = from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    if cc:
        msg["Cc"] = cc

    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(html_body, "html"))
    msg.attach(alt)

    for att in (attachments or []):
        part = MIMEApplication(att["data"], Name=att["filename"])
        part["Content-Disposition"] = f'attachment; filename="{att["filename"]}"'
        msg.attach(part)

    all_recipients = [to_email]
    if cc:
        all_recipients += [c.strip() for c in cc.split(",") if c.strip()]
    if bcc:
        all_recipients += [b.strip() for b in bcc.split(",") if b.strip()]

    if use_tls:
        server = smtplib.SMTP(host, port, timeout=30)
        server.ehlo()
        server.starttls()
    else:
        server = smtplib.SMTP_SSL(host, port, timeout=30)

    try:
        server.ehlo()
        server.login(username, password)
        server.sendmail(from_email, all_recipients, msg.as_string())
    finally:
        server.quit()
