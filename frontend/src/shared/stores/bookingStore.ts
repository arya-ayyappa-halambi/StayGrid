import { create } from "zustand";
import { addDaysISO } from "../lib/dateUtils";

interface BookingState {
  checkIn: string;
  checkOut: string;
  guests: number;
  ecoStayOpted: boolean;
  lastGuestId: number | null;
  lastBookingCode: string | null;
  setDates: (checkIn: string, checkOut: string) => void;
  setGuests: (guests: number) => void;
  setEcoStayOpted: (opted: boolean) => void;
  setLastBooking: (guestId: number, bookingCode: string) => void;
}

export const useBookingStore = create<BookingState>((set) => ({
  checkIn: addDaysISO(new Date(), 3),
  checkOut: addDaysISO(new Date(), 5),
  guests: 2,
  ecoStayOpted: true,
  lastGuestId: null,
  lastBookingCode: null,
  setDates: (checkIn, checkOut) => set({ checkIn, checkOut }),
  setGuests: (guests) => set({ guests }),
  setEcoStayOpted: (ecoStayOpted) => set({ ecoStayOpted }),
  setLastBooking: (lastGuestId, lastBookingCode) => set({ lastGuestId, lastBookingCode }),
}));
