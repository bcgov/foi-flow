"""Validate announcement content independently of the publishing transport."""
from datetime import timezone
import re
from urllib.parse import urlsplit
from marshmallow import RAISE, Schema, ValidationError, fields, validate, validates_schema, post_load


_DNS_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def is_safe_announcement_url(value):
    """Accept an absolute HTTPS URL with a named DNS host, no credentials."""
    if (not isinstance(value, str) or not value or len(value) > 2048
            or not re.fullmatch(r"[\x21-\x7e]+", value)
            or any(char in value for char in '\\<>"`')
            or re.search(r"%(?![0-9a-fA-F]{2})", value)):
        return False
    authority = re.fullmatch(r"https://([^/?#]+)(?:[/?#].*)?", value, re.IGNORECASE)
    if not authority:
        return False
    match = re.fullmatch(r"([A-Za-z0-9.-]+)(?::(\d{1,5}))?", authority.group(1), flags=re.ASCII)
    if not match:
        return False
    host, port = match.groups()
    labels = host.split(".")
    if (len(host) > 253 or len(labels) < 2 or not all(_DNS_LABEL.fullmatch(label) for label in labels)
            or not re.match(r"[A-Za-z]", labels[-1])
            or (port is not None and not 1 <= int(port) <= 65535)):
        return False
    try:
        parsed = urlsplit(value)
        return (parsed.scheme == "https" and parsed.hostname == host.lower()
                and parsed.username is None and parsed.password is None)
    except ValueError:
        return False


class FOIAnnouncementSchema(Schema):
    class Meta:
        unknown = RAISE

    title = fields.String(required=True, validate=validate.Length(min=1, max=120))
    message = fields.String(required=True, validate=validate.Length(min=1, max=1000))
    link_text = fields.String(data_key="linkText", allow_none=True, load_default=None, validate=validate.Length(max=120))
    link_url = fields.String(data_key="linkUrl", allow_none=True, load_default=None, validate=validate.Length(max=2048))
    severity = fields.String(required=True, validate=validate.OneOf(("info", "warning", "critical", "success")))
    starts_at = fields.AwareDateTime(data_key="startsAt", required=True)
    expires_at = fields.AwareDateTime(data_key="expiresAt", required=True)

    @validates_schema
    def validate_content(self, data, **kwargs):
        errors = {}
        for field in ("title", "message"):
            if not data[field].strip():
                errors[field] = ["Must not be blank."]
        link_text, link_url = data["link_text"], data["link_url"]
        if link_text is not None or link_url is not None:
            if not isinstance(link_text, str) or not link_text.strip():
                errors["linkText"] = ["Provide non-blank link text, or omit both link fields."]
            if not isinstance(link_url, str) or not is_safe_announcement_url(link_url.strip()):
                errors["linkUrl"] = ["Provide a valid absolute HTTPS URL, or omit both link fields."]
        if data["expires_at"] <= data["starts_at"]:
            errors["expiresAt"] = ["Expiry must follow the publication start."]
        if errors:
            raise ValidationError(errors)

    @post_load
    def normalize(self, data, **kwargs):
        data["title"] = data["title"].strip()
        data["message"] = data["message"].strip()
        for field in ("link_text", "link_url"):
            if data[field] is not None:
                data[field] = data[field].strip()
        for field in ("starts_at", "expires_at"):
            data[field] = data[field].astimezone(timezone.utc)
        return data
