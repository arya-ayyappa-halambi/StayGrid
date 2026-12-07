import { useEffect, useState } from "react";
import { Award, ChevronDown, ChevronUp, Droplets, FileText, Leaf, MapPin, MessageSquarePlus, Search, UtensilsCrossed, XCircle, Zap } from "lucide-react";

interface GuestAnalytics {
  total_stays: number;
  total_nights: number;
  total_dining: number;
  total_spend_inr: number;
  total_savings_inr: number;
  water_saved_liters: number;
  energy_saved_kwh: number;
  loyalty_tier: string;
  next_tier: string;
  progress_pct: number;
  amount_to_next_tier_inr: number;
  city_breakdown: Array<{ city: string; stays: number; spend_inr: number }>;
}
import { BookingRecord, TableReservationRecord } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { useAuthStore } from "../../shared/stores/authStore";
import { useBookingStore } from "../../shared/stores/bookingStore";

export function GuestPortalPage() {
  const { token, user } = useAuthStore();
  const { lastGuestId } = useBookingStore();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [guestSummary, setGuestSummary] = useState<{ full_name: string; email: string; loyalty_tier: string; lifetime_spend_inr: number } | null>(null);
  const [reservations, setReservations] = useState<TableReservationRecord[]>([]);
  const [analytics, setAnalytics] = useState<GuestAnalytics | null>(null);
  const [lookupQuery, setLookupQuery] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);
  const [cancelReceipt, setCancelReceipt] = useState<string | null>(null);
  const [reviewBookingId, setReviewBookingId] = useState<number | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const loadData = async () => {
    if (!token || user?.role !== "GUEST") return;
    const gId = user.guest_id ?? lastGuestId ?? 1;
    const [bRes, dRes, aRes] = await Promise.all([
      apiRequest<{ guest?: { full_name: string; email: string; loyalty_tier: string; lifetime_spend_inr: number }; bookings: BookingRecord[] }>(
        `/api/bookings/my?guest_id=${gId}`,
        {},
        token
      ),
      apiRequest<{ reservations: TableReservationRecord[] }>(`/api/dining/reservations/my?guest_id=${gId}`, {}, token),
      apiRequest<GuestAnalytics>(`/api/bookings/my-analytics`, {}, token),
    ]);
    if (bRes.guest) setGuestSummary(bRes.guest);
    setBookings(bRes.bookings);
    setReservations(dRes.reservations);
    setAnalytics(aRes);
  };

  useEffect(() => {
    void loadData();
  }, [user?.guest_id, lastGuestId, token]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) {
      await loadData();
      return;
    }
    const isCode = lookupQuery.trim().toUpperCase().startsWith("SG-");
    const param = isCode ? `code=${encodeURIComponent(lookupQuery.trim())}` : `email=${encodeURIComponent(lookupQuery.trim())}`;
    const res = await apiRequest<{ bookings: BookingRecord[] }>(`/api/bookings/lookup?${param}`);
    setBookings(res.bookings);
  };

  const computeCancelPreview = (b: BookingRecord) => {
    const daysUntil = Math.ceil(
      (new Date(b.check_in_date).getTime() - new Date().setHours(0, 0, 0, 0)) / (1000 * 60 * 60 * 24)
    );
    const paid = b.advance_paid_inr && b.advance_paid_inr > 0 ? b.advance_paid_inr : b.grand_total_inr;
    const isFree = daysUntil >= 2;
    const fee = isFree ? 0 : Math.round(Math.min(paid, b.grand_total_inr * 0.25));
    const refund = Math.max(0, paid - fee);
    return { isFree, paid, fee, refund };
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const res = await apiRequest<{
      booking_id: number;
      cancellation_fee_inr: number;
      refund_amount_inr: number;
      policy_tier: string;
    }>(`/api/bookings/${cancelTarget.booking_id}/cancel`, { method: "POST" }, token);
    setCancelTarget(null);
    setCancelReceipt(
      `Booking #${res.booking_id} cancelled (${res.policy_tier.replace(/_/g, " ")}). Cancellation Fee: ${formatINR(res.cancellation_fee_inr)} • Net Refund: ${formatINR(res.refund_amount_inr)}.`
    );
    await loadData();
  };

  const handleCancelReservation = async (reservationId: number) => {
    await apiRequest(`/api/dining/reservations/${reservationId}/cancel`, { method: "POST" }, token);
    await loadData();
  };

  const handleSubmitReview = async () => {
    if (!reviewBookingId || comment.trim().length < 5) return;
    await apiRequest(
      "/api/bookings/reviews",
      {
        method: "POST",
        body: JSON.stringify({ booking_id: reviewBookingId, rating, comment }),
      },
      token
    );
    setReviewBookingId(null);
    setComment("");
    await loadData();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-light text-[#121212]">My Trips, Digital Invoices &amp; Dining</h1>
          <p className="text-xs text-[#52524E]">Manage room reservations, GST invoices, cancellation refunds, and restaurant tables.</p>
        </div>

        {guestSummary && (
          <div className="flex items-center gap-3 border border-[#E5E5E0] bg-white px-4 py-2.5">
            <Award className="h-5 w-5 text-[#B45309]" />
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Loyalty Status</span>
              <p className="text-xs font-bold text-[#121212]">
                {guestSummary.loyalty_tier} MEMBER • Spend {formatINR(guestSummary.lifetime_spend_inr)}
              </p>
            </div>
          </div>
        )}
      </div>

      {analytics && (
        <section className="space-y-4 border border-[#E5E5E0] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E0] pb-4">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                Personal Travel &amp; Loyalty Analytics
              </span>
              <h2 className="text-base font-semibold text-[#121212]">
                {analytics.loyalty_tier} Tier Progress
              </h2>
            </div>
            <div className="min-w-[240px] flex-1 max-w-md space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#121212]">
                  {analytics.next_tier === analytics.loyalty_tier
                    ? "Top Platinum Tier Unlocked"
                    : `${formatINR(analytics.amount_to_next_tier_inr)} to ${analytics.next_tier}`}
                </span>
                <span className="font-bold text-[#B45309]">{analytics.progress_pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden bg-[#F4F3EE]">
                <div
                  className="h-full bg-[#B45309] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, analytics.progress_pct))}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Completed &amp; Active Stays</p>
              <p className="mt-1 text-xl font-light text-[#121212]">{analytics.total_stays}</p>
              <p className="text-[11px] text-[#52524E]">{analytics.total_nights} nights booked</p>
            </div>
            <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Dining Reservations</p>
              <p className="mt-1 text-xl font-light text-[#121212]">{analytics.total_dining}</p>
              <p className="text-[11px] text-[#52524E]">Confirmed / completed tables</p>
            </div>
            <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Total Spend &amp; Savings</p>
              <p className="mt-1 text-xl font-light text-[#121212]">{formatINR(analytics.total_spend_inr)}</p>
              <p className="text-[11px] font-semibold text-[#15803D]">
                Saved {formatINR(analytics.total_savings_inr)} via offers &amp; eco
              </p>
            </div>
            <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-3">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#15803D]">
                <Leaf className="h-3 w-3" /> Eco Impact
              </p>
              <div className="mt-1 flex items-center gap-3 text-xs font-semibold text-[#121212]">
                <span className="flex items-center gap-1">
                  <Droplets className="h-3.5 w-3.5 text-sky-600" /> {analytics.water_saved_liters.toFixed(0)} L
                </span>
                <span className="flex items-center gap-1">
                  <Zap className="h-3.5 w-3.5 text-amber-600" /> {analytics.energy_saved_kwh.toFixed(1)} kWh
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#52524E]">Saved from green stays</p>
            </div>
          </div>

          {analytics.city_breakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                <MapPin className="h-3 w-3" /> Cities Visited:
              </span>
              {analytics.city_breakdown.map((c) => (
                <span
                  key={c.city}
                  className="border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1 text-[11px] font-medium text-[#121212]"
                >
                  {c.city} ({c.stays} {c.stays === 1 ? "stay" : "stays"} • {formatINR(c.spend_inr)})
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Find Booking by Reference or Email */}
      <form onSubmit={(e) => void handleLookup(e)} className="flex gap-2 border border-[#E5E5E0] bg-white p-2">
        <input
          value={lookupQuery}
          onChange={(e) => setLookupQuery(e.target.value)}
          placeholder="Find booking by Reference (e.g. SG-2026-004501) or Email..."
          className="flex-1 bg-transparent px-2 py-1 text-xs text-[#121212] focus:outline-none"
        />
        <button type="submit" className="flex items-center gap-1 bg-[#121212] px-4 py-1.5 text-xs font-semibold text-white">
          <Search className="h-3.5 w-3.5" /> Lookup
        </button>
      </form>

      {cancelReceipt && (
        <div className="border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-[#15803D]">
          {cancelReceipt}
        </div>
      )}

      {/* Room Bookings */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
          <FileText className="h-4 w-4" /> Room Bookings &amp; Invoices
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {bookings.map((b) => (
            <div key={b.booking_id} className="border border-[#E5E5E0] bg-white p-5">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#121212]">
                    {b.booking_code ?? `Booking #${b.booking_id}`}
                  </span>
                  <h3 className="text-base font-bold text-[#121212]">{b.branch_name}</h3>
                  <p className="text-xs text-[#52524E]">
                    {b.city} • Room {b.room_number} ({b.type_name})
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    b.status === "CANCELLED"
                      ? "bg-red-50 text-red-700"
                      : b.status === "CHECKED_OUT"
                      ? "bg-[#f4f4f4] text-[#52524E]"
                      : "bg-emerald-50 text-[#15803D]"
                  }`}
                >
                  {b.status}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#52524E]">
                <span>{b.check_in_date} → {b.check_out_date}</span>
                {b.eco_stay_opted && (
                  <span className="flex items-center gap-1 font-semibold text-[#15803D]">
                    <Leaf className="h-3.5 w-3.5" /> Eco-Stay
                  </span>
                )}
              </div>

              {b.status === "CANCELLED" && (
                <div className="mt-2 border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-[11px] text-[#52524E]">
                  Fee: <strong>{formatINR(b.cancellation_fee_inr ?? 0)}</strong> • Refunded:{" "}
                  <strong className="text-[#15803D]">{formatINR(b.refund_amount_inr ?? 0)}</strong>
                </div>
              )}

              <div className="mt-4 flex items-center justify-between border-t border-[#E5E5E0] pt-3 text-xs">
                <div>
                  <span className="text-[#52524E]">Invoice #{b.invoice_id} ({b.payment_status}): </span>
                  <span className="text-sm font-bold text-[#121212]">{formatINR(b.grand_total_inr)}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setExpandedId(expandedId === b.booking_id ? null : b.booking_id)}
                    className="flex items-center gap-1 border border-[#E5E5E0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#121212]"
                  >
                    {expandedId === b.booking_id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    Details
                  </button>
                  {b.status === "CONFIRMED" && (
                    <button
                      onClick={() => setCancelTarget(b)}
                      className="flex items-center gap-1 border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                  {b.status === "CHECKED_OUT" && !b.has_review && (
                    <button
                      onClick={() => setReviewBookingId(b.booking_id)}
                      className="flex items-center gap-1 bg-[#121212] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" /> Review
                    </button>
                  )}
                </div>
              </div>

              {expandedId === b.booking_id && (
                <div className="mt-3 space-y-1 border-t border-[#E5E5E0] bg-[#FBFBF9] p-3 text-[11px] text-[#52524E]">
                  <p><strong>Guest:</strong> {b.guest_name} ({b.guest_email} • {b.guest_phone})</p>
                  <p><strong>Address:</strong> {b.branch_address}, {b.city} • Channel: {b.booking_channel ?? "ONLINE"}</p>
                  <p>
                    <strong>Fare Breakdown:</strong> Subtotal {formatINR(b.subtotal_inr)}
                    {b.eco_discount_inr > 0 ? ` • Eco -${formatINR(b.eco_discount_inr)}` : ""}
                    {(b.loyalty_discount_inr ?? 0) > 0 ? ` • Loyalty -${formatINR(b.loyalty_discount_inr ?? 0)}` : ""}
                    {` • GST ${formatINR(b.tax_inr)}`}
                  </p>
                  {(b.balance_due_inr ?? 0) > 0 && (
                    <p className="font-semibold text-[#B45309]">
                      Balance Due at Check-In: {formatINR(b.balance_due_inr ?? 0)}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Table Reservations */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
          <UtensilsCrossed className="h-4 w-4" /> Restaurant Table Reservations
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {reservations.map((r) => (
            <div key={r.reservation_id} className="border border-[#E5E5E0] bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="block font-mono text-[10px] font-bold text-[#52524E]">
                    {r.reservation_code ?? `RES #${r.reservation_id}`}
                  </span>
                  <span className="text-xs font-bold text-[#121212]">{r.restaurant_name}</span>
                </div>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold ${
                    r.status === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-[#15803D]"
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#52524E]">{r.cuisine_type} • {r.city}</p>
              <p className="mt-2 text-xs font-medium text-[#121212]">
                {r.reservation_date} at {r.time_slot} • Table {r.table_number} ({r.location_zone})
              </p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-[#52524E]">Party of {r.party_size}</span>
                {r.status === "CONFIRMED" && (
                  <button
                    onClick={() => void handleCancelReservation(r.reservation_id)}
                    className="border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700"
                  >
                    Cancel Table
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Cancellation Fee & Refund Breakdown Modal */}
      {cancelTarget && (() => {
        const preview = computeCancelPreview(cancelTarget);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
              <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
                Confirm Cancellation &amp; Refund Breakdown
              </h3>
              <p className="mt-1 text-xs text-[#52524E]">
                {cancelTarget.branch_name} • Check-in: {cancelTarget.check_in_date}
              </p>
              <div className="mt-4 space-y-2 border border-[#E5E5E0] bg-white p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#52524E]">Policy Tier</span>
                  <span className="font-bold text-[#121212]">
                    {preview.isFree ? "Free Cancellation (48h+)" : "Late Cancellation (25% Fee)"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52524E]">Amount Paid</span>
                  <span>{formatINR(preview.paid)}</span>
                </div>
                <div className="flex justify-between text-red-700">
                  <span>Cancellation Fee</span>
                  <span>-{formatINR(preview.fee)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E5E5E0] pt-2 text-sm font-bold text-[#15803D]">
                  <span>Net Refund</span>
                  <span>{formatINR(preview.refund)}</span>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  onClick={() => setCancelTarget(null)}
                  className="border border-[#E5E5E0] bg-white px-4 py-2 text-xs font-semibold text-[#121212]"
                >
                  Keep Booking
                </button>
                <button
                  onClick={() => void handleConfirmCancel()}
                  className="bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  Confirm Cancellation
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Review Modal */}
      {reviewBookingId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
            <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">Write a Verified Review</h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#52524E]">Rating (1-5)</label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>{n} Stars</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#52524E]">Comment</label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share your experience..."
                  className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setReviewBookingId(null)}
                  className="border border-[#E5E5E0] bg-white px-4 py-2 text-xs font-semibold text-[#52524E]"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleSubmitReview()}
                  className="bg-[#121212] px-4 py-2 text-xs font-semibold text-white"
                >
                  Submit Review
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
