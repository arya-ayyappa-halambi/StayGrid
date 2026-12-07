import { create } from "zustand";

interface LocationState {
  city: string;
  lat: number | null;
  lng: number | null;
  radiusKm: number;
  ecoOnly: boolean;
  setCity: (city: string) => void;
  setGeo: (lat: number | null, lng: number | null) => void;
  setEcoOnly: (ecoOnly: boolean) => void;
}

export const useLocationStore = create<LocationState>((set) => ({
  city: "",
  lat: null,
  lng: null,
  radiusKm: 50,
  ecoOnly: false,
  setCity: (city) => set({ city, lat: null, lng: null }),
  setGeo: (lat, lng) => set({ lat, lng, city: "" }),
  setEcoOnly: (ecoOnly) => set({ ecoOnly }),
}));
