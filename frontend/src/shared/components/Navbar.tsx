import { Link, useLocation, useNavigate } from "react-router-dom";
import { Building2, LogOut, User } from "lucide-react";
import { useAuthStore } from "../stores/authStore";
import { useUIStore } from "../stores/uiStore";

export function Navbar() {
  const { user, logout } = useAuthStore();
  const { activeTab, discoveryMode, setActiveTab, setDiscoveryMode } = useUIStore();
  const navigate = useNavigate();
  const location = useLocation();

  const isCustomerPortal = location.pathname === "/";

  const handleModeClick = (mode: "stays" | "dining") => {
    setDiscoveryMode(mode);
    setActiveTab("discover");
    if (!isCustomerPortal) navigate("/");
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#e5e5e5] bg-[#FBFBF9]/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 py-3 sm:px-8">
          <Link
            to="/"
            onClick={() => setActiveTab("discover")}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center bg-[#121212] text-white">
              <Building2 className="h-4 w-4" />
            </div>
            <span className="text-base font-bold uppercase tracking-[0.12em] text-[#121212]">
              StayGrid
            </span>
          </Link>

          <nav className="flex items-center gap-5">
            <button
              onClick={() => handleModeClick("stays")}
              className={`text-xs font-semibold uppercase tracking-[0.08em] transition ${
                isCustomerPortal && activeTab === "discover" && discoveryMode === "stays"
                  ? "border-b border-[#121212] pb-0.5 text-[#121212]"
                  : "text-[#6b6b6b] hover:text-[#121212]"
              }`}
            >
              Stays
            </button>
            <button
              onClick={() => handleModeClick("dining")}
              className={`text-xs font-semibold uppercase tracking-[0.08em] transition ${
                isCustomerPortal && activeTab === "discover" && discoveryMode === "dining"
                  ? "border-b border-[#121212] pb-0.5 text-[#121212]"
                  : "text-[#6b6b6b] hover:text-[#121212]"
              }`}
            >
              Dining
            </button>
            <button
              onClick={() => {
                setActiveTab("guest-portal");
                if (!isCustomerPortal) navigate("/");
              }}
              className={`text-xs font-semibold uppercase tracking-[0.08em] transition ${
                isCustomerPortal && activeTab === "guest-portal"
                  ? "border-b border-[#121212] pb-0.5 text-[#121212]"
                  : "text-[#6b6b6b] hover:text-[#121212]"
              }`}
            >
              My Trips & Dining
            </button>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/erp/login"
              className="hidden text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b] underline-offset-4 hover:text-[#121212] hover:underline sm:inline-block"
            >
              List Your Hotel / Staff ERP
            </Link>

            {user ? (
              <div className="flex items-center gap-2 border border-[#e5e5e5] bg-white px-3 py-1.5">
                <User className="h-3.5 w-3.5 text-[#121212]" />
                <span className="text-xs font-semibold text-[#121212]">{user.name}</span>
                {user.role === "GUEST" && user.loyalty_tier && (
                  <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#B45309]">
                    {user.loyalty_tier}
                  </span>
                )}
                {user.role !== "GUEST" && (
                  <span className="bg-[#121212] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                    {user.role.replace("_", " ")}
                  </span>
                )}
                <button
                  onClick={() => {
                    const isStaff = user.role !== "GUEST";
                    logout();
                    navigate(isStaff ? "/erp/login?reason=signed_out" : "/login?reason=signed_out");
                  }}
                  title="Sign Out"
                  className="ml-1 text-[#6b6b6b] hover:text-[#121212]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="bg-[#121212] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f]"
              >
                Sign In / Sign Up
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
