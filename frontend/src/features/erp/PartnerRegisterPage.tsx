import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import L from "leaflet";
import { CheckCircle2, Leaf, LocateFixed, MapPin, Plus, Search, Trash2 } from "lucide-react";
import { AuthUser } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { useAuthStore } from "../../shared/stores/authStore";

interface RoomTypeDraft {
  type_name: string;
  base_price_inr: number;
  rooms_count: number;
  max_occupancy: number;
}

export function PartnerRegisterPage() {
  const { setSession } = useAuthStore();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [hotelName, setHotelName] = useState("");
  const [city, setCity] = useState("Pune");
  const [stateName, setStateName] = useState("Maharashtra");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState(18.5204);
  const [longitude, setLongitude] = useState(73.8567);
  const [geoQuery, setGeoQuery] = useState("");
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [geoResults, setGeoResults] = useState<Array<{ display_name: string; lat: string; lon: string; address?: { city?: string; town?: string; state?: string } }>>([]);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const reverseGeocode = async (latVal: number, lngVal: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${latVal}&lon=${lngVal}`
      );
      const data = await res.json();
      if (data?.display_name) setAddress(data.display_name);
      const addr = data?.address;
      if (addr?.city || addr?.town || addr?.state_district) {
        setCity(addr.city || addr.town || addr.state_district);
      }
      if (addr?.state) setStateName(addr.state);
      setGeoStatus("Location pinned & address auto-filled.");
    } catch {
      setGeoStatus("Coordinates updated (address lookup unavailable).");
    }
  };

  useEffect(() => {
    if (step !== 1 || !mapContainerRef.current || mapInstanceRef.current) return;
    const map = L.map(mapContainerRef.current, { center: [latitude, longitude], zoom: 12 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    const marker = L.marker([latitude, longitude], { draggable: true }).addTo(map);
    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      setLatitude(Number(pos.lat.toFixed(6)));
      setLongitude(Number(pos.lng.toFixed(6)));
      void reverseGeocode(pos.lat, pos.lng);
    });
    map.on("click", (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      setLatitude(Number(e.latlng.lat.toFixed(6)));
      setLongitude(Number(e.latlng.lng.toFixed(6)));
      void reverseGeocode(e.latlng.lat, e.latlng.lng);
    });
    mapInstanceRef.current = map;
    markerRef.current = marker;
    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, [step]);

  useEffect(() => {
    if (mapInstanceRef.current && markerRef.current) {
      markerRef.current.setLatLng([latitude, longitude]);
      mapInstanceRef.current.setView([latitude, longitude], 13);
    }
  }, [latitude, longitude]);

  const handleSearchAddress = async () => {
    if (geoQuery.trim().length < 3) return;
    setGeoStatus("Searching address...");
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=in&limit=5&q=${encodeURIComponent(geoQuery)}`
    );
    const data = await res.json();
    setGeoResults(Array.isArray(data) ? data : []);
    setGeoStatus(Array.isArray(data) && data.length === 0 ? "No matching Indian address found." : null);
  };

  const handleUseCurrentGPS = () => {
    if (!navigator.geolocation) {
      setGeoStatus("Geolocation is not supported by your browser.");
      return;
    }
    setGeoStatus("Locating your GPS position...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latVal = Number(pos.coords.latitude.toFixed(6));
        const lngVal = Number(pos.coords.longitude.toFixed(6));
        setLatitude(latVal);
        setLongitude(lngVal);
        void reverseGeocode(latVal, lngVal);
      },
      (err) => {
        setGeoStatus(`GPS unavailable (${err.message}). Search an address or click on the map.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };
  const [starRating, setStarRating] = useState(5);
  const [propertyType, setPropertyType] = useState<"STAY_ONLY" | "DINING_ONLY" | "STAY_AND_DINING">("STAY_AND_DINING");
  const [gstin, setGstin] = useState("27AABCS1429B1ZS");
  const [ecoCertified, setEcoCertified] = useState(true);
  const [contactPhone, setContactPhone] = useState("+91-20-6123-4500");

  const [roomTypes, setRoomTypes] = useState<RoomTypeDraft[]>([
    { type_name: "Deluxe King", base_price_inr: 6500, rooms_count: 5, max_occupancy: 2 },
    { type_name: "Executive Suite", base_price_inr: 10500, rooms_count: 3, max_occupancy: 3 },
  ]);

  const [includeRestaurant, setIncludeRestaurant] = useState(true);
  const [restName, setRestName] = useState("");
  const [restCuisine, setRestCuisine] = useState("Modern Indian");
  const [restCost, setRestCost] = useState(2400);
  const [restCapacity, setRestCapacity] = useState(36);

  const [managerName, setManagerName] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [managerPassword, setManagerPassword] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ branch_id: number; token: string; user: AuthUser }>(
        "/api/partners/register-hotel",
        {
          method: "POST",
          body: JSON.stringify({
            chain_id: 1,
            hotel_name: hotelName,
            city,
            state: stateName,
            address,
            latitude,
            longitude,
            star_rating: starRating,
            property_type: propertyType,
            gstin: gstin || null,
            eco_certified: ecoCertified,
            contact_phone: contactPhone,
            room_types: propertyType !== "DINING_ONLY" ? roomTypes : undefined,
            restaurant:
              propertyType === "DINING_ONLY" || (propertyType === "STAY_AND_DINING" && includeRestaurant && restName.trim())
                ? {
                    name: restName.trim() || hotelName.trim(),
                    cuisine_type: restCuisine,
                    avg_cost_for_two_inr: restCost,
                    total_capacity: restCapacity,
                  }
                : null,
            manager_name: managerName,
            manager_email: managerEmail,
            manager_password: managerPassword,
          }),
        }
      );
      setSession(res.token, res.user);
      navigate("/erp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="border border-[#E5E5E0] bg-white p-8">
        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#15803D]">
          Hotel Partner Onboarding
        </span>
        <h1 className="mt-1 text-2xl font-light text-[#121212]">
          Register a New Property on StayGrid
        </h1>
        <p className="mt-1 text-xs text-[#52524E]">
          Atomic MySQL transaction: creates your branch, departments, multiple room categories, optional restaurant, and Manager ERP account.
        </p>

        <div className="mt-6 grid grid-cols-3 gap-2 border-b border-[#E5E5E0] pb-4 text-xs font-semibold uppercase tracking-[0.06em]">
          <button type="button" onClick={() => setStep(1)} className={step === 1 ? "text-[#121212]" : "text-[#52524E]"}>
            1. Property Identity
          </button>
          <button type="button" onClick={() => setStep(2)} className={step === 2 ? "text-[#121212]" : "text-[#52524E]"}>
            2. Rooms & Dining
          </button>
          <button type="button" onClick={() => setStep(3)} className={step === 3 ? "text-[#121212]" : "text-[#52524E]"}>
            3. Manager Account
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                  Property Type
                </label>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "STAY_ONLY", label: "Stay Only (Hotel)" },
                      { id: "DINING_ONLY", label: "Dining Only (Restaurant)" },
                      { id: "STAY_AND_DINING", label: "Stay & Dining (Both)" },
                    ] as const
                  ).map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setPropertyType(pt.id)}
                      className={`border px-3 py-2 text-xs font-semibold ${
                        propertyType === pt.id
                          ? "border-[#121212] bg-[#121212] text-white"
                          : "border-[#E5E5E0] bg-[#FBFBF9] text-[#52524E]"
                      }`}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Property / Venue Name</label>
                <input required value={hotelName} onChange={(e) => setHotelName(e.target.value)} placeholder="StayGrid Koregaon Park" className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">City</label>
                <input required value={city} onChange={(e) => setCity(e.target.value)} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">State</label>
                <input required value={stateName} onChange={(e) => setStateName(e.target.value)} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Full Address</label>
                <input required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Lane 7, Koregaon Park" className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                  Search Address or Locality (Auto-fills Location)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    value={geoQuery}
                    onChange={(e) => setGeoQuery(e.target.value)}
                    placeholder="e.g., Koregaon Park, Pune or Indiranagar, Bengaluru"
                    className="flex-1 border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSearchAddress()}
                    className="flex items-center gap-1 bg-[#121212] px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Search className="h-3.5 w-3.5" /> Find
                  </button>
                  <button
                    type="button"
                    onClick={handleUseCurrentGPS}
                    title="Use Current Location"
                    className="flex items-center gap-1 border border-[#E5E5E0] bg-white px-3 py-2 text-xs font-semibold text-[#121212]"
                  >
                    <LocateFixed className="h-3.5 w-3.5" /> GPS
                  </button>
                </div>
                {geoResults.length > 0 && (
                  <div className="mt-1 border border-[#E5E5E0] bg-white">
                    {geoResults.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setLatitude(Number(item.lat));
                          setLongitude(Number(item.lon));
                          setAddress(item.display_name);
                          if (item.address?.city || item.address?.town) {
                            setCity(item.address.city || item.address.town || city);
                          }
                          if (item.address?.state) {
                            setStateName(item.address.state);
                          }
                          setGeoResults([]);
                        }}
                        className="flex w-full items-center gap-2 border-b border-[#E5E5E0] px-3 py-2 text-left text-xs hover:bg-[#FBFBF9]"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        <span className="truncate">{item.display_name}</span>
                      </button>
                    ))}
                  </div>
                )}
                {geoStatus && <p className="mt-1.5 text-xs font-medium text-[#15803D]">{geoStatus}</p>}
                <div ref={mapContainerRef} className="mt-2 h-48 w-full border border-[#E5E5E0] bg-[#f4f4f4]" />
                <p className="mt-1 text-[11px] text-[#52524E]">
                  Click anywhere or drag the pin to fine-tune your property location.
                </p>
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">GSTIN / Trade License</label>
                <input value={gstin} onChange={(e) => setGstin(e.target.value)} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Star Rating</label>
                <select value={starRating} onChange={(e) => setStarRating(Number(e.target.value))} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm">
                  {[5, 4, 3].map((s) => <option key={s} value={s}>{s}-Star</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Contact Phone</label>
                <input required value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <label className="flex items-center gap-2 pt-5">
                <input type="checkbox" checked={ecoCertified} onChange={(e) => setEcoCertified(e.target.checked)} />
                <Leaf className="h-4 w-4 text-[#15803D]" />
                <span className="text-xs font-semibold text-[#121212]">Eco-Certified Property</span>
              </label>
              <div className="flex justify-end sm:col-span-2">
                <button type="button" onClick={() => setStep(2)} className="bg-[#121212] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white">
                  Next: Rooms & Dining →
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              {propertyType !== "DINING_ONLY" && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-[0.08em] text-[#121212]">Room Categories</span>
                    <button
                      type="button"
                      onClick={() => setRoomTypes([...roomTypes, { type_name: "Standard Room", base_price_inr: 4500, rooms_count: 4, max_occupancy: 2 }])}
                      className="flex items-center gap-1 border border-[#E5E5E0] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <Plus className="h-3 w-3" /> Add Category
                    </button>
                  </div>
                  <div className="space-y-2">
                    {roomTypes.map((rt, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 border border-[#E5E5E0] bg-[#FBFBF9] p-2.5">
                        <input
                          value={rt.type_name}
                          onChange={(e) => {
                            const next = [...roomTypes];
                            next[idx].type_name = e.target.value;
                            setRoomTypes(next);
                          }}
                          placeholder="Category"
                          className="col-span-5 border border-[#E5E5E0] bg-white px-2 py-1 text-xs"
                        />
                        <input
                          type="number"
                          value={rt.base_price_inr}
                          onChange={(e) => {
                            const next = [...roomTypes];
                            next[idx].base_price_inr = Number(e.target.value);
                            setRoomTypes(next);
                          }}
                          placeholder="Rate ₹"
                          className="col-span-3 border border-[#E5E5E0] bg-white px-2 py-1 text-xs"
                        />
                        <input
                          type="number"
                          value={rt.rooms_count}
                          onChange={(e) => {
                            const next = [...roomTypes];
                            next[idx].rooms_count = Number(e.target.value);
                            setRoomTypes(next);
                          }}
                          placeholder="Rooms"
                          className="col-span-3 border border-[#E5E5E0] bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => roomTypes.length > 1 && setRoomTypes(roomTypes.filter((_, i) => i !== idx))}
                          className="col-span-1 flex items-center justify-center text-[#52524E] hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {propertyType !== "STAY_ONLY" && (
                <div className={propertyType === "STAY_AND_DINING" ? "border-t border-[#E5E5E0] pt-4" : ""}>
                  {propertyType === "STAY_AND_DINING" ? (
                    <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#121212]">
                      <input type="checkbox" checked={includeRestaurant} onChange={(e) => setIncludeRestaurant(e.target.checked)} />
                      Include In-House Restaurant (Optional)
                    </label>
                  ) : (
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#121212]">
                      Restaurant &amp; Dining Tables Setup
                    </p>
                  )}
                  {(propertyType === "DINING_ONLY" || includeRestaurant) && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <input required={propertyType === "DINING_ONLY"} value={restName} onChange={(e) => setRestName(e.target.value)} placeholder="Restaurant Name (e.g. Banyan Bistro)" className="border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-xs" />
                      <input value={restCuisine} onChange={(e) => setRestCuisine(e.target.value)} placeholder="Cuisine Type" className="border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-xs" />
                      <input type="number" value={restCost} onChange={(e) => setRestCost(Number(e.target.value))} placeholder="Avg Cost for Two (₹)" className="border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-xs" />
                      <input type="number" value={restCapacity} onChange={(e) => setRestCapacity(Number(e.target.value))} placeholder="Seating Capacity" className="border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-xs" />
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="border border-[#E5E5E0] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em]">
                  ← Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="bg-[#121212] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white">
                  Next: Manager Account →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Branch Manager Name</label>
                <input required value={managerName} onChange={(e) => setManagerName(e.target.value)} placeholder="Rohan Kulkarni" className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Manager Email</label>
                <input required type="email" value={managerEmail} onChange={(e) => setManagerEmail(e.target.value)} placeholder="rohan@staygrid.in" className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Manager Password</label>
                <input required type="password" value={managerPassword} onChange={(e) => setManagerPassword(e.target.value)} className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-sm" />
              </div>
              {error && <p className="text-xs font-medium text-[#d0021b]">{error}</p>}
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="border border-[#E5E5E0] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.08em]">
                  ← Back
                </button>
                <button type="submit" disabled={submitting} className="flex items-center gap-2 bg-[#15803D] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white disabled:opacity-50">
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Registering..." : "Complete Property Onboarding"}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
