"""
Discovery router: Haversine GPS search for hotels & restaurants,
live room availability, and hotel details.
"""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from app.auth import AuthUser, require_authenticated_guest
from app.database import db_readonly

router = APIRouter(prefix="/api/discovery", tags=["discovery"])


@router.get("/hotels")
def search_hotels(
    q: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    lat: Optional[float] = Query(default=None),
    lng: Optional[float] = Query(default=None),
    radius_km: float = Query(default=50.0, ge=1.0, le=2000.0),
    eco_only: bool = Query(default=False),
    min_stars: int = Query(default=1, ge=1, le=5),
    check_in: Optional[str] = Query(default=None),
    check_out: Optional[str] = Query(default=None),
):
    with db_readonly() as cur:
        use_geo = lat is not None and lng is not None
        distance_expr = (
            "(6371 * ACOS(LEAST(1.0, COS(RADIANS(%s)) * COS(RADIANS(hb.latitude)) "
            "* COS(RADIANS(hb.longitude) - RADIANS(%s)) + SIN(RADIANS(%s)) * SIN(RADIANS(hb.latitude)))))"
            if use_geo
            else "0.0"
        )
        params = [lat, lng, lat] if use_geo else []

        query = f"""
            SELECT
                hb.branch_id,
                hb.name,
                hb.city,
                hb.state,
                hb.address,
                CAST(hb.latitude AS DOUBLE) AS latitude,
                CAST(hb.longitude AS DOUBLE) AS longitude,
                hb.star_rating,
                hb.eco_certified,
                hb.contact_phone,
                hb.image_url,
                hc.name AS chain_name,
                ROUND({distance_expr}, 2) AS distance_km,
                COALESCE(MIN(rt.base_price_inr), 0) AS starting_price_inr,
                ROUND(COALESCE(AVG(rev.rating), 0), 1) AS avg_rating,
                COUNT(DISTINCT rev.review_id) AS review_count,
                COUNT(DISTINCT r.room_id) AS total_rooms
            FROM hotel_branches hb
            JOIN hotel_chains hc ON hb.chain_id = hc.chain_id
            LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
            LEFT JOIN rooms r ON hb.branch_id = r.branch_id
            LEFT JOIN reviews rev ON hb.branch_id = rev.branch_id
            WHERE hb.is_active = TRUE
              AND hb.property_type IN ('STAY_ONLY', 'STAY_AND_DINING')
              AND hb.star_rating >= %s
        """
        params.append(min_stars)

        if q and q.strip():
            like_q = f"%{q.strip().lower()}%"
            query += " AND (LOWER(hb.name) LIKE %s OR LOWER(hb.city) LIKE %s OR LOWER(hb.address) LIKE %s)"
            params.extend([like_q, like_q, like_q])
        if city:
            query += " AND LOWER(hb.city) LIKE %s"
            params.append(f"%{city.strip().lower()}%")
        if eco_only:
            query += " AND hb.eco_certified = TRUE"

        query += """
            GROUP BY hb.branch_id, hb.name, hb.city, hb.state, hb.address,
                     hb.latitude, hb.longitude, hb.star_rating, hb.eco_certified,
                     hb.contact_phone, hb.image_url, hc.name
        """
        if use_geo:
            query += " HAVING distance_km <= %s ORDER BY distance_km ASC"
            params.append(radius_km)
        else:
            query += " ORDER BY hb.star_rating DESC, avg_rating DESC"

        cur.execute(query, tuple(params))
        hotels = cur.fetchall()

        for h in hotels:
            h["starting_price_inr"] = float(h["starting_price_inr"] or 0)
            h["avg_rating"] = float(h["avg_rating"] or 0)
            h["distance_km"] = float(h["distance_km"] or 0)
            h["eco_certified"] = bool(h["eco_certified"])

    return {"hotels": hotels, "count": len(hotels)}


@router.get("/hotels/{branch_id}")
def get_hotel_detail(
    branch_id: int,
    check_in: Optional[str] = Query(default=None),
    check_out: Optional[str] = Query(default=None),
):
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT hb.*, hc.name AS chain_name, hc.sustainability_pledge,
                   CAST(hb.latitude AS DOUBLE) AS latitude,
                   CAST(hb.longitude AS DOUBLE) AS longitude,
                   ROUND(COALESCE(AVG(rev.rating), 0), 1) AS avg_rating,
                   COUNT(DISTINCT rev.review_id) AS review_count
            FROM hotel_branches hb
            JOIN hotel_chains hc ON hb.chain_id = hc.chain_id
            LEFT JOIN reviews rev ON hb.branch_id = rev.branch_id
            WHERE hb.branch_id = %s
            GROUP BY hb.branch_id, hc.name, hc.sustainability_pledge
            """,
            (branch_id,),
        )
        hotel = cur.fetchone()
        if not hotel:
            raise HTTPException(status_code=404, detail="Hotel branch not found")

        hotel["eco_certified"] = bool(hotel["eco_certified"])
        hotel["avg_rating"] = float(hotel["avg_rating"] or 0)

        cur.execute(
            """
            SELECT rt.room_type_id, rt.type_name, CAST(rt.base_price_inr AS DOUBLE) AS base_price_inr,
                   rt.max_occupancy, rt.amenities_json, rt.size_sqft,
                   COUNT(r.room_id) AS total_rooms
            FROM room_types rt
            LEFT JOIN rooms r ON rt.room_type_id = r.room_type_id
            WHERE rt.branch_id = %s
            GROUP BY rt.room_type_id
            ORDER BY rt.base_price_inr ASC
            """,
            (branch_id,),
        )
        room_types = cur.fetchall()

        for rt in room_types:
            if check_in and check_out:
                cur.execute(
                    """
                    SELECT COUNT(*) AS available_count
                    FROM rooms r
                    WHERE r.room_type_id = %s
                      AND r.status != 'MAINTENANCE'
                      AND r.room_id NOT IN (
                          SELECT b.room_id FROM bookings b
                          WHERE b.status IN ('CONFIRMED', 'CHECKED_IN')
                            AND b.check_in_date < %s
                            AND b.check_out_date > %s
                      )
                    """,
                    (rt["room_type_id"], check_out, check_in),
                )
                rt["available_rooms"] = int(cur.fetchone()["available_count"])
            else:
                rt["available_rooms"] = int(rt["total_rooms"])

        cur.execute(
            """
            SELECT rev.review_id, rev.rating, rev.comment, rev.created_at, g.full_name AS guest_name
            FROM reviews rev
            JOIN guests g ON rev.guest_id = g.guest_id
            WHERE rev.branch_id = %s
            ORDER BY rev.created_at DESC
            LIMIT 10
            """,
            (branch_id,),
        )
        reviews = cur.fetchall()

        cur.execute(
            "SELECT restaurant_id, name, cuisine_type, CAST(avg_cost_for_two_inr AS DOUBLE) AS avg_cost_for_two_inr, CAST(rating AS DOUBLE) AS rating, image_url FROM restaurants WHERE branch_id = %s",
            (branch_id,),
        )
        restaurants = cur.fetchall()

    return {
        "hotel": hotel,
        "room_types": room_types,
        "reviews": reviews,
        "restaurants": restaurants,
    }


@router.get("/cities")
def list_cities():
    with db_readonly() as cur:
        cur.execute("SELECT DISTINCT city FROM hotel_branches WHERE is_active = TRUE ORDER BY city ASC")
        return {"cities": [r["city"] for r in cur.fetchall()]}


@router.get("/recommendations")
def get_personalized_recommendations(user: AuthUser = Depends(require_authenticated_guest)):
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT hb.city,
                   COUNT(*) AS visits,
                   AVG(CASE WHEN b.eco_stay_opted THEN 1.0 ELSE 0.0 END) AS eco_ratio
            FROM bookings b
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            WHERE b.guest_id = %s AND b.status != 'CANCELLED'
            GROUP BY hb.city
            ORDER BY visits DESC
            """,
            (user.guest_id,),
        )
        history = cur.fetchall()
        preferred_cities = {r["city"] for r in history}
        eco_pref = any(float(r["eco_ratio"] or 0) >= 0.5 for r in history)

        cur.execute(
            """
            SELECT hb.branch_id, hb.name, hb.city, hb.state, hb.address,
                   CAST(hb.latitude AS DOUBLE) AS latitude,
                   CAST(hb.longitude AS DOUBLE) AS longitude,
                   hb.star_rating, hb.eco_certified, hb.image_url,
                   hc.name AS chain_name,
                   COALESCE(MIN(rt.base_price_inr), 0) AS starting_price_inr,
                   ROUND(COALESCE(AVG(rev.rating), 0), 1) AS avg_rating,
                   COUNT(DISTINCT rev.review_id) AS review_count
            FROM hotel_branches hb
            JOIN hotel_chains hc ON hb.chain_id = hc.chain_id
            LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
            LEFT JOIN reviews rev ON hb.branch_id = rev.branch_id
            WHERE hb.is_active = TRUE
              AND hb.property_type IN ('STAY_ONLY', 'STAY_AND_DINING')
            GROUP BY hb.branch_id, hb.name, hb.city, hb.state, hb.address,
                     hb.latitude, hb.longitude, hb.star_rating, hb.eco_certified,
                     hb.image_url, hc.name
            """
        )
        all_hotels = cur.fetchall()

        scored = []
        for h in all_hotels:
            h["starting_price_inr"] = float(h["starting_price_inr"] or 0)
            h["avg_rating"] = float(h["avg_rating"] or 0)
            h["eco_certified"] = bool(h["eco_certified"])

            score = h["avg_rating"]
            reasons = []
            if h["city"] in preferred_cities:
                score += 3.0
                reasons.append(f"Based on your {h['city']} stays")
            if eco_pref and h["eco_certified"]:
                score += 2.0
                reasons.append("Matches your Eco-Stay preference")
            if not reasons:
                reasons.append("Top-rated for your profile" if history else "Curated for new members")

            h["recommendation_reason"] = reasons[0]
            scored.append((score, h))

        scored.sort(key=lambda x: x[0], reverse=True)
        top_4 = [item[1] for item in scored[:4]]

    return {"recommendations": top_4}
