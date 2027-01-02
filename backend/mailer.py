"""Sends email through SMTP using the host/username/password that was
saved for a mapping (Configuration Mail ID)."""

import re
import base64
import hashlib
import smtplib
import binascii
from email.utils import formataddr, make_msgid
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.image import MIMEImage
from email.mime.application import MIMEApplication

# Images typed into the editor arrive as <img src="data:image/...;base64,...">.
# Gmail and Outlook block data: images, so each one is sent as an inline
# attachment and the <img> points to it with src="cid:...".
_DATA_IMG_RE = re.compile(
    r'src\s*=\s*(["\'])data:image/(png|jpe?g|gif);base64,([A-Za-z0-9+/=\s]+)\1', re.I)
_IMG_TAG_RE = re.compile(r"<img\b[^>]*>", re.I)
_STYLE_RE = re.compile(r'style\s*=\s*(["\'])(.*?)\1', re.I | re.S)
# 600px wide on a computer, the full screen width on a phone, height follows.
_IMG_FIT = "display:block;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;"


def _fit_images(html_body):
    """Give every <img> a style that never lets it be wider than the screen."""
    def fit(m):
        tag = m.group(0)
        s = _STYLE_RE.search(tag)
        if s:
            if "max-width" in s.group(2).lower():
                return tag
            return tag[:s.start(2)] + _IMG_FIT + s.group(2) + tag[s.end(2):]
        return tag[:4] + f' style="{_IMG_FIT}"' + tag[4:]
    return _IMG_TAG_RE.sub(fit, html_body)


def _inline_images(html_body):
    """Swap data: images for cid: links. Returns (html, [(cid, bytes, subtype)])."""
    images, by_hash = [], {}

    def swap(m):
        try:
            data = base64.b64decode("".join(m.group(3).split()), validate=True)
        except (binascii.Error, ValueError):
            return m.group(0)
        digest = hashlib.sha1(data).hexdigest()
        if digest not in by_hash:          # the same picture twice is attached once
            sub = m.group(2).lower().replace("jpg", "jpeg")
            cid = make_msgid(domain="maildesk")[1:-1]
            by_hash[digest] = cid
            images.append((cid, data, sub))
        return f'src="cid:{by_hash[digest]}"'

    return _DATA_IMG_RE.sub(swap, html_body), images


def _as_document(html_body):
    """Wrap the editor HTML so phones show it at their own width."""
    if re.search(r"<html\b", html_body, re.I):
        return html_body
    return ('<!DOCTYPE html><html><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '</head><body style="margin:0;padding:0;">' + html_body + "</body></html>")


def send_email(host, port, use_tls, username, password, from_email,
                to_email, subject, html_body, cc=None, bcc=None,
                attachments=None, from_name=None):
    """
    from_name: the name the inbox shows instead of the address ("OpenAI")
    attachments: list of dicts {"filename": str, "data": bytes}
    to_email: single recipient string (for bulk sends we call this once
              per recipient from app.py)
    cc / bcc: comma separated strings or None
    """
    msg = MIMEMultipart("mixed")
    # "OpenAI <noreply@x.com>"; non-English names are encoded safely
    name = " ".join((from_name or "").split())
    msg["From"] = formataddr((name, from_email), charset="utf-8") if name else from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    if cc:
        msg["Cc"] = cc

    html_body, images = _inline_images(_fit_images(html_body))
    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(_as_document(html_body), "html", "utf-8"))
    if images:
        # mixed -> related -> (alternative -> html) + the pictures, then attachments
        related = MIMEMultipart("related")
        related.attach(alt)
        for n, (cid, data, sub) in enumerate(images, 1):
            img = MIMEImage(data, _subtype=sub)
            img["Content-ID"] = f"<{cid}>"
            img["Content-Disposition"] = f'inline; filename="image{n}.{"jpg" if sub == "jpeg" else sub}"'
            related.attach(img)
        msg.attach(related)
    else:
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
