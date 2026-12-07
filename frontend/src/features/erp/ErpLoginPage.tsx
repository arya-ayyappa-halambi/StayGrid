import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { useAuthStore } from "../../shared/stores/authStore";

const DEMO_STAFF = [
  { label: "Platform Super Admin (HQ)", email: "platform@staygrid.in" },
  { label: "Chain Admin (Chain #1)", email: "admin@staygrid.in" },
  { label: "Branch Manager", email: "manager@staygrid.in" },
  { label: "Front Desk (Reception)", email: "frontdesk@staygrid.in" },
  { label: "Department Head (HR)", email: "depthead@staygrid.in" },
  { label: "Staff (Housekeeping)", email: "staff@staygrid.in" },
];

export function ErpLoginPage() {
  const { staffLogin, loading, error } = useAuthStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showDemo, setShowDemo] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await staffLogin(email, password);
      navigate("/erp");
    } catch {
      // handled in store
    }
  };

  return (
    <div className="grid min-h-[calc(100vh-61px)] grid-cols-1 lg:grid-cols-2">
      {/* Left Editorial Panel */}
      <div className="hidden flex-col justify-between bg-[#121212] p-12 text-white lg:flex">
        <div>
          <span className="inline-flex items-center gap-2 border border-white/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.1em]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            StayGrid Partner & Staff Portal
          </span>
          <h1 className="mt-8 text-4xl font-light leading-tight tracking-tight">
            Multi-Branch Hotel Operations, Unified in Real Time.
          </h1>
          <p className="mt-4 max-w-md text-sm text-neutral-400">
            Access Front Desk Gantt timelines, Housekeeping & F&B task queues, Branch pricing, and Scikit-Learn 90-day occupancy forecasts.
          </p>
        </div>
        <div className="border-t border-white/15 pt-6 text-xs text-neutral-400">
          New property joining StayGrid?{" "}
          <Link to="/partner/register" className="font-semibold text-white underline">
            Register your hotel branch →
          </Link>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex items-center justify-center bg-[#FBFBF9] p-6 sm:p-12">
        <div className="w-full max-w-md border border-[#e5e5e5] bg-white p-8">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#121212]" />
            <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
              Employee ERP Sign In
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#6b6b6b]">
            Authenticate against your branch staff credentials.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b]">
                Staff Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="management.1@staygrid.in"
                className="mt-1 w-full border border-[#e5e5e5] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b]">
                Password
              </label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full border border-[#e5e5e5] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#d0021b]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#121212] py-3 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f] disabled:opacity-50"
            >
              {loading ? "Signing In..." : "Sign In to ERP"}
            </button>
          </form>

          {/* Collapsible Demo Staff Credentials */}
          <div className="mt-6 border-t border-[#e5e5e5] pt-4">
            <button
              type="button"
              onClick={() => setShowDemo(!showDemo)}
              className="flex w-full items-center justify-between text-xs font-semibold text-[#6b6b6b] hover:text-[#121212]"
            >
              <span>Demo Staff Credentials (Viva Helper)</span>
              {showDemo ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showDemo && (
              <div className="mt-3 grid grid-cols-1 gap-2">
                {DEMO_STAFF.map((item) => (
                  <button
                    key={item.email}
                    type="button"
                    onClick={() => {
                      setEmail(item.email);
                      setPassword("demo1234");
                    }}
                    className="flex items-center justify-between border border-[#e5e5e5] bg-[#FBFBF9] px-3 py-2 text-left text-xs hover:border-[#121212]"
                  >
                    <span className="font-semibold text-[#121212]">{item.label}</span>
                    <span className="text-[11px] text-[#6b6b6b]">{item.email}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-[#e5e5e5] pt-4 text-center text-xs text-[#6b6b6b]">
            Want to list a new hotel?{" "}
            <Link to="/partner/register" className="font-semibold text-[#121212] underline">
              Partner Onboarding
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
