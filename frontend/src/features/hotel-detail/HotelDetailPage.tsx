import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Leaf, Lock, MapPin, Star, Users } from "lucide-react";
import { HotelBranch, ReviewItem, RoomType } from "../../shared/contracts";
import { PaymentGatewayModal } from "../../shared/components/PaymentGatewayModal";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { diffNights } from "../../shared/lib/dateUtils";
import { useAuthStore } from "../../shared/stores/authStore";
import { useBookingStore } from "../../shared/stores/bookingStore";
import { useUIStore } from "../../shared/stores/uiStore";

interface HotelDetailResponse {
  hotel: HotelBranch;
  room_types: RoomType[];
  reviews: ReviewItem[];
}

export function HotelDetailPage() {
  const navigate = useNavigate();
  const { selectedBranchId, setActiveTab } = useUIStore();
  const { checkIn, checkOut, guests, ecoStayOpted, setEcoStayOpted, setLastBooking } = useBookingStore();
  const { token, user } = useAuthStore();

  const [data, setData] = useState<HotelDetailResponse | null>(null);
  const [selectedRoomTypeId, setSelectedRoomTypeId] = useState<number | null>(null);
  const [paymentOption, setPaymentOption] = useState<"UPI" | "CARD" | "PAY_AT_HOTEL">("UPI");
  const [advanceMethod, setAdvanceMethod] = useState<"UPI" | "CARD">("UPI");
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [txnRef, setTxnRef] = useState<string | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    booking_id: number;
    booking_code: string;
    invoice_id: number;
    guest_id: number;
    guest_name: string;
    guest_email: string;
    guest_phone: string;
    hotel_name: string;
    hotel_address: string;
    room_type_name: string;
    room_number: string;
    nights: number;
    subtotal_inr: number;
    eco_discount_inr: number;
    loyalty_discount_inr: number;
    loyalty_tier: string;
    tax_inr: number;
    grand_total_inr: number;
    advance_paid_inr: number;
    balance_due_inr: number;
    payment_status: string;
    payment_method: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchDetail = () => {
    if (!selectedBranchId) return;
    apiRequest<HotelDetailResponse>(
      `/api/discovery/hotels/${selectedBranchId}?check_in=${checkIn}&check_out=${checkOut}`
    )
      .then((res) => {
        setData(res);
        if (res.room_types.length > 0 && selectedRoomTypeId === null) {
          setSelectedRoomTypeId(res.room_types[0].room_type_id);
        }
      })
      .catch((err: Error) => setErrorMsg(err.message));
  };

  useEffect(() => {
    fetchDetail();
  }, [selectedBranchId, checkIn, checkOut]);

  if (!data) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-center text-sm text-slate-500">
        Loading hotel details...
      </div>
    );
  }

  const { hotel, room_types, reviews } = data;
  const selectedRoom = room_types.find((r) => r.room_type_id === selectedRoomTypeId) ?? room_types[0];
  const nights = diffNights(checkIn, checkOut);
  const subtotal = (selectedRoom?.base_price_inr ?? 0) * nights;
  const ecoDiscount = ecoStayOpted ? Math.round(subtotal * 0.08) : 0;
  const loyaltyRate =
    user?.loyalty_tier === "PLATINUM"
      ? 0.08
      : user?.loyalty_tier === "GOLD"
      ? 0.05
      : user?.loyalty_tier === "SILVER"
      ? 0.03
      : 0;
  const loyaltyDiscount = Math.round(subtotal * loyaltyRate);
  const taxable = Math.max(0, subtotal - ecoDiscount - loyaltyDiscount);
  const tax = Math.round(taxable * 0.12);
  const grandTotal = taxable + tax;
  const advanceAmount = Math.round(grandTotal * 0.2);
  const balanceDue = grandTotal - advanceAmount;

  const handleBook = async (paidMethod: "UPI" | "CARD" | "NET_BANKING", refCode: string) => {
    if (!selectedRoom) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<NonNullable<typeof confirmedReceipt>>(
        "/api/bookings",
        {
          method: "POST",
          body: JSON.stringify({
            branch_id: hotel.branch_id,
            room_type_id: selectedRoom.room_type_id,
            check_in_date: checkIn,
            check_out_date: checkOut,
            num_guests: guests,
            eco_stay_opted: ecoStayOpted,
            payment_method: paymentOption === "PAY_AT_HOTEL" ? "PAY_AT_HOTEL" : paidMethod,
            advance_method: paidMethod === "CARD" ? "CARD" : "UPI",
            pay_at_hotel: paymentOption === "PAY_AT_HOTEL",
          }),
        },
        token
      );
      setTxnRef(refCode);
      setConfirmedReceipt(res);
      setLastBooking(res.guest_id, res.booking_code);
      fetchDetail();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Booking failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <button
        onClick={() => setActiveTab("discover")}
        className="mb-4 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#121212] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Discovery
      </button>

      <div className="overflow-hidden border border-[#E5E5E0] bg-white">
        <div className="relative h-64 w-full">
          <img src={hotel.image_url} alt={hotel.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 text-white">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-white/15 bg-black/70 px-3 py-0.5 text-xs font-semibold text-amber-300">
                {hotel.star_rating}-Star
              </span>
              {hotel.eco_certified && (
                <span className="flex items-center gap-1 bg-[#15803D] px-3 py-0.5 text-xs font-semibold text-white">
                  <Leaf className="h-3.5 w-3.5" /> Eco-Certified
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{hotel.name}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-200">
              <MapPin className="h-4 w-4" /> {hotel.address}, {hotel.city}, {hotel.state}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-12">
          {/* Room Types */}
          <div className="space-y-4 lg:col-span-7">
            <h2 className="text-lg font-bold text-slate-900">Select Room Category</h2>
            {room_types.map((rt) => {
              const amenities: string[] = Array.isArray(rt.amenities_json)
                ? rt.amenities_json
                : JSON.parse(rt.amenities_json || "[]");
              const isSelected = rt.room_type_id === selectedRoom?.room_type_id;
              const isSoldOut = rt.available_rooms <= 0;
              return (
                <div
                  key={rt.room_type_id}
                  onClick={() => !isSoldOut && setSelectedRoomTypeId(rt.room_type_id)}
                  className={`border p-4 transition ${
                    isSoldOut
                      ? "cursor-not-allowed border-[#E5E5E0] bg-[#f4f4f4] opacity-60"
                      : isSelected
                      ? "cursor-pointer border-2 border-[#121212] bg-[#FBFBF9]"
                      : "cursor-pointer border-[#E5E5E0] bg-white hover:border-[#121212]"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-bold text-[#121212]">{rt.type_name}</h3>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#52524E]">
                        <span className="flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" /> Max {rt.max_occupancy} guests
                        </span>
                        <span>• {rt.size_sqft} sq.ft</span>
                        {rt.available_rooms === 0 ? (
                          <span className="bg-neutral-200 px-2 py-0.5 text-[10px] font-bold uppercase text-neutral-700">
                            Sold Out
                          </span>
                        ) : rt.available_rooms <= 2 ? (
                          <span className="bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[#B45309]">
                            Only {rt.available_rooms} {rt.available_rooms === 1 ? "room" : "rooms"} left
                          </span>
                        ) : (
                          <span className="bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[#15803D]">
                            {rt.available_rooms} rooms available
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-bold text-slate-900">{formatINR(rt.base_price_inr)}</span>
                      <span className="block text-[11px] text-slate-500">per night</span>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {amenities.map((a) => (
                      <span key={a} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        {a}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Reviews */}
            <div className="pt-4">
              <h2 className="mb-3 text-lg font-bold text-slate-900">Guest Reviews</h2>
              <div className="space-y-3">
                {reviews.slice(0, 4).map((rev) => (
                  <div key={rev.review_id} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{rev.guest_name}</span>
                      <span className="flex items-center gap-1 text-xs font-bold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-amber-500" /> {rev.rating}/5
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{rev.comment}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Checkout Drawer */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <h3 className="text-base font-bold text-slate-900">Reservation Summary</h3>
              <p className="mt-1 text-xs text-slate-500">
                {checkIn} to {checkOut} ({nights} {nights === 1 ? "night" : "nights"}) • {guests} guests
              </p>

              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <input
                  type="checkbox"
                  checked={ecoStayOpted}
                  onChange={(e) => setEcoStayOpted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-emerald-400 text-emerald-600"
                />
                <div>
                  <span className="flex items-center gap-1 text-xs font-bold text-emerald-800">
                    <Leaf className="h-3.5 w-3.5" /> Opt-in to Eco-Stay (8% Off)
                  </span>
                  <p className="text-[11px] text-emerald-700">
                    Skip daily linen change & save ~140L water/night.
                  </p>
                </div>
              </label>

              <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
                <div className="mb-3">
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                    Payment Method
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(["UPI", "CARD", "PAY_AT_HOTEL"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPaymentOption(opt)}
                        className={`border py-1.5 text-[11px] font-semibold ${
                          paymentOption === opt
                            ? "border-[#121212] bg-[#121212] text-white"
                            : "border-[#E5E5E0] bg-white text-[#52524E]"
                        }`}
                      >
                        {opt.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                  {paymentOption === "PAY_AT_HOTEL" && (
                    <div className="mt-2.5 border border-[#E5E5E0] bg-white p-3 text-xs">
                      <div className="flex justify-between font-semibold text-[#121212]">
                        <span>Pay Now (20% Advance)</span>
                        <span>{formatINR(advanceAmount)}</span>
                      </div>
                      <div className="mt-1 flex justify-between text-[#52524E]">
                        <span>Balance Due at Check-In (80%)</span>
                        <span>{formatINR(balanceDue)}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase text-[#52524E]">Advance via:</span>
                        {(["UPI", "CARD"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setAdvanceMethod(m)}
                            className={`border px-2 py-0.5 text-[10px] font-semibold ${
                              advanceMethod === m
                                ? "border-[#121212] bg-[#121212] text-white"
                                : "border-[#E5E5E0] text-[#52524E]"
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Room Subtotal</span>
                  <span>{formatINR(subtotal)}</span>
                </div>
                {ecoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Eco-Stay Discount (8%)</span>
                    <span>-{formatINR(ecoDiscount)}</span>
                  </div>
                )}
                {loyaltyDiscount > 0 && (
                  <div className="flex justify-between text-[#B45309]">
                    <span>Loyalty Discount ({user?.loyalty_tier})</span>
                    <span>-{formatINR(loyaltyDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>GST (12%)</span>
                  <span>{formatINR(tax)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatINR(grandTotal)}</span>
                </div>
              </div>

              {errorMsg && (
                <div className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">
                  {errorMsg}
                </div>
              )}

              {confirmedReceipt ? (
                <div className="mt-4 border border-[#E5E5E0] bg-white p-4 text-xs">
                  <div className="flex items-center gap-2 font-bold uppercase tracking-[0.08em] text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" />
                    Booking Confirmed &amp; Tax Invoice
                  </div>
                  <div className="mt-3 space-y-1 text-[#121212]">
                    <p><strong>Booking Reference:</strong> <span className="font-mono font-bold">{confirmedReceipt.booking_code}</span> (Invoice #{confirmedReceipt.invoice_id})</p>
                    <p><strong>Property:</strong> {confirmedReceipt.hotel_name} — {confirmedReceipt.hotel_address}</p>
                    <p><strong>Room:</strong> Room {confirmedReceipt.room_number} ({confirmedReceipt.room_type_name}) • {confirmedReceipt.nights} nights</p>
                    <p><strong>Guest:</strong> {confirmedReceipt.guest_name} ({confirmedReceipt.guest_email})</p>
                    <p><strong>Dates:</strong> {checkIn} → {checkOut}</p>
                    {confirmedReceipt.loyalty_discount_inr > 0 && (
                      <p className="text-[#B45309]"><strong>Loyalty Savings ({confirmedReceipt.loyalty_tier}):</strong> -{formatINR(confirmedReceipt.loyalty_discount_inr)}</p>
                    )}
                    <p><strong>Total Paid Now ({confirmedReceipt.payment_method}):</strong> {formatINR(confirmedReceipt.advance_paid_inr)}</p>
                    {txnRef && <p><strong>Payment TXN Ref:</strong> <span className="font-mono">{txnRef}</span></p>}
                    {confirmedReceipt.balance_due_inr > 0 && (
                      <p className="font-semibold text-[#B45309]">
                        <strong>Balance Due at Hotel:</strong> {formatINR(confirmedReceipt.balance_due_inr)}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex gap-2 border-t border-[#E5E5E0] pt-3">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="border border-[#E5E5E0] px-3 py-1.5 text-[11px] font-semibold text-[#121212] hover:border-[#121212]"
                    >
                      Print Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("guest-portal")}
                      className="bg-[#121212] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      View in My Trips
                    </button>
                  </div>
                </div>
              ) : !user || user.role !== "GUEST" ? (
                <div className="mt-5 border border-[#E5E5E0] bg-white p-4 text-center">
                  <Lock className="mx-auto mb-2 h-5 w-5 text-[#121212]" />
                  <p className="text-xs font-bold text-[#121212]">Sign In Required to Book</p>
                  <p className="mt-0.5 text-[11px] text-[#52524E]">
                    Sign in as a guest to complete payment and track your invoice.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/login")}
                    className="mt-3 w-full bg-[#121212] py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white"
                  >
                    Sign In / Create Account to Book
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submitting || (selectedRoom?.available_rooms ?? 0) === 0}
                  onClick={() => setGatewayOpen(true)}
                  className="mt-5 w-full bg-[#121212] py-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#FBFBF9] transition hover:bg-[#1f1f1f] disabled:opacity-50"
                >
                  {submitting
                    ? "Confirming ACID Transaction..."
                    : paymentOption === "PAY_AT_HOTEL"
                    ? `Proceed to Pay ${formatINR(advanceAmount)} Advance`
                    : `Proceed to Pay ${formatINR(grandTotal)}`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <PaymentGatewayModal
        open={gatewayOpen}
        amountInr={paymentOption === "PAY_AT_HOTEL" ? advanceAmount : grandTotal}
        title={`${hotel.name} • ${selectedRoom?.type_name ?? ""} (${nights} nights)`}
        initialMethod={paymentOption === "CARD" || (paymentOption === "PAY_AT_HOTEL" && advanceMethod === "CARD") ? "CARD" : "UPI"}
        onClose={() => setGatewayOpen(false)}
        onSuccess={handleBook}
      />
    </div>
  );
}
