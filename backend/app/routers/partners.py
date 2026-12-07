"""
Hotel Partner Onboarding router:
Atomic MySQL transaction to register a new hotel branch, default departments,
multiple room types & rooms, optional in-house restaurant, and Branch Manager account.
"""

import json
from typing import List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.auth import create_token
from app.database import db_transaction
from app.security import hash_password

router = APIRouter(prefix="/api/partners", tags=["partners"])


class RoomTypeInput(BaseModel):
    type_name: str = Field(min_length=2, max_length=80)
    base_price_inr: float = Field(gt=0)
    max_occupancy: int = Field(ge=1, le=10, default=2)
    rooms_count: int = Field(ge=1, le=30, default=5)
    size_sqft: int = Field(ge=100, le=5000, default=340)


class RestaurantInput(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    cuisine_type: str = Field(min_length=2, max_length=80)
    avg_cost_for_two_inr: float = Field(gt=0, default=2200.0)
    total_capacity: int = Field(ge=4, le=300, default=32)


class RegisterHotelRequest(BaseModel):
    chain_id: int = 1
    hotel_name: str = Field(min_length=3, max_length=150)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    address: str = Field(min_length=5, max_length=255)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    star_rating: int = Field(ge=1, le=5)
    property_type: str = "STAY_AND_DINING"
    eco_certified: bool = True
    gstin: Optional[str] = None
    contact_phone: str = Field(min_length=7, max_length=20)
    image_url: Optional[str] = None
    room_types: Optional[List[RoomTypeInput]] = None
    room_type_name: str = "Deluxe King"
    base_price_inr: float = Field(gt=0, default=5500.0)
    initial_rooms_count: int = Field(ge=1, le=20, default=5)
    restaurant: Optional[RestaurantInput] = None
    manager_name: str = Field(min_length=2, max_length=120)
    manager_email: str = Field(min_length=5, max_length=150)
    manager_password: str = Field(min_length=4, max_length=100)


@router.post("/register-hotel")
def register_hotel(req: RegisterHotelRequest):
    email_clean = req.manager_email.strip().lower()
    DEFAULT_IMAGES = [
        "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80",
        "https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=900&q=80",
        "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80",
        "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=900&q=80",
        "https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=900&q=80",
        "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=900&q=80",
    ]
    resolved_image = (
        req.image_url.strip()
        if req.image_url and req.image_url.strip()
        else DEFAULT_IMAGES[abs(sum(ord(c) for c in req.hotel_name)) % len(DEFAULT_IMAGES)]
    )

    prop_type = req.property_type if req.property_type in ("STAY_ONLY", "DINING_ONLY", "STAY_AND_DINING") else "STAY_AND_DINING"
    with db_transaction() as cur:
        cur.execute("SELECT staff_id FROM staff WHERE email = %s", (email_clean,))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Manager email is already registered")

        cur.execute(
            """
            INSERT INTO hotel_branches
            (chain_id, name, city, state, address, latitude, longitude, star_rating, property_type, eco_certified, gstin, contact_phone, image_url)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                req.chain_id, req.hotel_name.strip(), req.city.strip(), req.state.strip(),
                req.address.strip(), req.latitude, req.longitude, req.star_rating, prop_type,
                req.eco_certified, req.gstin.strip() if req.gstin else None,
                req.contact_phone.strip(), resolved_image,
            ),
        )
        branch_id = cur.lastrowid

        mgmt_dept_id = None
        for d_name, d_type, budget in [
            ("Front Desk & Concierge", "FRONT_DESK", 400000.0),
            ("Housekeeping & Eco Care", "HOUSEKEEPING", 350000.0),
            ("Food & Beverage", "F_AND_B", 500000.0),
            ("Engineering & Maintenance", "MAINTENANCE", 280000.0),
            ("Branch Management", "MANAGEMENT", 500000.0),
        ]:
            cur.execute(
                "INSERT INTO departments (branch_id, name, dept_type, budget_inr) VALUES (%s, %s, %s, %s)",
                (branch_id, d_name, d_type, budget),
            )
            if d_type == "MANAGEMENT":
                mgmt_dept_id = cur.lastrowid

        if prop_type in ("STAY_ONLY", "STAY_AND_DINING"):
            rt_inputs = req.room_types if req.room_types and len(req.room_types) > 0 else [
                RoomTypeInput(
                    type_name=req.room_type_name,
                    base_price_inr=req.base_price_inr,
                    rooms_count=req.initial_rooms_count,
                )
            ]

            floor_num = 1
            for rt_in in rt_inputs:
                cur.execute(
                    """
                    INSERT INTO room_types (branch_id, type_name, base_price_inr, max_occupancy, amenities_json, size_sqft)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (
                        branch_id, rt_in.type_name.strip(), rt_in.base_price_inr,
                        rt_in.max_occupancy, json.dumps(["Wi-Fi", "AC", "Smart TV", "Rain Shower"]), rt_in.size_sqft,
                    ),
                )
                rt_id = cur.lastrowid
                for i in range(1, rt_in.rooms_count + 1):
                    cur.execute(
                        "INSERT INTO rooms (branch_id, room_type_id, room_number, floor_num, status) VALUES (%s, %s, %s, %s, 'AVAILABLE')",
                        (branch_id, rt_id, str(floor_num * 100 + i), floor_num),
                    )
                floor_num += 1

        if prop_type in ("DINING_ONLY", "STAY_AND_DINING") and req.restaurant:
            total_tables = max(4, req.restaurant.total_capacity // 4)
            cur.execute(
                """
                INSERT INTO restaurants
                (branch_id, name, cuisine_type, avg_cost_for_two_inr, opening_time, closing_time, total_tables, total_capacity, rating, image_url)
                VALUES (%s, %s, %s, %s, '11:00:00', '23:30:00', %s, %s, 4.6, %s)
                """,
                (
                    branch_id, req.restaurant.name.strip(), req.restaurant.cuisine_type.strip(),
                    req.restaurant.avg_cost_for_two_inr, total_tables, req.restaurant.total_capacity,
                    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80",
                ),
            )
            rest_id = cur.lastrowid
            zones = ["INDOOR", "OUTDOOR", "ROOFTOP", "PRIVATE"]
            for t_i in range(1, total_tables + 1):
                cap = 2 if t_i <= 2 else (4 if t_i <= total_tables - 2 else 6)
                cur.execute(
                    "INSERT INTO restaurant_tables (restaurant_id, table_number, seating_capacity, location_zone) VALUES (%s, %s, %s, %s)",
                    (rest_id, f"T{t_i}", cap, zones[t_i % len(zones)]),
                )

        cur.execute(
            """
            INSERT INTO staff (chain_id, branch_id, dept_id, full_name, email, password_hash, role, shift_start, shift_end, salary_inr)
            VALUES (%s, %s, %s, %s, %s, %s, 'BRANCH_MANAGER', '09:00:00', '18:00:00', 95000.0)
            """,
            (req.chain_id, branch_id, mgmt_dept_id, req.manager_name.strip(), email_clean, hash_password(req.manager_password)),
        )
        staff_id = cur.lastrowid

    user_data = {
        "role": "BRANCH_MANAGER",
        "name": req.manager_name.strip(),
        "email": email_clean,
        "chain_id": req.chain_id,
        "branch_id": branch_id,
        "dept_id": mgmt_dept_id,
        "staff_id": staff_id,
        "guest_id": None,
    }
    return {
        "branch_id": branch_id,
        "hotel_name": req.hotel_name.strip(),
        "token": create_token(user_data),
        "user": user_data,
    }
