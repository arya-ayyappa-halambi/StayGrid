import { useState } from "react";
import { X } from "lucide-react";
import { useAuthStore } from "../stores/authStore";

interface GuestAuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function GuestAuthModal({ open, onClose }: GuestAuthModalProps) {
  const { guestLogin, guestSignup, loading, error } = useAuthStore();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === "login") {
        await guestLogin(email, password);
      } else {
        await guestSignup(fullName, email, phone, password);
      }
      onClose();
    } catch {
      // error is handled in store
    }
  };

  const handleDemoFill = () => {
    setMode("login");
    setEmail("guest1@example.in");
    setPassword("demo1234");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md border border-[#e5e5e5] bg-[#FBFBF9] p-6">
        <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-3">
          <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">
            {mode === "login" ? "Guest Sign In" : "Create Guest Account"}
          </h2>
          <button onClick={onClose} className="text-[#6b6b6b] hover:text-[#121212]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {mode === "signup" && (
            <>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b]">
                  Full Name
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b]">
                  Phone
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91-9876543210"
                  className="mt-1 w-full border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6b6b6b]">
              Email
            </label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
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
              className="mt-1 w-full border border-[#e5e5e5] bg-white px-3 py-2 text-sm text-[#121212] focus:border-[#121212] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-[#d0021b]">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#121212] py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f] disabled:opacity-50"
          >
            {loading ? "Authenticating..." : mode === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between border-t border-[#e5e5e5] pt-3 text-xs">
          <button
            type="button"
            onClick={() => setMode(mode === "login" ? "signup" : "login")}
            className="font-semibold text-[#121212] underline"
          >
            {mode === "login" ? "New to StayGrid? Sign Up" : "Already have an account? Sign In"}
          </button>
          <button
            type="button"
            onClick={handleDemoFill}
            className="border border-[#e5e5e5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6b6b6b] hover:border-[#121212] hover:text-[#121212]"
          >
            Quick Fill Demo Guest
          </button>
        </div>
      </div>
    </div>
  );
}
