import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Code2, Database, Droplets, Leaf, TrendingUp, X, Zap } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ForecastResponse, RubricInsight, SustainabilityBranch } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { useAuthStore } from "../../shared/stores/authStore";

interface EcoBookingTrace {
  booking_id: number;
  booking_code: string;
  guest_name: string;
  branch_name: string;
  city: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  water_saved_liters: number;
  energy_saved_kwh: number;
  food_waste_reduced_kg: number;
  status: string;
}

interface SustainabilityResponse {
  totals: {
    water_saved_liters: number;
    energy_saved_kwh: number;
    food_waste_reduced_kg: number;
    eco_adoption_pct: number;
    eco_bookings?: number;
    total_bookings?: number;
    eco_nights?: number;
  };
  methodology?: {
    water_per_eco_night_l: number;
    energy_per_eco_night_kwh: number;
    food_waste_per_eco_night_kg: number;
  };
  branches: SustainabilityBranch[];
  recent_eco_bookings?: EcoBookingTrace[];
}

interface MonthlyForecastPoint {
  month_label: string;
  month_num: number;
  year: number;
  season: string;
  predicted_occupancy_pct: number;
  projected_revenue_inr: number;
  recommended_multiplier: number;
  pricing_action: string;
}

interface DowBreakdownPoint {
  day_name: string;
  is_weekend: boolean;
  avg_occupancy_pct: number;
  avg_daily_revenue_inr: number;
  demand_tier: string;
  suggested_adjustment_pct: number;
}

interface SeasonBreakdownPoint {
  season_name: string;
  months_label: string;
  avg_occupancy_pct: number;
  avg_daily_revenue_inr: number;
  recommended_multiplier: number;
  strategy: string;
}

interface LocalityPeerPoint {
  branch_id: number;
  branch_name: string;
  city: string;
  locality: string;
  star_rating: number;
  eco_certified: boolean;
  avg_nightly_rate_inr: number;
  historical_occupancy_pct: number;
  predicted_30d_occupancy_pct: number;
  projected_30d_revenue_inr: number;
  demand_signal: string;
  is_current: boolean;
}

interface MlRecommendation {
  id: string;
  category: string;
  title: string;
  impact_label: string;
  reason: string;
  suggested_multiplier: number;
}

type ExtendedForecast = ForecastResponse & {
  status?: string;
  recorded_bookings?: number;
  required_minimum?: number;
  branch_name?: string;
  city?: string;
  base_rate_inr?: number;
  monthly_forecast?: MonthlyForecastPoint[];
  day_of_week_breakdown?: DowBreakdownPoint[];
  season_breakdown?: SeasonBreakdownPoint[];
  locality_comparison?: LocalityPeerPoint[];
  recommendations?: MlRecommendation[];
};

export function AnalyticsDashboardPage({ branchId }: { branchId?: number }) {
  const { token } = useAuthStore();
  const [insights, setInsights] = useState<RubricInsight[]>([]);
  const [sustainability, setSustainability] = useState<SustainabilityResponse | null>(null);
  const [forecast, setForecast] = useState<ExtendedForecast | null>(null);
  const [forecastTab, setForecastTab] = useState<"daily" | "monthly" | "dow" | "season" | "locality">("daily");
  const [selectedSql, setSelectedSql] = useState<RubricInsight | null>(null);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);
  const [showEcoTrace, setShowEcoTrace] = useState(false);

  const handleApplyPricing = async (customMult?: number) => {
    if (!forecast) return;
    const mult = customMult ?? (forecast.summary as { recommended_multiplier?: number }).recommended_multiplier ?? 1.05;
    await apiRequest(
      "/api/analytics/apply-pricing",
      {
        method: "PATCH",
        body: JSON.stringify({ branch_id: forecast.branch_id, multiplier: mult }),
      },
      token
    );
    setAppliedMsg(`Applied ${Math.round((mult - 1) * 100)}% rate adjustment to Branch #${forecast.branch_id} in MySQL! Live on Discovery & Map.`);
  };

  useEffect(() => {
    const q = branchId !== undefined ? `?branch_id=${branchId}` : "";
    Promise.all([
      apiRequest<{ insights: RubricInsight[] }>(`/api/analytics/rubric-insights${q}`, {}, token),
      apiRequest<SustainabilityResponse>(`/api/analytics/sustainability${q}`, {}, token),
      apiRequest<ForecastResponse & { status?: string; recorded_bookings?: number; required_minimum?: number }>(
        `/api/analytics/forecast${q}`,
        {},
        token
      ),
    ]).then(([insRes, susRes, fcRes]) => {
      setInsights(insRes.insights);
      setSustainability(susRes);
      setForecast(fcRes);
    });
  }, [branchId, token]);

  return (
    <div className="w-full space-y-8 px-4 py-5 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Executive Analytics, Sustainability & ML Forecast</h1>
        <p className="text-sm text-slate-500">
          Live MySQL 8.0 aggregations, Scikit-Learn RandomForestRegressor (90-day forecast), and ESG metrics.
        </p>
      </div>

      {/* ML 90-Day Forecast */}
      {forecast && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <TrendingUp className="h-5 w-5 text-blue-600" />
                90-Day Occupancy & Revenue Forecast (Scikit-Learn)
              </h2>
              <p className="text-xs text-slate-500">
                Trained on MySQL View <code className="rounded bg-slate-100 px-1">vw_ml_daily_occupancy</code> • Model R²: {forecast.model_r2}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="rounded-xl bg-blue-50 px-4 py-2 text-right">
                <p className="text-[11px] font-semibold text-blue-700">Avg Predicted Occupancy</p>
                <p className="text-lg font-bold text-blue-900">{forecast.summary.avg_predicted_occupancy}%</p>
              </div>
              <div className="rounded-xl bg-emerald-50 px-4 py-2 text-right">
                <p className="text-[11px] font-semibold text-emerald-700">Projected 90d Revenue</p>
                <p className="text-lg font-bold text-emerald-900">
                  {formatINR(forecast.summary.projected_90d_revenue_inr)}
                </p>
              </div>
              <button
                onClick={() => void handleApplyPricing()}
                className="bg-[#121212] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f]"
              >
                Apply Recommended Price
              </button>
            </div>
          </div>

          {appliedMsg && (
            <div className="mb-4 border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-[#15803D]">
              {appliedMsg}
            </div>
          )}

          {forecast.status === "insufficient_data" ? (
            <div className="border border-[#E5E5E0] bg-[#FBFBF9] p-6 text-center">
              <p className="text-sm font-semibold text-[#121212]">
                Collecting Real Hotel History ({forecast.recorded_bookings ?? 0}/{forecast.required_minimum ?? 14} days)
              </p>
              <p className="mt-1 text-xs text-[#52524E]">
                ML forecasting activates automatically once sufficient real booking data is recorded for this branch.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Forecast Dimension Switcher */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
                {(
                  [
                    ["daily", "Daily (90d)"],
                    ["monthly", "Monthly (12m)"],
                    ["dow", "Day of Week"],
                    ["season", "Seasonal"],
                    ["locality", "Locality & Peers"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setForecastTab(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      forecastTab === key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {forecastTab === "daily" && (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecast.forecast.slice(0, 30)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="predicted_occupancy_pct"
                        name="Occupancy %"
                        stroke="#2563eb"
                        fill="#dbeafe"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {forecastTab === "monthly" && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="h-64 lg:col-span-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={forecast.monthly_forecast ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month_label" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="predicted_occupancy_pct" name="Occupancy %" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="max-h-64 overflow-y-auto border border-slate-200 lg:col-span-6">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Month</th>
                          <th className="px-3 py-2 font-semibold">Season</th>
                          <th className="px-3 py-2 font-semibold">Occ %</th>
                          <th className="px-3 py-2 font-semibold">Projected Rev</th>
                          <th className="px-3 py-2 font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(forecast.monthly_forecast ?? []).map((m) => (
                          <tr key={m.month_label}>
                            <td className="px-3 py-2 font-semibold text-slate-900">{m.month_label}</td>
                            <td className="px-3 py-2 text-slate-600">{m.season}</td>
                            <td className="px-3 py-2 font-semibold text-blue-700">{m.predicted_occupancy_pct}%</td>
                            <td className="px-3 py-2 text-emerald-700">{formatINR(m.projected_revenue_inr)}</td>
                            <td className="px-3 py-2">
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                {m.pricing_action.replace(/_/g, " ")}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {forecastTab === "dow" && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="h-60 lg:col-span-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={forecast.day_of_week_breakdown ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="day_name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="avg_occupancy_pct" name="Avg Occupancy %" fill="#0f172a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-6">
                    {(forecast.day_of_week_breakdown ?? []).map((d) => (
                      <div key={d.day_name} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">{d.day_name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              d.demand_tier === "PEAK"
                                ? "bg-emerald-100 text-emerald-800"
                                : d.demand_tier === "SOFT"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {d.demand_tier}
                          </span>
                        </div>
                        <p className="mt-1 text-lg font-bold text-slate-900">{d.avg_occupancy_pct}%</p>
                        <p className="text-[11px] text-slate-600">{formatINR(d.avg_daily_revenue_inr)}/day</p>
                        <p className="mt-1 text-[10px] font-semibold text-blue-700">
                          {d.suggested_adjustment_pct >= 0 ? `+${d.suggested_adjustment_pct}%` : `${d.suggested_adjustment_pct}%`} rate
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {forecastTab === "season" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(forecast.season_breakdown ?? []).map((s) => (
                    <div key={s.season_name} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {s.months_label}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">{s.season_name}</h3>
                        <p className="mt-2 text-2xl font-bold text-blue-900">{s.avg_occupancy_pct}%</p>
                        <p className="text-xs text-emerald-700">
                          Avg {formatINR(s.avg_daily_revenue_inr)} / day
                        </p>
                        <p className="mt-2 text-xs text-slate-600">{s.strategy}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApplyPricing(s.recommended_multiplier)}
                        className="mt-3 w-full border border-slate-900 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-900 hover:bg-slate-900 hover:text-white"
                      >
                        Apply {s.recommended_multiplier}x Rate
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {forecastTab === "locality" && (
                <div className="overflow-x-auto border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Property</th>
                        <th className="px-3 py-2 font-semibold">City &amp; Locality</th>
                        <th className="px-3 py-2 font-semibold">Avg Rate</th>
                        <th className="px-3 py-2 font-semibold">Historical Occ</th>
                        <th className="px-3 py-2 font-semibold">30d ML Forecast</th>
                        <th className="px-3 py-2 font-semibold">30d Projected Rev</th>
                        <th className="px-3 py-2 font-semibold">Signal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(forecast.locality_comparison ?? []).map((loc) => (
                        <tr key={loc.branch_id} className={loc.is_current ? "bg-blue-50/60" : "hover:bg-slate-50"}>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {loc.branch_name}
                            {loc.is_current && (
                              <span className="ml-2 rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                CURRENT
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {loc.city} • {loc.locality}
                          </td>
                          <td className="px-3 py-2 text-slate-900">{formatINR(loc.avg_nightly_rate_inr)}</td>
                          <td className="px-3 py-2 text-slate-700">{loc.historical_occupancy_pct}%</td>
                          <td className="px-3 py-2 font-bold text-blue-700">{loc.predicted_30d_occupancy_pct}%</td>
                          <td className="px-3 py-2 font-semibold text-emerald-700">
                            {formatINR(loc.projected_30d_revenue_inr)}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                loc.demand_signal === "SURGE"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : loc.demand_signal === "PROMO"
                                  ? "bg-amber-100 text-amber-800"
                                  : loc.demand_signal === "COLLECTING"
                                  ? "bg-slate-200 text-slate-600"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {loc.demand_signal}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Data-Driven Pricing & Yield Recommendations */}
              {(forecast.recommendations ?? []).length > 0 && (
                <div className="border-t border-slate-200 pt-4">
                  <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
                    Recommended Revenue Actions (Data-Driven)
                  </p>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {(forecast.recommendations ?? []).map((rec) => (
                      <div key={rec.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                              {rec.category}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                              {rec.impact_label}
                            </span>
                          </div>
                          <h4 className="mt-1 text-xs font-bold text-slate-900">{rec.title}</h4>
                          <p className="mt-1 text-[11px] text-slate-600">{rec.reason}</p>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2">
                          <span className="text-[11px] font-semibold text-slate-700">
                            Suggested Multiplier: {rec.suggested_multiplier}x
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleApplyPricing(rec.suggested_multiplier)}
                            className="bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                          >
                            Apply {rec.suggested_multiplier}x
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Sustainability Impact */}
      {sustainability && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Leaf className="h-5 w-5 text-emerald-600" /> Sustainability & Eco-Stay Impact
            </h2>
            <button
              type="button"
              onClick={() => setShowEcoTrace((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showEcoTrace ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showEcoTrace ? "Hide Eco Audit Trail" : "Trace Real Eco Bookings"}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <Droplets className="h-4 w-4" /> Water Saved
              </div>
              <p className="mt-1 text-2xl font-bold text-emerald-900">
                {sustainability.totals.water_saved_liters.toLocaleString("en-IN")} L
              </p>
              <p className="mt-1 text-[11px] text-emerald-700">
                {(sustainability.totals.eco_nights ?? 0).toLocaleString("en-IN")} eco nights ×{" "}
                {sustainability.methodology?.water_per_eco_night_l ?? 140} L/night
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
                <Zap className="h-4 w-4" /> Energy Saved
              </div>
              <p className="mt-1 text-2xl font-bold text-amber-900">
                {sustainability.totals.energy_saved_kwh.toLocaleString("en-IN")} kWh
              </p>
              <p className="mt-1 text-[11px] text-amber-700">
                {(sustainability.totals.eco_nights ?? 0).toLocaleString("en-IN")} eco nights ×{" "}
                {sustainability.methodology?.energy_per_eco_night_kwh ?? 8.5} kWh/night
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
                <Leaf className="h-4 w-4" /> Food Waste Reduced
              </div>
              <p className="mt-1 text-2xl font-bold text-blue-900">
                {sustainability.totals.food_waste_reduced_kg.toLocaleString("en-IN")} kg
              </p>
              <p className="mt-1 text-[11px] text-blue-700">
                {(sustainability.totals.eco_nights ?? 0).toLocaleString("en-IN")} eco nights ×{" "}
                {sustainability.methodology?.food_waste_per_eco_night_kg ?? 1.2} kg/night
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-600">Eco-Stay Adoption</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{sustainability.totals.eco_adoption_pct}%</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {(sustainability.totals.eco_bookings ?? 0).toLocaleString("en-IN")} of{" "}
                {(sustainability.totals.total_bookings ?? 0).toLocaleString("en-IN")} active bookings
              </p>
            </div>
          </div>

          {showEcoTrace && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Live MySQL Audit Trail — Latest Eco-Opted Bookings
                </span>
                <span className="text-[11px] text-slate-500">
                  Computed directly from non-cancelled bookings (`eco_stay_opted = 1`)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Booking</th>
                      <th className="px-4 py-2 font-semibold">Guest</th>
                      <th className="px-4 py-2 font-semibold">Branch</th>
                      <th className="px-4 py-2 font-semibold">Dates</th>
                      <th className="px-4 py-2 font-semibold">Eco Nights</th>
                      <th className="px-4 py-2 font-semibold">Water (L)</th>
                      <th className="px-4 py-2 font-semibold">Energy (kWh)</th>
                      <th className="px-4 py-2 font-semibold">Food Saved (kg)</th>
                      <th className="px-4 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(sustainability.recent_eco_bookings ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-4 text-center text-slate-500">
                          No eco-opted bookings recorded for this scope yet.
                        </td>
                      </tr>
                    ) : (
                      (sustainability.recent_eco_bookings ?? []).map((row) => (
                        <tr key={row.booking_id} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono font-semibold text-slate-900">{row.booking_code}</td>
                          <td className="px-4 py-2 text-slate-700">{row.guest_name}</td>
                          <td className="px-4 py-2 text-slate-600">
                            {row.branch_name} ({row.city})
                          </td>
                          <td className="px-4 py-2 text-slate-600">
                            {row.check_in_date} → {row.check_out_date}
                          </td>
                          <td className="px-4 py-2 font-semibold text-slate-900">{row.nights}</td>
                          <td className="px-4 py-2 text-emerald-700">{row.water_saved_liters.toLocaleString("en-IN")}</td>
                          <td className="px-4 py-2 text-amber-700">{row.energy_saved_kwh.toLocaleString("en-IN")}</td>
                          <td className="px-4 py-2 text-blue-700">{row.food_waste_reduced_kg.toLocaleString("en-IN")}</td>
                          <td className="px-4 py-2">
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="h-64 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sustainability.branches}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="city" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="water_saved_liters" name="Water Saved (L)" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* 4 Rubric SQL Insight Cards */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Database className="h-5 w-5 text-blue-600" /> DBMS Rubric SQL Insights
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {insights.map((card) => (
            <div key={card.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{card.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{card.description}</p>
                </div>
                <button
                  onClick={() => setSelectedSql(card)}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Code2 className="h-3.5 w-3.5" /> View SQL
                </button>
              </div>
              <div className="mt-4 max-h-52 overflow-auto rounded-xl border border-slate-100">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      {card.rows[0] &&
                        Object.keys(card.rows[0]).map((col) => (
                          <th key={col} className="px-3 py-2 font-semibold">
                            {col}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {card.rows.slice(0, 5).map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 text-slate-700">
                            {String(val ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* View SQL Modal */}
      {selectedSql && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <h3 className="text-base font-bold">{selectedSql.title} — Raw MySQL Query</h3>
              <button onClick={() => setSelectedSql(null)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-emerald-300">
              {selectedSql.sql}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
