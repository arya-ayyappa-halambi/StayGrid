import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock, Star, UtensilsCrossed } from "lucide-react";
import { RestaurantItem, RestaurantTable } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { addDaysISO } from "../../shared/lib/dateUtils";
import { useAuthStore } from "../../shared/stores/authStore";
import { useUIStore } from "../../shared/stores/uiStore";

const TIME_SLOTS = ["12:30", "13:30", "19:00", "20:00", "21:00"];

export function DiningDetailPage() {
  const { selectedRestaurantId, setActiveTab } = useUIStore();
  const { token, user } = useAuthStore();

  const [restaurant, setRestaurant] = useState<RestaurantItem | null>(null);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [resDate, setResDate] = useState(addDaysISO(new Date(), 1));
  const [timeSlot, setTimeSlot] = useState("19:00");
  const [partySize, setPartySize] = useState(2);
  const [specialRequests, setSpecialRequests] = useState("");
  const [guestName, setGuestName] = useState(user?.name ?? "");
  const [guestEmail, setGuestEmail] = useState(user?.email ?? "");
  const [guestPhone, setGuestPhone] = useState("+91-9876543210");
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedRestaurantId) return;
    apiRequest<{ restaurant: RestaurantItem; tables: RestaurantTable[] }>(
      `/api/dining/restaurants/${selectedRestaurantId}?reservation_date=${resDate}&time_slot=${timeSlot}`
    )
      .then((res) => {
        setRestaurant(res.restaurant);
        setTables(res.tables);
      })
      .catch((err: Error) => setErrorMsg(err.message));
  }, [selectedRestaurantId, resDate, timeSlot]);

  if (!restaurant) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 text-center text-sm text-slate-500">
        Loading restaurant details...
      </div>
    );
  }

  const availableTables = tables.filter((t) => t.is_available && t.seating_capacity >= partySize);

  const handleReserve = async () => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ reservation_id: number; table_number: string; location_zone: string }>(
        "/api/dining/reservations",
        {
          method: "POST",
          body: JSON.stringify({
            restaurant_id: restaurant.restaurant_id,
            reservation_date: resDate,
            time_slot: timeSlot,
            party_size: partySize,
            special_requests: specialRequests || null,
            guest_id: user?.guest_id ?? 1,
            guest_name: !user ? guestName : undefined,
            guest_email: !user ? guestEmail : undefined,
            guest_phone: !user ? guestPhone : undefined,
          }),
        },
        token
      );
      setConfirmation(
        `Table ${res.table_number} (${res.location_zone}) reserved! Confirmation #${res.reservation_id}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reservation failed");
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <button
        onClick={() => setActiveTab("discover")}
        className="mb-4 flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:text-blue-800"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Discovery
      </button>

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="relative h-56 w-full">
          <img src={restaurant.image_url} alt={restaurant.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-6 text-white">
            <span className="rounded-full bg-blue-600 px-3 py-0.5 text-xs font-semibold">
              {restaurant.cuisine_type}
            </span>
            <h1 className="mt-2 text-2xl font-bold">{restaurant.name}</h1>
            <p className="mt-1 flex items-center gap-3 text-xs text-slate-200">
              <span>{restaurant.branch_name}, {restaurant.city}</span>
              <span className="flex items-center gap-1 font-semibold text-amber-300">
                <Star className="h-3.5 w-3.5 fill-amber-300" /> {restaurant.rating}
              </span>
              <span>{formatINR(restaurant.avg_cost_for_two_inr)} for two</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-12">
          <div className="space-y-4 md:col-span-7">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <UtensilsCrossed className="h-4 w-4 text-blue-600" />
              Live Table Availability ({timeSlot})
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {tables.map((t) => (
                <div
                  key={t.table_id}
                  className={`rounded-xl border p-3 text-center ${
                    t.is_available
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                      : "border-slate-200 bg-slate-100 text-slate-400"
                  }`}
                >
                  <p className="text-sm font-bold">{t.table_number}</p>
                  <p className="text-[11px]">{t.seating_capacity} Seats</p>
                  <p className="mt-1 text-[10px] font-semibold uppercase">{t.location_zone}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 md:col-span-5">
            <h3 className="text-base font-bold text-slate-900">Reserve a Table</h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Date</label>
                <input
                  type="date"
                  value={resDate}
                  onChange={(e) => setResDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Time Slot</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setTimeSlot(slot)}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        timeSlot === slot
                          ? "bg-blue-600 text-white"
                          : "bg-white text-slate-700 ring-1 ring-slate-200"
                      }`}
                    >
                      <Clock className="h-3 w-3" /> {slot}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Party Size</label>
                <select
                  value={partySize}
                  onChange={(e) => setPartySize(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "Guest" : "Guests"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Special Requests</label>
                <input
                  type="text"
                  placeholder="Window seat, vegan menu..."
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>

              {!user && (
                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    Guest Details (No Login Required)
                  </p>
                  <input
                    required
                    placeholder="Full Name"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email Address"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <input
                    required
                    placeholder="Phone Number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700">{errorMsg}</div>
              )}

              {confirmation ? (
                <div className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {confirmation}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={availableTables.length === 0}
                  onClick={() => void handleReserve()}
                  className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {availableTables.length > 0 ? "Confirm Table Reservation" : "No Tables Available"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
