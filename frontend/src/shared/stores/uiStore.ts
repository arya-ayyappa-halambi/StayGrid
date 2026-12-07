import { create } from "zustand";

export type AppTab = "discover" | "hotel-detail" | "dining-detail" | "guest-portal" | "erp" | "analytics";

interface UIState {
  activeTab: AppTab;
  discoveryMode: "stays" | "dining";
  selectedBranchId: number | null;
  selectedRestaurantId: number | null;
  setActiveTab: (tab: AppTab) => void;
  setDiscoveryMode: (mode: "stays" | "dining") => void;
  openHotelDetail: (branchId: number) => void;
  openDiningDetail: (restaurantId: number) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeTab: "discover",
  discoveryMode: "stays",
  selectedBranchId: null,
  selectedRestaurantId: null,
  setActiveTab: (activeTab) => set({ activeTab }),
  setDiscoveryMode: (discoveryMode) => set({ discoveryMode }),
  openHotelDetail: (branchId) => set({ selectedBranchId: branchId, activeTab: "hotel-detail" }),
  openDiningDetail: (restaurantId) => set({ selectedRestaurantId: restaurantId, activeTab: "dining-detail" }),
}));
