import { create } from "zustand";
import { AuthUser } from "../contracts";
import { apiRequest } from "../lib/apiClient";

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  guestLogin: (email: string, password: string) => Promise<void>;
  guestSignup: (fullName: string, email: string, phone: string, password: string) => Promise<void>;
  staffLogin: (email: string, password: string) => Promise<void>;
  setSession: (token: string, user: AuthUser) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  loading: false,
  error: null,
  guestLogin: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/guest/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      set({ token: res.token, user: res.user, loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : "Login failed" });
      throw err;
    }
  },
  guestSignup: async (fullName, email, phone, password) => {
    set({ loading: true, error: null });
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/guest/signup", {
        method: "POST",
        body: JSON.stringify({ full_name: fullName, email, phone, password }),
      });
      set({ token: res.token, user: res.user, loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : "Signup failed" });
      throw err;
    }
  },
  staffLogin: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>("/api/auth/staff/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      set({ token: res.token, user: res.user, loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : "Staff login failed" });
      throw err;
    }
  },
  setSession: (token, user) => set({ token, user, error: null }),
  logout: () => set({ token: null, user: null, error: null }),
}));
