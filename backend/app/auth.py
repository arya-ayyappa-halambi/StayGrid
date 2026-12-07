"""
Dual-Portal Authentication:
- Guest Portal: POST /api/auth/guest/signup, POST /api/auth/guest/login
- Employee ERP Portal: POST /api/auth/staff/login
"""

import os
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel, Field, field_validator
from app.database import db_readonly, db_transaction
from app.rate_limit import rate_limit
from app.security import hash_password, verify_password
from app.validators import validate_email_str, validate_indian_phone, validate_strong_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

JWT_SECRET = os.getenv("JWT_SECRET", "staygrid_dev_secret_change_in_prod")
JWT_ALGO = "HS256"


class GuestSignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=150)
    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=100)

    @field_validator("email")
    @classmethod
    def _v_email(cls, v: str) -> str:
        return validate_email_str(v)

    @field_validator("phone")
    @classmethod
    def _v_phone(cls, v: str) -> str:
        return validate_indian_phone(v)

    @field_validator("password")
    @classmethod
    def _v_pw(cls, v: str) -> str:
        return validate_strong_password(v)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _v_email(cls, v: str) -> str:
        return validate_email_str(v)


class AuthUser(BaseModel):
    role: str
    name: str
    email: str
    loyalty_tier: Optional[str] = None
    chain_id: Optional[int] = None
    branch_id: Optional[int] = None
    dept_id: Optional[int] = None
    guest_id: Optional[int] = None
    staff_id: Optional[int] = None


def create_token(payload: dict) -> str:
    data = {
        **payload,
        "exp": datetime.now(timezone.utc) + timedelta(hours=24),
    }
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALGO)


def get_current_user(authorization: Optional[str] = Header(default=None)) -> AuthUser:
    if not authorization or not authorization.startswith("Bearer "):
        return AuthUser(
            role="GUEST",
            name="Guest Visitor",
            email="guest1@example.in",
            guest_id=1,
            branch_id=1,
        )
    token = authorization.split(" ", 1)[1]
    try:
        decoded = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        return AuthUser(**{k: decoded.get(k) for k in AuthUser.model_fields})
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired token") from exc


def require_roles(*allowed_roles: str):
    def _checker(user: AuthUser = Depends(get_current_user)) -> AuthUser:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{user.role}' lacks permission. Required: {', '.join(allowed_roles)}",
            )
        return user

    return _checker


def require_authenticated_guest(authorization: Optional[str] = Header(default=None)) -> AuthUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in to book.")
    user = get_current_user(authorization)
    if user.role != "GUEST" or not user.guest_id:
        raise HTTPException(status_code=403, detail="Only signed-in guests can perform this action")
    return user


@router.post("/guest/signup", dependencies=[Depends(rate_limit(3, 60, "guest_signup"))])
def guest_signup(req: GuestSignupRequest):
    email_clean = req.email.strip().lower()
    with db_transaction() as cur:
        cur.execute("SELECT guest_id FROM guests WHERE email = %s", (email_clean,))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="An account with this email already exists")

        pw_hash = hash_password(req.password)
        cur.execute(
            "INSERT INTO guests (full_name, email, password_hash, phone, loyalty_tier) VALUES (%s, %s, %s, %s, 'BRONZE')",
            (req.full_name.strip(), email_clean, pw_hash, req.phone.strip()),
        )
        guest_id = cur.lastrowid

    user_data = {
        "role": "GUEST",
        "name": req.full_name.strip(),
        "email": email_clean,
        "loyalty_tier": "BRONZE",
        "guest_id": guest_id,
        "branch_id": None,
        "dept_id": None,
        "staff_id": None,
    }
    return {"token": create_token(user_data), "user": user_data}


@router.post("/guest/login", dependencies=[Depends(rate_limit(5, 60, "guest_login"))])
def guest_login(req: LoginRequest):
    email_clean = req.email.strip().lower()
    with db_readonly() as cur:
        cur.execute(
            "SELECT guest_id, full_name, email, password_hash, loyalty_tier FROM guests WHERE email = %s",
            (email_clean,),
        )
        row = cur.fetchone()
        if not row or not verify_password(req.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password")

    user_data = {
        "role": "GUEST",
        "name": row["full_name"],
        "email": row["email"],
        "loyalty_tier": row["loyalty_tier"],
        "guest_id": row["guest_id"],
        "branch_id": None,
        "dept_id": None,
        "staff_id": None,
    }
    return {"token": create_token(user_data), "user": user_data}


@router.post("/staff/login", dependencies=[Depends(rate_limit(5, 60, "staff_login"))])
def staff_login(req: LoginRequest):
    email_clean = req.email.strip().lower()
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT staff_id, chain_id, branch_id, dept_id, full_name, email, password_hash, role, is_active, employment_status
            FROM staff
            WHERE email = %s
            """,
            (email_clean,),
        )
        row = cur.fetchone()
        if not row or not verify_password(req.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid staff credentials")
        if not row["is_active"] or row["employment_status"] == "TERMINATED":
            raise HTTPException(status_code=403, detail="Account deactivated / terminated")

    user_data = {
        "role": row["role"],
        "name": row["full_name"],
        "email": row["email"],
        "chain_id": row["chain_id"],
        "branch_id": row["branch_id"],
        "dept_id": row["dept_id"],
        "staff_id": row["staff_id"],
        "guest_id": None,
    }
    return {"token": create_token(user_data), "user": user_data}
