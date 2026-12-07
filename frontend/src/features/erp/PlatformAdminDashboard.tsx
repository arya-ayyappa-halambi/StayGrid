import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Building2, CheckCircle2, IndianRupee, Leaf, PlusCircle, Search, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { AnalyticsDashboardPage } from "../analytics/AnalyticsDashboardPage";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { useAuthStore } from "../../shared/stores/authStore";

interface ChainRow {
  chain_id: number;
  name: string;
  headquarters_city: string;
  sustainability_pledge: string;
  branch_count: number;
  chain_gmv_inr: number;
}

interface BranchRow {
  branch_id: number;
  chain_id: number;
  chain_name: string;
  name: string;
  city: string;
  state: string;
  star_rating: number;
  eco_certified: boolean;
  is_active: boolean;
  total_bookings: number;
  gmv_inr: number;
}

interface PlatformFinancials {
  total_gmv_inr: number;
  platform_commission_inr: number;
  total_refunds_inr: number;
  net_hotel_payouts_inr: number;
}

interface GuestRow {
  guest_id: number;
  full_name: string;
  email: string;
  phone: string;
  loyalty_tier: "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";
  total_bookings: number;
  lifetime_spend_inr: number;
}

interface ReviewRow {
  review_id: number;
  rating: number;
  comment: string;
  created_at: string;
  guest_name: string;
  branch_name: string;
  city: string;
}

export function PlatformAdminDashboard({
  selectedBranchId,
  onSelectBranch,
}: {
  selectedBranchId?: number;
  onSelectBranch?: (branchId: number | undefined) => void;
}) {
  const { token } = useAuthStore();
  const [tab, setTab] = useState<"analytics" | "partners" | "customers" | "revenue">("analytics");
  const [branchSearch, setBranchSearch] = useState("");
  const [branchStatusFilter, setBranchStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");
  const [chains, setChains] = useState<ChainRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [financials, setFinancials] = useState<PlatformFinancials | null>(null);
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [chainModalOpen, setChainModalOpen] = useState(false);
  const [chainName, setChainName] = useState("");
  const [chainCity, setChainCity] = useState("");
  const [chainPledge, setChainPledge] = useState("");

  const loadData = async () => {
    const [ovRes, gRes] = await Promise.all([
      apiRequest<{ chains: ChainRow[]; branches: BranchRow[]; financials: PlatformFinancials }>(
        "/api/platform/overview",
        {},
        token
      ),
      apiRequest<{ guests: GuestRow[]; reviews: ReviewRow[] }>("/api/platform/guests", {}, token),
    ]);
    setChains(ovRes.chains);
    setBranches(ovRes.branches);
    setFinancials(ovRes.financials);
    setGuests(gRes.guests);
    setReviews(gRes.reviews);
  };

  useEffect(() => {
    void loadData();
  }, [token]);

  const handleToggleBranchStatus = async (branchId: number, currentActive: boolean) => {
    await apiRequest(
      `/api/platform/branches/${branchId}/status`,
      { method: "PATCH", body: JSON.stringify({ is_active: !currentActive }) },
      token
    );
    setStatusMsg(`Branch #${branchId} ${!currentActive ? "activated on Customer Discovery" : "suspended from Customer Discovery"}.`);
    await loadData();
  };

  const handleToggleEco = async (branchId: number, currentEco: boolean) => {
    await apiRequest(
      `/api/platform/branches/${branchId}/eco`,
      { method: "PATCH", body: JSON.stringify({ eco_certified: !currentEco }) },
      token
    );
    setStatusMsg(`Updated Eco-Certified badge for Branch #${branchId}.`);
    await loadData();
  };

  const handleUpdateTier = async (guestId: number, tier: string) => {
    await apiRequest(
      `/api/platform/guests/${guestId}/tier`,
      { method: "PATCH", body: JSON.stringify({ loyalty_tier: tier }) },
      token
    );
    setStatusMsg(`Updated Guest #${guestId} loyalty tier to ${tier}.`);
    await loadData();
  };

  const handleDeleteReview = async (reviewId: number) => {
    await apiRequest(`/api/platform/reviews/${reviewId}`, { method: "DELETE" }, token);
    setStatusMsg(`Review #${reviewId} removed by Platform Moderation.`);
    await loadData();
  };

  const handleCreateChain = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest(
      "/api/platform/chains",
      {
        method: "POST",
        body: JSON.stringify({
          name: chainName,
          headquarters_city: chainCity,
          sustainability_pledge: chainPledge,
        }),
      },
      token
    );
    setChainModalOpen(false);
    setChainName("");
    setChainCity("");
    setChainPledge("");
    setStatusMsg("New Hotel Chain created on StayGrid Platform!");
    await loadData();
  };

  return (
    <div className="w-full space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#15803D]">
            <ShieldCheck className="h-3.5 w-3.5" /> StayGrid Platform HQ
          </span>
          <h1 className="text-2xl font-light text-[#121212]">Marketplace Governance &amp; Ecosystem</h1>
          <p className="text-xs text-[#52524E]">
            Manage partner hotel chains, customer accounts &amp; reviews, and platform-wide commissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setChainModalOpen(true)}
            className="flex items-center gap-1.5 border border-[#121212] bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#121212]"
          >
            <PlusCircle className="h-4 w-4" /> Create Hotel Chain
          </button>
          <Link
            to="/partner/register"
            className="bg-[#121212] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white"
          >
            + Onboard Property
          </Link>
          {onSelectBranch && (
            <select
              value={selectedBranchId ?? ""}
              onChange={(e) => onSelectBranch(e.target.value ? Number(e.target.value) : undefined)}
              className="border border-[#E5E5E0] bg-white px-3 py-2 text-xs font-semibold text-[#121212]"
            >
              <option value="">All Platform Branches (Analytics)</option>
              {branches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>
                  {b.name} — {b.city}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-[#15803D]">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}

      {financials && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="border border-[#E5E5E0] bg-white p-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Platform GMV</span>
            <p className="mt-1 text-xl font-light text-[#121212]">{formatINR(financials.total_gmv_inr)}</p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#15803D]">Platform Commission (8%)</span>
            <p className="mt-1 text-xl font-light text-[#15803D]">{formatINR(financials.platform_commission_inr)}</p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Partner Portfolio</span>
            <p className="mt-1 text-xl font-light text-[#121212]">
              {branches.filter((b) => b.is_active).length} / {branches.length} Active
            </p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-4">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">Registered Guests</span>
            <p className="mt-1 text-xl font-light text-[#121212]">{guests.length}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E5E0] pb-2">
        <button
          onClick={() => setTab("analytics")}
          className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
            tab === "analytics" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
          }`}
        >
          <BarChart3 className="h-4 w-4" /> Analytics &amp; Forecasts
        </button>
        <button
          onClick={() => setTab("partners")}
          className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
            tab === "partners" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
          }`}
        >
          <Building2 className="h-4 w-4" /> Partner Hotels &amp; Chains ({branches.length})
        </button>
        <button
          onClick={() => setTab("customers")}
          className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
            tab === "customers" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
          }`}
        >
          <Users className="h-4 w-4" /> Customers &amp; Reviews ({guests.length})
        </button>
        <button
          onClick={() => setTab("revenue")}
          className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
            tab === "revenue" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
          }`}
        >
          <IndianRupee className="h-4 w-4" /> Platform Revenue &amp; Commissions
        </button>
      </div>

      {tab === "analytics" && (
        <div className="-mx-4 sm:-mx-6 lg:-mx-8">
          <AnalyticsDashboardPage branchId={selectedBranchId} />
        </div>
      )}

      {tab === "partners" && (
        <div className="space-y-6">
          {/* Hotel Chains */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {chains.map((c) => (
              <div key={c.chain_id} className="border border-[#E5E5E0] bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#121212]">{c.name}</h3>
                  <span className="border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-0.5 text-[11px] font-semibold">
                    {c.branch_count} Branches • GMV {formatINR(c.chain_gmv_inr)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#52524E]">
                  HQ: {c.headquarters_city} • {c.sustainability_pledge}
                </p>
              </div>
            ))}
          </div>

          {/* All Branches Governance Table */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E5E5E0] bg-white p-3">
            <div className="flex flex-1 items-center gap-2 min-w-[220px]">
              <Search className="h-4 w-4 text-[#52524E]" />
              <input
                value={branchSearch}
                onChange={(e) => setBranchSearch(e.target.value)}
                placeholder="Search property, city, or chain..."
                className="w-full bg-transparent text-xs text-[#121212] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              {(["ALL", "ACTIVE", "SUSPENDED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBranchStatusFilter(st)}
                  className={`px-3 py-1 text-[11px] font-semibold ${
                    branchStatusFilter === st
                      ? "bg-[#121212] text-white"
                      : "border border-[#E5E5E0] bg-[#FBFBF9] text-[#52524E]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Property</th>
                  <th className="px-4 py-3 font-semibold">Chain</th>
                  <th className="px-4 py-3 font-semibold">Bookings &amp; GMV</th>
                  <th className="px-4 py-3 font-semibold">Eco-Cert</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {branches
                  .filter((b) => {
                    const q = branchSearch.trim().toLowerCase();
                    const matchesSearch =
                      !q ||
                      b.name.toLowerCase().includes(q) ||
                      b.city.toLowerCase().includes(q) ||
                      b.chain_name.toLowerCase().includes(q);
                    const matchesStatus =
                      branchStatusFilter === "ALL" ||
                      (branchStatusFilter === "ACTIVE" && b.is_active) ||
                      (branchStatusFilter === "SUSPENDED" && !b.is_active);
                    return matchesSearch && matchesStatus;
                  })
                  .map((b) => (
                  <tr key={b.branch_id}>
                    <td className="px-4 py-3 font-bold text-[#121212]">
                      {b.name}
                      <span className="block text-[11px] font-normal text-[#52524E]">{b.city}, {b.state}</span>
                    </td>
                    <td className="px-4 py-3 text-[#52524E]">{b.chain_name}</td>
                    <td className="px-4 py-3">
                      {b.total_bookings} stays • <strong>{formatINR(b.gmv_inr)}</strong>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => void handleToggleEco(b.branch_id, b.eco_certified)}
                        className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] font-bold ${
                          b.eco_certified
                            ? "border-emerald-200 bg-emerald-50 text-[#15803D]"
                            : "border-[#E5E5E0] bg-[#FBFBF9] text-[#52524E]"
                        }`}
                      >
                        <Leaf className="h-3 w-3" /> {b.eco_certified ? "Verified" : "Unverified"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold ${
                          b.is_active ? "bg-emerald-50 text-[#15803D]" : "bg-red-50 text-red-700"
                        }`}
                      >
                        {b.is_active ? "ACTIVE" : "SUSPENDED"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => void handleToggleBranchStatus(b.branch_id, b.is_active)}
                        className={`px-2.5 py-1 text-[10px] font-semibold ${
                          b.is_active
                            ? "border border-red-200 bg-red-50 text-red-700"
                            : "bg-[#121212] text-white"
                        }`}
                      >
                        {b.is_active ? "Suspend Listing" : "Activate Listing"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "customers" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="overflow-hidden border border-[#E5E5E0] bg-white lg:col-span-7">
            <div className="border-b border-[#E5E5E0] bg-[#FBFBF9] px-4 py-3 text-xs font-bold uppercase tracking-[0.08em]">
              Registered Guests Directory
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Guest</th>
                  <th className="px-4 py-2.5 font-semibold">Stays &amp; LTV</th>
                  <th className="px-4 py-2.5 font-semibold">Loyalty Tier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {guests.map((g) => (
                  <tr key={g.guest_id}>
                    <td className="px-4 py-2.5 font-semibold text-[#121212]">
                      {g.full_name}
                      <span className="block text-[10px] font-normal text-[#52524E]">{g.email}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {g.total_bookings} stays • <strong>{formatINR(g.lifetime_spend_inr)}</strong>
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        value={g.loyalty_tier}
                        onChange={(e) => void handleUpdateTier(g.guest_id, e.target.value)}
                        className="border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-1 text-[11px] font-semibold"
                      >
                        {["BRONZE", "SILVER", "GOLD", "PLATINUM"].map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 lg:col-span-5">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#121212]">
              Recent Verified Reviews (Moderation)
            </h2>
            {reviews.slice(0, 8).map((rev) => (
              <div key={rev.review_id} className="border border-[#E5E5E0] bg-white p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#121212]">{rev.guest_name}</span>
                    <span className="text-[#52524E]"> on {rev.branch_name} ({rev.rating}/5 ★)</span>
                  </div>
                  <button
                    onClick={() => void handleDeleteReview(rev.review_id)}
                    title="Remove Review"
                    className="text-red-600 hover:text-red-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-[#52524E]">{rev.comment}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "revenue" && financials && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="border border-[#E5E5E0] bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Platform GMV</p>
            <p className="mt-1 text-2xl font-bold text-[#121212]">{formatINR(financials.total_gmv_inr)}</p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Platform Commission (10%)</p>
            <p className="mt-1 text-2xl font-bold text-[#15803D]">{formatINR(financials.platform_commission_inr)}</p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Net Hotel Payouts (90%)</p>
            <p className="mt-1 text-2xl font-bold text-[#121212]">{formatINR(financials.net_hotel_payouts_inr)}</p>
          </div>
          <div className="border border-[#E5E5E0] bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Total Refunds</p>
            <p className="mt-1 text-2xl font-bold text-red-700">{formatINR(financials.total_refunds_inr)}</p>
          </div>
        </div>
      )}

      {chainModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
              <h3 className="text-sm font-bold uppercase tracking-[0.08em]">Create New Hotel Chain</h3>
              <button onClick={() => setChainModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={(e) => void handleCreateChain(e)} className="mt-4 space-y-3">
              <input required placeholder="Chain Name (e.g. StayGrid Heritage)" value={chainName} onChange={(e) => setChainName(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required placeholder="Headquarters City" value={chainCity} onChange={(e) => setChainCity(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required placeholder="Sustainability Pledge" value={chainPledge} onChange={(e) => setChainPledge(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <button type="submit" className="w-full bg-[#121212] py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white">
                Create Chain
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
