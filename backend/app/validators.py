"""
Strict input validators for Email, Indian Mobile Phone, and Password Strength.
"""

import re

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
PHONE_REGEX = re.compile(r"^(\+91[-\s]?)?[6-9]\d{9}$")


def validate_email_str(v: str) -> str:
    cleaned = v.strip().lower()
    if not EMAIL_REGEX.match(cleaned):
        raise ValueError("Please enter a valid email address (e.g., name@domain.com)")
    return cleaned


def validate_indian_phone(v: str) -> str:
    cleaned = re.sub(r"[\s-]", "", v.strip())
    if not PHONE_REGEX.match(cleaned):
        raise ValueError("Phone must be a valid 10-digit Indian mobile number starting with 6-9 (+91 optional)")
    return v.strip()


def validate_strong_password(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters long")
    if not re.search(r"[A-Z]", v):
        raise ValueError("Password must contain at least 1 uppercase letter")
    if not re.search(r"[a-z]", v):
        raise ValueError("Password must contain at least 1 lowercase letter")
    if not re.search(r"\d", v):
        raise ValueError("Password must contain at least 1 digit")
    if not re.search(r"[!@#$%^&*(),.?\":{}|<>_\-+=\[\]\\/'`~;]", v):
        raise ValueError("Password must contain at least 1 special character")
    return v
