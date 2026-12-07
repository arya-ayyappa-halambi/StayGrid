import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuthStore } from "../../shared/stores/authStore";

const SLIDES = [
  {
    title: "Real-Time ACID Room Scheduling",
    subtitle: "Live MySQL availability with zero double-booking across every branch.",
    image: "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1400&q=85",
  },
  {
    title: "Hyperlocal GPS & Smart Discovery",
    subtitle: "Haversine proximity search ranking curated stays and fine dining near you.",
    image: "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1400&q=85",
  },
  {
    title: "Eco-Certified Hospitality",
    subtitle: "Opt into sustainable stays with transparent water, energy, and linen-reuse tracking.",
    image: "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1400&q=85",
  },
  {
    title: "Seamless Stay & Fine Dining",
    subtitle: "Reserve rooms and in-house restaurant tables together with instant digital invoices.",
    image: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85",
  },
];

export function GuestAuthPage() {
  const { guestLogin, guestSignup, loading, error } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "signup">(
    location.pathname === "/signup" ? "signup" : "login"
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const reason = new URLSearchParams(location.search).get("reason");
  const bannerMessage =
    reason === "signed_out"
      ? "You have been signed out. Please sign in to continue."
      : reason === "session_expired"
      ? "Your session has expired. Please sign in again."
      : null;

  const passwordChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    special: /[!@#$%^&*(),.?":{}|<>_\-+=[\]\\/'`~;]/.test(password),
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === "login") {
        await guestLogin(email, password);
      } else {
        await guestSignup(fullName, email, phone, password);
      }
      navigate("/");
    } catch {
      // error handled in store
    }
  };

  const handleDemoFill = () => {
    setMode("login");
    setEmail("guest1@example.in");
    setPassword("demo1234");
  };

  const activeSlide = SLIDES[slideIdx];

  return (
    <div className="grid min-h-[calc(100vh-61px)] grid-cols-1 lg:grid-cols-12">
      {/* Left 55% (7 cols on 12-col grid) Auto-Sliding Feature Showcase */}
      <div className="relative hidden overflow-hidden bg-[#121212] lg:col-span-7 lg:block">
        <img
          src={activeSlide.image}
          alt={activeSlide.title}
          className="h-full w-full object-cover transition-opacity duration-700"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

        <div className="absolute bottom-12 left-12 right-12 text-white">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-300">
            StayGrid Hospitality
          </span>
          <h1 className="mt-2 text-3xl font-light tracking-tight sm:text-4xl">
            {activeSlide.title}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-neutral-200">{activeSlide.subtitle}</p>

          <div className="mt-6 flex items-center justify-between">
            <div className="flex gap-2">
              {SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 transition-all ${
                    idx === slideIdx ? "w-8 bg-white" : "w-3 bg-white/40"
                  }`}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlideIdx((slideIdx - 1 + SLIDES.length) % SLIDES.length)}
                className="border border-white/30 bg-black/30 p-2 text-white hover:bg-black/60"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((slideIdx + 1) % SLIDES.length)}
                className="border border-white/30 bg-black/30 p-2 text-white hover:bg-black/60"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right 45% (5 cols) Editorial Form */}
      <div className="flex items-center justify-center bg-[#FBFBF9] p-6 sm:p-12 lg:col-span-5">
        <div className="w-full max-w-md border border-[#E5E5E0] bg-white p-8">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#52524E]">
            Guest Portal
          </span>
          <h2 className="mt-1 text-2xl font-light text-[#121212]">
            {mode === "login" ? "Welcome Back" : "Create Your Account"}
          </h2>

          {bannerMessage && (
            <div className="mt-4 border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2 text-xs font-medium text-[#121212]">
              {bannerMessage}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            {mode === "signup" && (
              <>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                    Full Name
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ananya Verma"
                    className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                    Phone Number
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91-9876543210"
                    className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                Email Address
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.in"
                className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                Password
              </label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-2.5 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
              />
              {mode === "signup" && password.length > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-1 text-[10px]">
                  <span className={passwordChecks.length ? "text-[#15803D]" : "text-[#52524E]"}>• 8+ characters</span>
                  <span className={passwordChecks.upper ? "text-[#15803D]" : "text-[#52524E]"}>• 1 uppercase</span>
                  <span className={passwordChecks.lower ? "text-[#15803D]" : "text-[#52524E]"}>• 1 lowercase</span>
                  <span className={passwordChecks.digit ? "text-[#15803D]" : "text-[#52524E]"}>• 1 digit</span>
                  <span className={passwordChecks.special ? "text-[#15803D]" : "text-[#52524E]"}>• 1 special char</span>
                </div>
              )}
            </div>

            {error && <p className="text-xs font-medium text-[#d0021b]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#121212] py-3 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f] disabled:opacity-50"
            >
              {loading ? "Authenticating..." : mode === "login" ? "Sign In" : "Create Guest Account"}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-[#E5E5E0] pt-4 text-xs">
            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "signup" : "login")}
              className="font-semibold text-[#121212] underline"
            >
              {mode === "login" ? "New here? Create Account" : "Already have an account? Sign In"}
            </button>
            <button
              type="button"
              onClick={handleDemoFill}
              className="border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1 text-[11px] font-semibold text-[#52524E] hover:border-[#121212] hover:text-[#121212]"
            >
              Quick Fill Demo Guest
            </button>
          </div>

          <div className="mt-4 text-center">
            <Link to="/" className="text-xs text-[#52524E] underline-offset-4 hover:text-[#121212] hover:underline">
              Continue as Guest (Browse &amp; Book Without Login) →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
