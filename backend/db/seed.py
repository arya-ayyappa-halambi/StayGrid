"""
Seed script for StayGrid MySQL database.
Generates a realistic 18-month geo-seeded dataset across major Indian cities.
"""

import json
import os
import random
import sys
from datetime import date, datetime, timedelta
from dotenv import load_dotenv
from faker import Faker
import pymysql

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.security import hash_password

DEMO_PASSWORD_HASH = hash_password("demo1234")

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
fake = Faker("en_IN")
random.seed(42)

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "127.0.0.1"),
    "port": int(os.getenv("DB_PORT", "3306")),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_NAME", "staygrid_db"),
    "charset": "utf8mb4",
    "autocommit": False,
}

CHAINS = [
    ("StayGrid Luxury Collection", "Bengaluru", "Net-Zero Carbon & 100% Greywater Recycling by 2028"),
    ("StayGrid Eco & Urban", "Mumbai", "Zero Single-Use Plastics & Solar-Powered Operations"),
]

BRANCHES = [
    # (chain_idx, name, city, state, address, lat, lng, stars, eco_cert, phone, img)
    (0, "StayGrid Indiranagar Grand", "Bengaluru", "Karnataka", "100 Feet Road, Indiranagar", 12.971891, 77.641154, 5, True, "+91-80-4123-1001", "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80"),
    (1, "StayGrid Koramangala Urban", "Bengaluru", "Karnataka", "80 Feet Road, Koramangala 4th Block", 12.935192, 77.624480, 4, True, "+91-80-4123-1002", "https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80"),
    (0, "StayGrid Marine Drive Palace", "Mumbai", "Maharashtra", "Marine Drive, Nariman Point", 18.928120, 72.822970, 5, False, "+91-22-6123-2001", "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80"),
    (1, "StayGrid Bandra Boutique", "Mumbai", "Maharashtra", "Pali Hill, Bandra West", 19.060692, 72.829529, 4, True, "+91-22-6123-2002", "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=900&q=80"),
    (0, "StayGrid Connaught Heritage", "New Delhi", "Delhi", "Outer Circle, Connaught Place", 28.632780, 77.219670, 5, False, "+91-11-4123-3001", "https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=900&q=80"),
    (1, "StayGrid Aerocity Transit", "New Delhi", "Delhi", "Hospitality District, Aerocity", 28.550310, 77.120620, 4, True, "+91-11-4123-3002", "https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=900&q=80"),
    (0, "StayGrid Candolim Beachfront", "Goa", "Goa", "Fort Aguada Road, Candolim", 15.518060, 73.762630, 5, True, "+91-832-2123-4001", "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80"),
    (0, "StayGrid Amer Haveli", "Jaipur", "Rajasthan", "Amer Road, Jal Mahal", 26.953520, 75.846150, 5, False, "+91-141-2123-5001", "https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80"),
]

RESTAURANTS_DATA = [
    (0, "Saffron & Sage", "Modern Indian", 2800.0, "12:00:00", "23:30:00", 4.8, "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80"),
    (1, "The Green Courtyard", "Farm-to-Table", 1800.0, "07:30:00", "22:30:00", 4.6, "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80"),
    (2, "Bayview Grill", "Coastal Seafood", 3500.0, "12:30:00", "23:45:00", 4.9, "https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=80"),
    (3, "Bandra Brew & Kitchen", "Artisanal Asian", 2200.0, "11:00:00", "23:30:00", 4.5, "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=900&q=80"),
    (4, "Darbar Royal", "Mughlai & Awadhi", 3200.0, "12:00:00", "23:30:00", 4.7, "https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=900&q=80"),
    (6, "Tide & Timber", "Goan & Mediterranean", 2600.0, "08:00:00", "23:30:00", 4.8, "https://images.unsplash.com/photo-1537047902294-62a40c20a6ae?auto=format&fit=crop&w=900&q=80"),
    (7, "Rajwada Courtyard", "Rajasthani Heritage", 2900.0, "12:00:00", "23:00:00", 4.7, "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80"),
]

ROOM_TYPE_TEMPLATES = [
    ("Deluxe King", 5500.0, 2, ["Wi-Fi", "AC", "Smart TV", "Rain Shower", "Work Desk"], 320),
    ("Executive Suite", 9200.0, 3, ["Wi-Fi", "AC", "Balcony", "Espresso Machine", "Lounge Access"], 520),
    ("Presidential Villa", 16500.0, 4, ["Wi-Fi", "Private Plunge Pool", "Butler Service", "Dining Area", "Jacuzzi"], 880),
]

DEPT_TYPES = [
    ("Front Desk & Concierge", "FRONT_DESK", 450000.0),
    ("Housekeeping & Eco Care", "HOUSEKEEPING", 380000.0),
    ("Food & Beverage", "F_AND_B", 620000.0),
    ("Engineering & Maintenance", "MAINTENANCE", 310000.0),
    ("Branch Management", "MANAGEMENT", 550000.0),
]


def main():
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            # Clear existing data
            cur.execute("SET FOREIGN_KEY_CHECKS = 0")
            for tbl in [
                "payroll_records", "payments", "reviews", "service_tasks", "table_reservations", "restaurant_tables",
                "restaurants", "invoices", "bookings", "guests", "rooms",
                "room_types", "staff", "departments", "hotel_branches", "hotel_chains"
            ]:
                cur.execute(f"TRUNCATE TABLE {tbl}")
            cur.execute("SET FOREIGN_KEY_CHECKS = 1")

            # 1. Chains
            chain_ids = []
            for name, hq, pledge in CHAINS:
                cur.execute(
                    "INSERT INTO hotel_chains (name, headquarters_city, sustainability_pledge) VALUES (%s, %s, %s)",
                    (name, hq, pledge),
                )
                chain_ids.append(cur.lastrowid)

            # 2. Branches
            branch_ids = []
            for b_idx, (c_idx, name, city, state, addr, lat, lng, stars, eco, phone, img) in enumerate(BRANCHES):
                p_type = "STAY_ONLY" if b_idx == 5 else "STAY_AND_DINING"
                cur.execute(
                    """INSERT INTO hotel_branches
                    (chain_id, name, city, state, address, latitude, longitude, star_rating, property_type, eco_certified, contact_phone, image_url)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (chain_ids[c_idx], name, city, state, addr, lat, lng, stars, p_type, eco, phone, img),
                )
                branch_ids.append(cur.lastrowid)

            # 3. Departments & Staff
            branch_depts = {}
            staff_by_branch = {}
            for b_idx, b_id in enumerate(branch_ids):
                branch_depts[b_id] = {}
                staff_by_branch[b_id] = []
                for d_name, d_type, budget in DEPT_TYPES:
                    cur.execute(
                        "INSERT INTO departments (branch_id, name, dept_type, budget_inr) VALUES (%s, %s, %s, %s)",
                        (b_id, d_name, d_type, budget),
                    )
                    d_id = cur.lastrowid
                    branch_depts[b_id][d_type] = d_id

                    # Add Dept Head
                    role = "CHAIN_ADMIN" if (b_idx == 0 and d_type == "MANAGEMENT") else (
                        "BRANCH_MANAGER" if d_type == "MANAGEMENT" else ("FRONT_DESK" if d_type == "FRONT_DESK" else "DEPT_HEAD")
                    )
                    cur.execute(
                        """INSERT INTO staff (chain_id, branch_id, dept_id, full_name, email, password_hash, role, shift_start, shift_end, salary_inr)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                        (
                            chain_ids[BRANCHES[b_idx][0]],
                            b_id, d_id, fake.name(),
                            f"{d_type.lower()}.{b_id}@staygrid.in",
                            DEMO_PASSWORD_HASH,
                            role, "09:00:00", "18:00:00",
                            95000.0 if role in ("CHAIN_ADMIN", "BRANCH_MANAGER") else 55000.0,
                        ),
                    )
                    staff_by_branch[b_id].append(cur.lastrowid)

                    # Add 2 operational staff per non-management dept
                    if d_type != "MANAGEMENT":
                        for s_i in range(1, 3):
                            cur.execute(
                                """INSERT INTO staff (chain_id, branch_id, dept_id, full_name, email, password_hash, role, shift_start, shift_end, salary_inr)
                                VALUES (%s, %s, %s, %s, %s, %s, 'STAFF', %s, %s, %s)""",
                                (
                                    chain_ids[BRANCHES[b_idx][0]],
                                    b_id, d_id, fake.name(),
                                    f"staff.{d_type.lower()}.{b_id}.{s_i}@staygrid.in",
                                    DEMO_PASSWORD_HASH,
                                    "07:00:00" if s_i == 1 else "14:00:00",
                                    "15:00:00" if s_i == 1 else "22:00:00",
                                    28000.0,
                                ),
                            )
                            staff_by_branch[b_id].append(cur.lastrowid)

            # 4. Room Types & Rooms
            rooms_by_branch = {}
            room_price_map = {}
            for b_idx, b_id in enumerate(branch_ids):
                rooms_by_branch[b_id] = []
                price_mult = 1.15 if BRANCHES[b_idx][7] == 5 else 0.9
                room_num_counter = 101
                for t_name, base_p, max_occ, amenities, sqft in ROOM_TYPE_TEMPLATES:
                    adj_price = round(base_p * price_mult, -2)
                    cur.execute(
                        """INSERT INTO room_types (branch_id, type_name, base_price_inr, max_occupancy, amenities_json, size_sqft)
                        VALUES (%s, %s, %s, %s, %s, %s)""",
                        (b_id, t_name, adj_price, max_occ, json.dumps(amenities), sqft),
                    )
                    rt_id = cur.lastrowid
                    count_for_type = 4 if t_name == "Deluxe King" else (3 if t_name == "Executive Suite" else 2)
                    for _ in range(count_for_type):
                        floor = room_num_counter // 100
                        cur.execute(
                            """INSERT INTO rooms (branch_id, room_type_id, room_number, floor_num, status)
                            VALUES (%s, %s, %s, %s, 'AVAILABLE')""",
                            (b_id, rt_id, str(room_num_counter), floor),
                        )
                        r_id = cur.lastrowid
                        rooms_by_branch[b_id].append(r_id)
                        room_price_map[r_id] = adj_price
                        room_num_counter += 1
                    room_num_counter = ((room_num_counter // 100) + 1) * 100 + 1

            # 5. Guests
            guest_ids = []
            tiers = ["BRONZE", "SILVER", "GOLD", "PLATINUM"]
            for g_i in range(70):
                cur.execute(
                    "INSERT INTO guests (full_name, email, password_hash, phone, loyalty_tier) VALUES (%s, %s, %s, %s, %s)",
                    (fake.name(), f"guest{g_i+1}@example.in", DEMO_PASSWORD_HASH, fake.phone_number()[:15], random.choice(tiers)),
                )
                guest_ids.append(cur.lastrowid)

            # 6. Bookings + Invoices + Reviews (18 months: -510 days to +30 days)
            today = date.today()
            start_window = today - timedelta(days=510)
            booking_records = []

            for b_id in branch_ids:
                branch_rooms = rooms_by_branch[b_id]
                for r_id in branch_rooms:
                    cursor_date = start_window + timedelta(days=random.randint(0, 14))
                    while cursor_date < today + timedelta(days=25):
                        nights = random.randint(1, 4)
                        co_date = cursor_date + timedelta(days=nights)
                        g_id = random.choice(guest_ids)
                        eco_opted = random.random() < 0.45
                        nightly_rate = room_price_map[r_id]
                        subtotal = nightly_rate * nights
                        eco_disc = round(subtotal * 0.08, 2) if eco_opted else 0.0
                        tax = round((subtotal - eco_disc) * 0.12, 2)
                        grand_total = round(subtotal - eco_disc + tax, 2)

                        if co_date <= today:
                            status = "CANCELLED" if random.random() < 0.08 else "CHECKED_OUT"
                        elif cursor_date <= today < co_date:
                            status = "CHECKED_IN"
                        else:
                            status = "CONFIRMED"

                        cur.execute(
                            """INSERT INTO bookings
                            (guest_id, branch_id, room_id, check_in_date, check_out_date, num_guests, eco_stay_opted, total_amount_inr, status)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                            (g_id, b_id, r_id, cursor_date, co_date, random.randint(1, 3), eco_opted, grand_total, status),
                        )
                        bk_id = cur.lastrowid

                        pay_status = "REFUNDED" if status == "CANCELLED" else "PAID"
                        cur.execute(
                            """INSERT INTO invoices
                            (booking_id, subtotal_inr, tax_inr, eco_discount_inr, grand_total_inr, payment_status)
                            VALUES (%s, %s, %s, %s, %s, %s)""",
                            (bk_id, subtotal, tax, eco_disc, grand_total, pay_status),
                        )
                        inv_id = cur.lastrowid

                        pay_method = random.choice(["UPI", "CARD", "CASH", "NET_BANKING"])
                        tx_type = "REFUND" if status == "CANCELLED" else "SETTLEMENT"
                        cur.execute(
                            """INSERT INTO payments
                            (invoice_id, booking_id, amount_inr, payment_method, transaction_type)
                            VALUES (%s, %s, %s, %s, %s)""",
                            (inv_id, bk_id, grand_total, pay_method, tx_type),
                        )

                        if status == "CHECKED_IN":
                            cur.execute("UPDATE rooms SET status = 'OCCUPIED' WHERE room_id = %s", (r_id,))

                        if status == "CHECKED_OUT" and random.random() < 0.35:
                            rating = random.choices([3, 4, 5], weights=[10, 35, 55])[0]
                            comments = [
                                "Exceptional hospitality and spotless eco-friendly rooms.",
                                "Great location, smooth check-in, and delicious breakfast.",
                                "Loved the sustainable amenities and attentive staff.",
                                "Comfortable stay with fast Wi-Fi and quiet rooms.",
                                "Wonderful dining experience and warm concierge service.",
                            ]
                            cur.execute(
                                "INSERT INTO reviews (guest_id, branch_id, booking_id, rating, comment) VALUES (%s, %s, %s, %s, %s)",
                                (g_id, b_id, bk_id, rating, random.choice(comments)),
                            )

                        booking_records.append(bk_id)
                        cursor_date = co_date + timedelta(days=random.randint(2, 10))

            # 7. Restaurants, Tables, Reservations
            zones = ["INDOOR", "OUTDOOR", "ROOFTOP", "PRIVATE"]
            slots = ["12:30", "13:30", "19:00", "20:00", "21:00"]
            for b_idx, r_name, cuisine, cost2, open_t, close_t, rating, img in RESTAURANTS_DATA:
                b_id = branch_ids[b_idx]
                cur.execute(
                    """INSERT INTO restaurants
                    (branch_id, name, cuisine_type, avg_cost_for_two_inr, opening_time, closing_time, total_tables, total_capacity, rating, image_url)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (b_id, r_name, cuisine, cost2, open_t, close_t, 8, 32, rating, img),
                )
                rest_id = cur.lastrowid
                table_ids = []
                for t_i in range(1, 9):
                    cap = 2 if t_i <= 3 else (4 if t_i <= 6 else 6)
                    cur.execute(
                        "INSERT INTO restaurant_tables (restaurant_id, table_number, seating_capacity, location_zone) VALUES (%s, %s, %s, %s)",
                        (rest_id, f"T{t_i}", cap, zones[t_i % len(zones)]),
                    )
                    table_ids.append((cur.lastrowid, cap))

                for _ in range(15):
                    t_id, cap = random.choice(table_ids)
                    res_date = today + timedelta(days=random.randint(-10, 7))
                    cur.execute(
                        """INSERT INTO table_reservations
                        (restaurant_id, table_id, guest_id, reservation_date, time_slot, party_size, status, special_requests)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (
                            rest_id, t_id, random.choice(guest_ids),
                            res_date, random.choice(slots), random.randint(1, cap),
                            "COMPLETED" if res_date < today else "CONFIRMED",
                            random.choice([None, "Window seat preferred", "Anniversary dinner", "Vegan menu"]),
                        ),
                    )

            # 8. Service Tasks
            for b_id in branch_ids:
                for _ in range(4):
                    t_type = random.choice(["HOUSEKEEPING", "MAINTENANCE", "ROOM_SERVICE"])
                    d_type = "HOUSEKEEPING" if t_type == "HOUSEKEEPING" else ("MAINTENANCE" if t_type == "MAINTENANCE" else "F_AND_B")
                    cur.execute(
                        """INSERT INTO service_tasks
                        (branch_id, room_id, dept_id, assigned_staff_id, task_type, priority, status, notes)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (
                            b_id,
                            random.choice(rooms_by_branch[b_id]),
                            branch_depts[b_id][d_type],
                            random.choice(staff_by_branch[b_id]),
                            t_type,
                            random.choice(["LOW", "MEDIUM", "HIGH"]),
                            random.choice(["PENDING", "IN_PROGRESS", "COMPLETED"]),
                            f"Scheduled {t_type.lower().replace('_', ' ')} check",
                        ),
                    )

            # 9. Seed Named Demo Staff Accounts for Easy Viva Login
            demo_accounts = [
                (None, branch_ids[0], branch_depts[branch_ids[0]]["MANAGEMENT"], "Aaravind Hegde", "platform@staygrid.in", "PLATFORM_ADMIN", 185000.0),
                (chain_ids[0], branch_ids[0], branch_depts[branch_ids[0]]["MANAGEMENT"], "Vikramaditya Rao", "admin@staygrid.in", "CHAIN_ADMIN", 145000.0),
                (chain_ids[0], branch_ids[0], branch_depts[branch_ids[0]]["MANAGEMENT"], "Meera Nair", "manager@staygrid.in", "BRANCH_MANAGER", 95000.0),
                (chain_ids[0], branch_ids[0], branch_depts[branch_ids[0]]["FRONT_DESK"], "Riya Deshmukh", "frontdesk@staygrid.in", "FRONT_DESK", 36000.0),
                (chain_ids[0], branch_ids[0], branch_depts[branch_ids[0]]["HOUSEKEEPING"], "Karthik Menon", "depthead@staygrid.in", "DEPT_HEAD", 55000.0),
                (chain_ids[0], branch_ids[0], branch_depts[branch_ids[0]]["HOUSEKEEPING"], "Suresh Gowda", "staff@staygrid.in", "STAFF", 28000.0),
            ]
            for c_id, b_id, d_id, d_name, d_email, d_role, d_sal in demo_accounts:
                cur.execute(
                    """INSERT INTO staff (chain_id, branch_id, dept_id, full_name, email, password_hash, role, shift_start, shift_end, salary_inr)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, '09:00:00', '18:00:00', %s)""",
                    (c_id, b_id, d_id, d_name, d_email, DEMO_PASSWORD_HASH, d_role, d_sal),
                )

            # 10. Seed 3 Months of Payroll Records for all active staff
            cur.execute("SELECT staff_id, branch_id, salary_inr FROM staff WHERE employment_status = 'ACTIVE'")
            all_staff = cur.fetchall()
            pay_months = ["2026-10", "2026-11", "2026-12"]
            for s_id, s_branch, s_sal in all_staff:
                base_sal = float(s_sal)
                for pm in pay_months:
                    bonus = round(base_sal * 0.05, 2) if pm == "2026-11" else 0.0
                    ded = round(base_sal * 0.02, 2)
                    net = round(base_sal + bonus - ded, 2)
                    p_status = "PENDING" if pm == "2026-12" else "PAID"
                    paid_at = None if p_status == "PENDING" else f"{pm}-28 18:00:00"
                    cur.execute(
                        """INSERT INTO payroll_records
                        (staff_id, branch_id, pay_month, base_salary_inr, bonus_inr, deductions_inr, net_pay_inr, status, paid_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                        (s_id, s_branch, pm, base_sal, bonus, ded, net, p_status, paid_at),
                    )

        conn.commit()
        print("Seeded StayGrid database successfully!")
    except Exception as exc:
        conn.rollback()
        raise exc
    finally:
        conn.close()


if __name__ == "__main__":
    main()
