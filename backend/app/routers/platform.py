"""
Platform Super Admin HQ router (PLATFORM_ADMIN only):
- Partner Hotels & Chains Governance (create chains, suspend/activate branches, verify eco-cert)
- Customer / Guest Directory & Review Moderation (loyalty tiers, remove spam reviews)
- Platform-Wide Revenue & Commission Summary (GMV, 10% platform commission, refunds, net payouts)
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.auth import AuthUser, require_roles
from app.database import db_readonly, db_transaction

router = APIRouter(prefix="/api/platform", tags=["platform"])

PLATFORM_ONLY = ("PLATFORM_ADMIN",)


class CreateChainRequest(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    headquarters_city: str = Field(min_length=2, max_length=80)
    sustainability_pledge: str = Field(min_length=5, max_length=255)


class BranchStatusRequest(BaseModel):
    is_active: bool


class BranchEcoRequest(BaseModel):
    eco_certified: bool


class GuestTierRequest(BaseModel):
    loyalty_tier: str


@router.get("/overview")
def get_platform_overview(user: AuthUser = Depends(require_roles(*PLATFORM_ONLY))):
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT hc.chain_id, hc.name, hc.headquarters_city, hc.sustainability_pledge,
                   COUNT(DISTINCT hb.branch_id) AS branch_count,
                   ROUND(COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN i.grand_total_inr ELSE 0 END), 0), 2) AS chain_gmv_inr
            FROM hotel_chains hc
            LEFT JOIN hotel_branches hb ON hc.chain_id = hb.chain_id
            LEFT JOIN bookings b ON hb.branch_id = b.branch_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            GROUP BY hc.chain_id, hc.name, hc.headquarters_city, hc.sustainability_pledge
            ORDER BY chain_gmv_inr DESC
            """
        )
        chains = cur.fetchall()
        for c in chains:
            c["chain_gmv_inr"] = float(c["chain_gmv_inr"] or 0)

        cur.execute(
            """
            SELECT hb.branch_id, hb.chain_id, hc.name AS chain_name, hb.name, hb.city, hb.state,
                   hb.star_rating, hb.eco_certified, hb.is_active,
                   COUNT(DISTINCT b.booking_id) AS total_bookings,
                   ROUND(COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN i.grand_total_inr ELSE 0 END), 0), 2) AS gmv_inr
            FROM hotel_branches hb
            JOIN hotel_chains hc ON hb.chain_id = hc.chain_id
            LEFT JOIN bookings b ON hb.branch_id = b.branch_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            GROUP BY hb.branch_id, hb.chain_id, hc.name, hb.name, hb.city, hb.state,
                     hb.star_rating, hb.eco_certified, hb.is_active
            ORDER BY hb.branch_id ASC
            """
        )
        branches = cur.fetchall()
        for b in branches:
            b["eco_certified"] = bool(b["eco_certified"])
            b["is_active"] = bool(b["is_active"])
            b["gmv_inr"] = float(b["gmv_inr"] or 0)

        cur.execute(
            """
            SELECT
                ROUND(COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN i.grand_total_inr ELSE 0 END), 0), 2) AS total_gmv_inr,
                ROUND(COALESCE(SUM(i.refund_amount_inr), 0), 2) AS total_refunds_inr
            FROM invoices i
            JOIN bookings b ON i.booking_id = b.booking_id
            """
        )
        fin = cur.fetchone()
        total_gmv = float(fin["total_gmv_inr"] or 0)
        total_refunds = float(fin["total_refunds_inr"] or 0)
        platform_commission = round(total_gmv * 0.10, 2)
        net_hotel_payouts = round(total_gmv - platform_commission, 2)

    return {
        "chains": chains,
        "branches": branches,
        "financials": {
            "total_gmv_inr": total_gmv,
            "platform_commission_inr": platform_commission,
            "total_refunds_inr": total_refunds,
            "net_hotel_payouts_inr": net_hotel_payouts,
        },
    }


@router.post("/chains")
def create_hotel_chain(req: CreateChainRequest, user: AuthUser = Depends(require_roles(*PLATFORM_ONLY))):
    with db_transaction() as cur:
        cur.execute("SELECT chain_id FROM hotel_chains WHERE LOWER(name) = LOWER(%s)", (req.name.strip(),))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Hotel chain name already exists")
        cur.execute(
            "INSERT INTO hotel_chains (name, headquarters_city, sustainability_pledge) VALUES (%s, %s, %s)",
            (req.name.strip(), req.headquarters_city.strip(), req.sustainability_pledge.strip()),
        )
        return {"chain_id": cur.lastrowid, "name": req.name.strip()}


@router.patch("/branches/{branch_id}/status")
def toggle_branch_status(
    branch_id: int,
    req: BranchStatusRequest,
    user: AuthUser = Depends(require_roles(*PLATFORM_ONLY)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id FROM hotel_branches WHERE branch_id = %s", (branch_id,))
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Branch not found")
        cur.execute("UPDATE hotel_branches SET is_active = %s WHERE branch_id = %s", (req.is_active, branch_id))
    return {"branch_id": branch_id, "is_active": req.is_active}


@router.patch("/branches/{branch_id}/eco")
def toggle_branch_eco(
    branch_id: int,
    req: BranchEcoRequest,
    user: AuthUser = Depends(require_roles(*PLATFORM_ONLY)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id FROM hotel_branches WHERE branch_id = %s", (branch_id,))
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Branch not found")
        cur.execute("UPDATE hotel_branches SET eco_certified = %s WHERE branch_id = %s", (req.eco_certified, branch_id))
    return {"branch_id": branch_id, "eco_certified": req.eco_certified}


@router.get("/guests")
def list_platform_guests_and_reviews(user: AuthUser = Depends(require_roles(*PLATFORM_ONLY))):
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT g.guest_id, g.full_name, g.email, g.phone, g.loyalty_tier,
                   COUNT(b.booking_id) AS total_bookings,
                   ROUND(COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN i.grand_total_inr ELSE 0 END), 0), 2) AS lifetime_spend_inr
            FROM guests g
            LEFT JOIN bookings b ON g.guest_id = b.guest_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            GROUP BY g.guest_id, g.full_name, g.email, g.phone, g.loyalty_tier
            ORDER BY lifetime_spend_inr DESC, g.guest_id DESC
            LIMIT 60
            """
        )
        guests = cur.fetchall()
        for g in guests:
            g["lifetime_spend_inr"] = float(g["lifetime_spend_inr"] or 0)

        cur.execute(
            """
            SELECT rev.review_id, rev.rating, rev.comment, rev.created_at,
                   g.full_name AS guest_name, hb.name AS branch_name, hb.city
            FROM reviews rev
            JOIN guests g ON rev.guest_id = g.guest_id
            JOIN hotel_branches hb ON rev.branch_id = hb.branch_id
            ORDER BY rev.created_at DESC
            LIMIT 40
            """
        )
        reviews = cur.fetchall()

    return {"guests": guests, "reviews": reviews}


@router.patch("/guests/{guest_id}/tier")
def update_guest_tier(
    guest_id: int,
    req: GuestTierRequest,
    user: AuthUser = Depends(require_roles(*PLATFORM_ONLY)),
):
    tier = req.loyalty_tier.upper()
    if tier not in ("BRONZE", "SILVER", "GOLD", "PLATINUM"):
        raise HTTPException(status_code=400, detail="Invalid loyalty tier")
    with db_transaction() as cur:
        cur.execute("SELECT guest_id FROM guests WHERE guest_id = %s", (guest_id,))
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Guest not found")
        cur.execute("UPDATE guests SET loyalty_tier = %s WHERE guest_id = %s", (tier, guest_id))
    return {"guest_id": guest_id, "loyalty_tier": tier}


@router.delete("/reviews/{review_id}")
def delete_review(review_id: int, user: AuthUser = Depends(require_roles(*PLATFORM_ONLY))):
    with db_transaction() as cur:
        cur.execute("DELETE FROM reviews WHERE review_id = %s", (review_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Review not found")
    return {"review_id": review_id, "deleted": True}
