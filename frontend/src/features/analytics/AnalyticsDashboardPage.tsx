import { useEffect, useState } from "react";
import { Code2, Database, Droplets, Leaf, TrendingUp, X, Zap } from "lucide-react";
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

interface SustainabilityResponse {
  totals: {
    water_saved_liters: number;
    energy_saved_kwh: number;
    food_waste_reduced_kg: number;
    eco_adoption_pct: number;
  };
  branches: SustainabilityBranch[];
}

export function AnalyticsDashboardPage({ branchId }: { branchId?: number }) {
  const { token } = useAuthStore();
  const [insights, setInsights] = useState<RubricInsight[]>([]);
  const [sustainability, setSustainability] = useState<SustainabilityResponse | null>(null);
  const [forecast, setForecast] = useState<(ForecastResponse & { status?: string; recorded_bookings?: number; required_minimum?: number }) | null>(null);
  const [selectedSql, setSelectedSql] = useState<RubricInsight | null>(null);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const handleApplyPricing = async () => {
    if (!forecast) return;
    const mult = (forecast.summary as { recommended_multiplier?: number }).recommended_multiplier ?? 1.05;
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
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-5 sm:px-8">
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
        </section>
      )}

      {/* Sustainability Impact */}
      {sustainability && (
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Leaf className="h-5 w-5 text-emerald-600" /> Sustainability & Eco-Stay Impact
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <Droplets className="h-4 w-4" /> Water Saved
              </div>
              <p className="mt-1 text-2xl font-bold text-emerald-900">
                {sustainability.totals.water_saved_liters.toLocaleString("en-IN")} L
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
                <Zap className="h-4 w-4" /> Energy Saved
              </div>
              <p className="mt-1 text-2xl font-bold text-amber-900">
                {sustainability.totals.energy_saved_kwh.toLocaleString("en-IN")} kWh
              </p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
                <Leaf className="h-4 w-4" /> Food Waste Reduced
              </div>
              <p className="mt-1 text-2xl font-bold text-blue-900">
                {sustainability.totals.food_waste_reduced_kg.toLocaleString("en-IN")} kg
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-600">Eco-Stay Adoption</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{sustainability.totals.eco_adoption_pct}%</p>
            </div>
          </div>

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
