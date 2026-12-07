import { useEffect, useState } from "react";
import { BedDouble, LayoutGrid, Leaf, LocateFixed, Map as MapIcon, MapPin, Search, Sparkles, Star, Users, UtensilsCrossed } from "lucide-react";
import { HotelBranch, RestaurantItem } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { MapView } from "../../shared/components/MapView";
import { useBookingStore } from "../../shared/stores/bookingStore";
import { useLocationStore } from "../../shared/stores/locationStore";
import { useUIStore } from "../../shared/stores/uiStore";
import { useAuthStore } from "../../shared/stores/authStore";

type RecommendedHotel = HotelBranch & { recommendation_reason?: string };

export function DiscoveryPage() {
  const { user, token } = useAuthStore();
  const { city, lat, lng, ecoOnly, setCity, setGeo, setEcoOnly } = useLocationStore();
  const { checkIn, checkOut, guests, setDates, setGuests } = useBookingStore();
  const { discoveryMode, setDiscoveryMode, openHotelDetail, openDiningDetail } = useUIStore();

  const [cities, setCities] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [hotels, setHotels] = useState<HotelBranch[]>([]);
  const [recommendedHotels, setRecommendedHotels] = useState<RecommendedHotel[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");

  useEffect(() => {
    apiRequest<{ cities: string[] }>("/api/discovery/cities")
      .then((res) => setCities(res.cities))
      .catch(() => setCities([]));
  }, []);

  const fetchResults = async () => {
    setLoading(true);
    try {
      if (discoveryMode === "stays") {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (city) params.set("city", city);
        if (lat !== null && lng !== null) {
          params.set("lat", String(lat));
          params.set("lng", String(lng));
          params.set("radius_km", "500");
        }
        if (ecoOnly) params.set("eco_only", "true");
        const res = await apiRequest<{ hotels: HotelBranch[] }>(`/api/discovery/hotels?${params.toString()}`);
        setHotels(res.hotels);
      } else {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (city) params.set("city", city);
        const res = await apiRequest<{ restaurants: RestaurantItem[] }>(`/api/dining/restaurants?${params.toString()}`);
        setRestaurants(res.restaurants);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchResults();
  }, [discoveryMode, city, lat, lng, ecoOnly, searchQuery]);

  useEffect(() => {
    if (!token || user?.role !== "GUEST") {
      setRecommendedHotels([]);
      return;
    }
    apiRequest<{ recommendations: RecommendedHotel[] }>("/api/discovery/recommendations", {}, token)
      .then((res) => setRecommendedHotels(res.recommendations))
      .catch(() => setRecommendedHotels([]));
  }, [token, user?.role, user?.guest_id]);

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation is not supported by your browser.");
      return;
    }
    setGpsStatus("Locating your position...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo(pos.coords.latitude, pos.coords.longitude);
        setGpsStatus("Showing properties near your current GPS location.");
      },
      (err) => {
        setGpsStatus(`Location unavailable (${err.message}). Select a city instead.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const mapItems =
    discoveryMode === "stays"
      ? hotels.map((h) => ({
          id: h.branch_id,
          title: h.name,
          lat: h.latitude,
          lng: h.longitude,
          priceInr: h.starting_price_inr,
          ecoCertified: h.eco_certified,
        }))
      : restaurants.map((r) => ({
          id: r.restaurant_id,
          title: r.name,
          lat: r.latitude,
          lng: r.longitude,
          priceInr: r.avg_cost_for_two_inr,
          ecoCertified: false,
        }));

  const recIds = new Set(recommendedHotels.map((r) => r.branch_id));
  const remainingHotels =
    user?.role === "GUEST" && recommendedHotels.length > 0 && hotels.length > recommendedHotels.length
      ? hotels.filter((h) => !recIds.has(h.branch_id))
      : hotels;

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      {/* Editorial Hero & Floating Search Dock */}
      <section className="mb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#52524E]">
              Curated Stays &amp; Fine Dining
            </span>
            <h1 className="mt-1 text-3xl font-light tracking-tight text-[#121212] sm:text-4xl">
              Discover India&apos;s Finest Properties
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex border border-[#E5E5E0] bg-white p-1">
              <button
                onClick={() => setDiscoveryMode("stays")}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] transition ${
                  discoveryMode === "stays" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
                }`}
              >
                <BedDouble className="h-3.5 w-3.5" />
                Stays
              </button>
              <button
                onClick={() => setDiscoveryMode("dining")}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] transition ${
                  discoveryMode === "dining" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
                }`}
              >
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Dining
              </button>
            </div>

            <button
              type="button"
              onClick={() => setViewMode(viewMode === "grid" ? "map" : "grid")}
              className="flex items-center gap-2 border border-[#121212] bg-[#121212] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f]"
            >
              {viewMode === "grid" ? (
                <>
                  <MapIcon className="h-3.5 w-3.5" /> Map View
                </>
              ) : (
                <>
                  <LayoutGrid className="h-3.5 w-3.5" /> List View
                </>
              )}
            </button>
          </div>
        </div>

        {/* Floating White Search Dock */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchResults();
          }}
          className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-[#E5E5E0] bg-white p-3.5 shadow-sm md:grid-cols-12"
        >
          <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 md:col-span-3">
            <Search className="h-4 w-4 shrink-0 text-[#52524E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={discoveryMode === "stays" ? "Search hotel or locality..." : "Search restaurant or cuisine..."}
              className="w-full bg-transparent text-sm font-medium text-[#121212] placeholder:text-[#52524E] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 md:col-span-2">
            <MapPin className="h-4 w-4 shrink-0 text-[#121212]" />
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full bg-transparent text-sm font-medium text-[#121212] focus:outline-none"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleUseGPS}
              title="Use my GPS location"
              className="rounded-lg border border-[#E5E5E0] bg-white p-1.5 text-[#121212] hover:bg-[#f4f4f4]"
            >
              <LocateFixed className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 md:col-span-3">
            <input
              type="date"
              value={checkIn}
              onChange={(e) => setDates(e.target.value, checkOut)}
              className="w-full bg-transparent text-xs font-medium text-[#121212] focus:outline-none"
            />
            <span className="text-[#52524E]">→</span>
            <input
              type="date"
              value={checkOut}
              onChange={(e) => setDates(checkIn, e.target.value)}
              className="w-full bg-transparent text-xs font-medium text-[#121212] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 md:col-span-2">
            <Users className="h-4 w-4 text-[#52524E]" />
            <select
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="w-full bg-transparent text-sm font-medium text-[#121212] focus:outline-none"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "Guest" : "Guests"}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setEcoOnly(!ecoOnly)}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition md:col-span-1 ${
              ecoOnly
                ? "border-[#15803D] bg-emerald-50 text-[#15803D]"
                : "border-[#E5E5E0] text-[#52524E] hover:border-[#121212] hover:text-[#121212]"
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            Eco
          </button>

          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#121212] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f] md:col-span-1"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>
        {gpsStatus && (
          <p className="mt-2 text-xs font-medium text-[#52524E]">{gpsStatus}</p>
        )}
      </section>

      {viewMode === "map" ? (
        <section>
          <MapView
            items={mapItems}
            onSelect={(id) =>
              discoveryMode === "stays" ? openHotelDetail(id) : openDiningDetail(id)
            }
          />
        </section>
      ) : (
        <>
          {/* Recommended For You Rail (Only when logged in as Guest, personalized from DB) */}
          {discoveryMode === "stays" && user?.role === "GUEST" && recommendedHotels.length > 0 && (
            <section className="mb-7">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#15803D]" />
                <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#121212]">
                  Recommended For You, {user.name.split(" ")[0]}
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {recommendedHotels.map((h) => (
                  <div
                    key={`rec-${h.branch_id}`}
                    onClick={() => openHotelDetail(h.branch_id)}
                    className="group cursor-pointer overflow-hidden border border-[#E5E5E0] bg-white transition hover:border-[#121212]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#f4f4f4]">
                      <img
                        src={h.image_url}
                        alt={h.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      {h.eco_certified && (
                        <span className="absolute left-3 top-3 flex items-center gap-1 bg-[#15803D] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                          <Leaf className="h-3 w-3" /> Eco-Certified
                        </span>
                      )}
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                          {h.city}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-bold text-[#121212]">
                          <Star className="h-3 w-3 fill-[#121212]" /> {h.avg_rating > 0 ? h.avg_rating : "New"}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-[#121212]">{h.name}</h3>
                      {h.recommendation_reason && (
                        <p className="mt-1 text-[11px] font-medium text-[#15803D]">
                          {h.recommendation_reason}
                        </p>
                      )}
                      <p className="mt-2 text-sm font-bold text-[#121212]">
                        {formatINR(h.starting_price_inr)}{" "}
                        <span className="text-xs font-normal text-[#52524E]">/night</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Full-Width 3-Column Curated Properties Grid */}
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#121212]">
                {discoveryMode === "stays" ? "All Curated Properties" : "Fine Dining & Restaurants"}
              </h2>
              <span className="text-xs text-[#52524E]">
                {discoveryMode === "stays" ? `${hotels.length} properties` : `${restaurants.length} restaurants`}
              </span>
            </div>

            {loading ? (
              <div className="border border-[#E5E5E0] bg-white p-10 text-center text-sm text-[#52524E]">
                Querying live MySQL inventory...
              </div>
            ) : discoveryMode === "stays" ? (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {remainingHotels.map((hotel) => (
                  <div
                    key={hotel.branch_id}
                    onClick={() => openHotelDetail(hotel.branch_id)}
                    className="group flex cursor-pointer flex-col overflow-hidden border border-[#E5E5E0] bg-white transition hover:border-[#121212]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#f4f4f4]">
                      <img
                        src={hotel.image_url}
                        alt={hotel.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      {hotel.eco_certified && (
                        <span className="absolute left-3 top-3 flex items-center gap-1 bg-[#15803D] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
                          <Leaf className="h-3 w-3" /> Eco-Certified
                        </span>
                      )}
                      {hotel.avg_rating >= 4.7 && hotel.review_count >= 5 && (
                        <span className="absolute right-3 top-3 bg-[#121212] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300">
                          Top Rated
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#52524E]">
                              {hotel.chain_name}
                            </span>
                            <h3 className="text-base font-bold text-[#121212]">{hotel.name}</h3>
                          </div>
                          <div className="flex items-center gap-1 border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-0.5 text-xs font-bold text-[#121212]">
                            <Star className="h-3 w-3 fill-[#121212]" />
                            {hotel.avg_rating > 0 ? hotel.avg_rating : "New"}
                          </div>
                        </div>
                        <p className="mt-1 flex items-center gap-1 text-xs text-[#52524E]">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{hotel.address}, {hotel.city}</span>
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#E5E5E0] pt-3">
                        <div>
                          <span className="text-base font-bold text-[#121212]">
                            {formatINR(hotel.starting_price_inr)}
                          </span>
                          <span className="text-xs text-[#52524E]"> /night</span>
                          <p className="text-[11px] text-[#52524E]">{hotel.review_count} verified reviews</p>
                        </div>
                        <span className="bg-[#121212] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white group-hover:bg-[#1f1f1f]">
                          View Rooms &amp; Book
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {restaurants.map((rest) => (
                  <div
                    key={rest.restaurant_id}
                    onClick={() => openDiningDetail(rest.restaurant_id)}
                    className="group flex cursor-pointer flex-col overflow-hidden border border-[#E5E5E0] bg-white transition hover:border-[#121212]"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden bg-[#f4f4f4]">
                      <img
                        src={rest.image_url}
                        alt={rest.name}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#52524E]">
                              {rest.branch_name}
                            </span>
                            <h3 className="text-base font-bold text-[#121212]">{rest.name}</h3>
                          </div>
                          <div className="flex items-center gap-1 border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-0.5 text-xs font-bold text-[#121212]">
                            <Star className="h-3 w-3 fill-[#121212]" />
                            {rest.rating}
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-[#52524E]">
                          {rest.cuisine_type} • {rest.city}
                        </p>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-[#E5E5E0] pt-3">
                        <span className="text-sm font-bold text-[#121212]">
                          {formatINR(rest.avg_cost_for_two_inr)}{" "}
                          <span className="text-xs font-normal text-[#52524E]">for two</span>
                        </span>
                        <span className="bg-[#121212] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-white">
                          Reserve Table
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
