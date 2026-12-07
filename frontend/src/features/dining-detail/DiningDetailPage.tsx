import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock, MapPin, Star, UtensilsCrossed } from "lucide-react";
import { RestaurantItem, RestaurantTable } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { addDaysISO } from "../../shared/lib/dateUtils";
import { useAuthStore } from "../../shared/stores/authStore";
import { useBookingStore } from "../../shared/stores/bookingStore";
import { useUIStore } from "../../shared/stores/uiStore";

const LUNCH_SLOTS = ["12:30", "13:30", "14:30"];
const DINNER_SLOTS = ["19:00", "20:00", "21:00", "22:00"];
const ZONES = ["ALL", "INDOOR", "OUTDOOR", "ROOFTOP", "PRIVATE"] as const;

export function DiningDetailPage() {
  const { selectedRestaurantId, setActiveTab } = useUIStore();
  const { token, user } = useAuthStore();
  const { setLastBooking } = useBookingStore();

  const [restaurant, setRestaurant] = useState<(RestaurantItem & { address?: string }) | null>(null);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [resDate, setResDate] = useState(addDaysISO(new Date(), 1));
  const [session, setSession] = useState<"LUNCH" | "DINNER">("DINNER");
  const [timeSlot, setTimeSlot] = useState("19:00");
  const [zoneFilter, setZoneFilter] = useState<(typeof ZONES)[number]>("ALL");
  const [partySize, setPartySize] = useState(2);
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [specialRequests, setSpecialRequests] = useState("");
  const [guestName, setGuestName] = useState(user?.name ?? "");
  const [guestEmail, setGuestEmail] = useState(user?.email ?? "");
  const [guestPhone, setGuestPhone] = useState("+91-9876543210");
  const [pass, setPass] = useState<{
    reservation_id: number;
    reservation_code: string;
    guest_id: number;
    restaurant_name: string;
    restaurant_address: string;
    reservation_date: string;
    time_slot: string;
    party_size: number;
    table_number: string;
    location_zone: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchDetail = () => {
    if (!selectedRestaurantId) return;
    apiRequest<{ restaurant: RestaurantItem & { address?: string }; tables: RestaurantTable[] }>(
      `/api/dining/restaurants/${selectedRestaurantId}?reservation_date=${resDate}&time_slot=${timeSlot}`
    )
      .then((res) => {
        setRestaurant(res.restaurant);
        setTables(res.tables);
      })
      .catch((err: Error) => setErrorMsg(err.message));
  };

  useEffect(() => {
    setSelectedTableId(null);
    fetchDetail();
  }, [selectedRestaurantId, resDate, timeSlot]);

  if (!restaurant) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 text-center text-sm text-[#52524E]">
        Loading restaurant details...
      </div>
    );
  }

  const filteredTables = tables.filter(
    (t) => zoneFilter === "ALL" || t.location_zone === zoneFilter
  );
  const eligibleTables = filteredTables.filter(
    (t) => t.is_available && t.seating_capacity >= partySize
  );

  const handleReserve = async () => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<NonNullable<typeof pass>>(
        "/api/dining/reservations",
        {
          method: "POST",
          body: JSON.stringify({
            restaurant_id: restaurant.restaurant_id,
            reservation_date: resDate,
            time_slot: timeSlot,
            party_size: partySize,
            table_id: selectedTableId,
            special_requests: specialRequests || null,
            guest_id: user?.guest_id ?? 1,
            guest_name: !user ? guestName : undefined,
            guest_email: !user ? guestEmail : undefined,
            guest_phone: !user ? guestPhone : undefined,
          }),
        },
        token
      );
      setPass(res);
      setLastBooking(res.guest_id, res.reservation_code);
      setSelectedTableId(null);
      fetchDetail();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reservation failed");
    }
  };

  const activeSlots = session === "LUNCH" ? LUNCH_SLOTS : DINNER_SLOTS;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <button
        onClick={() => setActiveTab("discover")}
        className="mb-4 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#121212] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Discovery
      </button>

      <div className="overflow-hidden border border-[#E5E5E0] bg-white">
        <div className="relative h-60 w-full">
          <img src={restaurant.image_url} alt={restaurant.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-6 text-white">
            <span className="border border-white/20 bg-black/70 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-300">
              {restaurant.cuisine_type}
            </span>
            <h1 className="mt-2 text-2xl font-light sm:text-3xl">{restaurant.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-200">
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {restaurant.address ?? restaurant.branch_name}, {restaurant.city}
              </span>
              <span className="flex items-center gap-1 font-semibold text-amber-300">
                <Star className="h-3.5 w-3.5 fill-amber-300" /> {restaurant.rating}
              </span>
              <span>{formatINR(restaurant.avg_cost_for_two_inr)} for two</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-12">
          {/* Interactive Floor-Zone & Table Grid */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-[#121212]">
                <UtensilsCrossed className="h-4 w-4" />
                Select a Table ({timeSlot} • {eligibleTables.length} Available)
              </h2>
              <div className="flex flex-wrap gap-1">
                {ZONES.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoneFilter(z)}
                    className={`border px-2.5 py-1 text-[10px] font-bold uppercase ${
                      zoneFilter === z
                        ? "border-[#121212] bg-[#121212] text-white"
                        : "border-[#E5E5E0] bg-[#FBFBF9] text-[#52524E]"
                    }`}
                  >
                    {z}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {filteredTables.map((t) => {
                const fits = t.seating_capacity >= partySize;
                const selectable = t.is_available && fits;
                const isSelected = selectedTableId === t.table_id;
                return (
                  <button
                    key={t.table_id}
                    type="button"
                    disabled={!selectable}
                    onClick={() => setSelectedTableId(isSelected ? null : t.table_id)}
                    className={`border p-3 text-left transition ${
                      !t.is_available
                        ? "cursor-not-allowed border-[#E5E5E0] bg-[#f4f4f4] text-neutral-400"
                        : !fits
                        ? "cursor-not-allowed border-[#E5E5E0] bg-[#FBFBF9] opacity-50"
                        : isSelected
                        ? "border-2 border-[#121212] bg-[#FBFBF9]"
                        : "border-[#E5E5E0] bg-white hover:border-[#121212]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#121212]">{t.table_number}</span>
                      <span
                        className={`px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          t.is_available ? "bg-emerald-50 text-[#15803D]" : "bg-neutral-200 text-neutral-600"
                        }`}
                      >
                        {t.is_available ? "Free" : "Booked"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#52524E]">{t.seating_capacity} Seats</p>
                    <p className="mt-0.5 text-[10px] font-semibold uppercase text-[#121212]">
                      {t.location_zone}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#52524E]">
              {selectedTableId
                ? `Selected specific table: ${tables.find((x) => x.table_id === selectedTableId)?.table_number}`
                : "Click a specific table above, or leave unselected to auto-assign the best available table."}
            </p>
          </div>

          {/* Reservation Form & Pass */}
          <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-5 lg:col-span-5">
            <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
              Reserve Your Table
            </h3>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Date</label>
                  <input
                    type="date"
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                    className="mt-1 w-full border border-[#E5E5E0] bg-white px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Party Size</label>
                  <select
                    value={partySize}
                    onChange={(e) => setPartySize(Number(e.target.value))}
                    className="mt-1 w-full border border-[#E5E5E0] bg-white px-2.5 py-2 text-xs"
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? "Guest" : "Guests"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                    Session &amp; Time Slot
                  </label>
                  <div className="flex border border-[#E5E5E0] bg-white text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setSession("LUNCH");
                        setTimeSlot(LUNCH_SLOTS[0]);
                      }}
                      className={`px-2 py-0.5 ${session === "LUNCH" ? "bg-[#121212] text-white" : "text-[#52524E]"}`}
                    >
                      LUNCH
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSession("DINNER");
                        setTimeSlot(DINNER_SLOTS[0]);
                      }}
                      className={`px-2 py-0.5 ${session === "DINNER" ? "bg-[#121212] text-white" : "text-[#52524E]"}`}
                    >
                      DINNER
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTimeSlot(slot)}
                      className={`flex items-center gap-1 border px-2.5 py-1.5 text-xs font-semibold ${
                        timeSlot === slot
                          ? "border-[#121212] bg-[#121212] text-white"
                          : "border-[#E5E5E0] bg-white text-[#52524E]"
                      }`}
                    >
                      <Clock className="h-3 w-3" /> {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                  Special Requests
                </label>
                <input
                  type="text"
                  placeholder="Anniversary, window seat, vegan menu..."
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  className="mt-1 w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs"
                />
              </div>

              {!user && (
                <div className="space-y-2 border-t border-[#E5E5E0] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                    Guest Details (No Login Required)
                  </p>
                  <input
                    required
                    placeholder="Full Name"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full border border-[#E5E5E0] bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email Address"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="w-full border border-[#E5E5E0] bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    required
                    placeholder="Phone Number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    className="w-full border border-[#E5E5E0] bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700">{errorMsg}</div>
              )}

              {pass ? (
                <div className="border border-[#E5E5E0] bg-white p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-bold uppercase tracking-[0.08em] text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" />
                    Table Reservation Pass
                  </div>
                  <div className="mt-2 space-y-1 text-[#121212]">
                    <p><strong>Reference:</strong> <span className="font-mono font-bold">{pass.reservation_code}</span></p>
                    <p><strong>Venue:</strong> {pass.restaurant_name}</p>
                    <p><strong>Table:</strong> {pass.table_number} ({pass.location_zone}) • Party of {pass.party_size}</p>
                    <p><strong>When:</strong> {pass.reservation_date} at {pass.time_slot}</p>
                  </div>
                  <div className="mt-3 flex gap-2 border-t border-[#E5E5E0] pt-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab("guest-portal")}
                      className="bg-[#121212] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      View in My Trips &amp; Dining
                    </button>
                    <button
                      type="button"
                      onClick={() => setPass(null)}
                      className="border border-[#E5E5E0] px-3 py-1.5 text-[11px] font-semibold text-[#121212]"
                    >
                      Book Another
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={eligibleTables.length === 0}
                  onClick={() => void handleReserve()}
                  className="w-full bg-[#121212] py-3 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f] disabled:opacity-50"
                >
                  {eligibleTables.length > 0 ? "Confirm Table Reservation" : "No Tables Available"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
