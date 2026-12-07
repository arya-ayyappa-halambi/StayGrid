export type UserRole = "GUEST" | "STAFF" | "DEPT_HEAD" | "FRONT_DESK" | "BRANCH_MANAGER" | "CHAIN_ADMIN" | "PLATFORM_ADMIN";

export interface AuthUser {
  role: UserRole;
  name: string;
  email: string;
  loyalty_tier?: "BRONZE" | "SILVER" | "GOLD" | "PLATINUM" | null;
  chain_id?: number | null;
  branch_id: number | null;
  guest_id: number | null;
  staff_id: number | null;
}

export interface HotelBranch {
  branch_id: number;
  name: string;
  city: string;
  state: string;
  address: string;
  latitude: number;
  longitude: number;
  star_rating: number;
  eco_certified: boolean;
  contact_phone: string;
  image_url: string;
  chain_name: string;
  distance_km: number;
  starting_price_inr: number;
  avg_rating: number;
  review_count: number;
  total_rooms: number;
  sustainability_pledge?: string;
}

export interface RoomType {
  room_type_id: number;
  type_name: string;
  base_price_inr: number;
  max_occupancy: number;
  amenities_json: string | string[];
  size_sqft: number;
  total_rooms: number;
  available_rooms: number;
}

export interface ReviewItem {
  review_id: number;
  rating: number;
  comment: string;
  created_at: string;
  guest_name: string;
}

export interface RestaurantItem {
  restaurant_id: number;
  branch_id: number;
  name: string;
  cuisine_type: string;
  avg_cost_for_two_inr: number;
  opening_time: string;
  closing_time: string;
  total_tables: number;
  total_capacity: number;
  rating: number;
  image_url: string;
  branch_name: string;
  city: string;
  latitude: number;
  longitude: number;
}

export interface RestaurantTable {
  table_id: number;
  table_number: string;
  seating_capacity: number;
  location_zone: "INDOOR" | "OUTDOOR" | "ROOFTOP" | "PRIVATE";
  is_available: boolean;
}

export interface BookingRecord {
  booking_id: number;
  booking_code?: string;
  branch_id: number;
  branch_name: string;
  branch_address?: string;
  city: string;
  room_number: string;
  type_name: string;
  check_in_date: string;
  check_out_date: string;
  num_guests: number;
  booking_channel?: string;
  eco_stay_opted: boolean;
  total_amount_inr: number;
  status: "CONFIRMED" | "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED";
  created_at: string;
  guest_name?: string;
  guest_email?: string;
  guest_phone?: string;
  invoice_id: number;
  subtotal_inr: number;
  tax_inr: number;
  eco_discount_inr: number;
  loyalty_discount_inr?: number;
  grand_total_inr: number;
  advance_paid_inr?: number;
  balance_due_inr?: number;
  cancellation_fee_inr?: number;
  refund_amount_inr?: number;
  payment_status: "PENDING" | "PARTIALLY_PAID" | "PAID" | "REFUNDED";
  has_review: boolean;
}

export interface TableReservationRecord {
  reservation_id: number;
  reservation_code?: string;
  reservation_date: string;
  time_slot: string;
  party_size: number;
  status: "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED";
  special_requests: string | null;
  restaurant_name: string;
  restaurant_address?: string;
  cuisine_type: string;
  city: string;
  table_number: string;
  location_zone: string;
}

export interface TimelineRoom {
  room_id: number;
  room_number: string;
  floor_num: number;
  room_status: "AVAILABLE" | "OCCUPIED" | "DIRTY" | "MAINTENANCE";
  type_name: string;
  base_price_inr: number;
}

export interface TimelineBooking {
  booking_id: number;
  booking_code?: string;
  room_id: number;
  check_in_date: string;
  check_out_date: string;
  status: "CONFIRMED" | "CHECKED_IN";
  eco_stay_opted: boolean;
  booking_channel?: string;
  guest_name: string;
  guest_phone?: string;
  loyalty_tier?: string;
  grand_total_inr?: number;
  balance_due_inr?: number;
  payment_status?: string;
}

export interface DepartmentItem {
  dept_id: number;
  name: string;
  dept_type: string;
  budget_inr: number;
  staff_count: number;
}

export interface StaffMember {
  staff_id: number;
  full_name: string;
  email: string;
  role: UserRole;
  employment_status?: "ACTIVE" | "ON_LEAVE" | "TERMINATED";
  dept_id: number;
  dept_name: string;
  shift_start: string;
  shift_end: string;
  salary_inr: number;
}

export interface ServiceTask {
  task_id: number;
  branch_id: number;
  room_id: number | null;
  room_number: string | null;
  dept_id: number;
  dept_name: string;
  assigned_staff_id: number | null;
  assigned_staff_name: string | null;
  task_type: "HOUSEKEEPING" | "MAINTENANCE" | "ROOM_SERVICE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  notes: string | null;
  created_at: string;
}

export interface RubricInsight {
  id: string;
  title: string;
  description: string;
  sql: string;
  rows: Array<Record<string, string | number | boolean | null>>;
}

export interface SustainabilityBranch {
  branch_id: number;
  branch_name: string;
  city: string;
  eco_certified: boolean;
  total_bookings: number;
  eco_bookings: number;
  water_saved_liters: number;
  energy_saved_kwh: number;
  food_waste_reduced_kg: number;
}

export interface ForecastPoint {
  date: string;
  predicted_occupancy_pct: number;
  predicted_revenue_inr: number;
  pricing_action: "SURGE_15_PCT" | "DISCOUNT_10_PCT" | "OPTIMAL_BASE";
}

export interface ForecastResponse {
  branch_id: number;
  model_r2: number;
  forecast: ForecastPoint[];
  summary: {
    avg_predicted_occupancy: number;
    projected_90d_revenue_inr: number;
  };
}
