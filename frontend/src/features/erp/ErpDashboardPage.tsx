import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Banknote,
  BarChart3,
  Building,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  LogIn,
  LogOut,
  PlusCircle,
  UserMinus,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { AnalyticsDashboardPage } from "../analytics/AnalyticsDashboardPage";
import { DepartmentItem, ServiceTask, StaffMember, TimelineBooking, TimelineRoom } from "../../shared/contracts";
import { apiRequest } from "../../shared/lib/apiClient";
import { formatINR } from "../../shared/lib/currency";
import { addDaysISO } from "../../shared/lib/dateUtils";
import { useAuthStore } from "../../shared/stores/authStore";

interface BranchOption {
  branch_id: number;
  name: string;
  city: string;
  property_type?: "STAY_ONLY" | "DINING_ONLY" | "STAY_AND_DINING";
}

interface HostDeskReservation {
  reservation_id: number;
  reservation_code: string;
  reservation_date: string;
  time_slot: string;
  party_size: number;
  status: "CONFIRMED" | "SEATED" | "COMPLETED" | "CANCELLED";
  special_requests: string | null;
  table_number: string;
  location_zone: string;
  guest_name: string;
  guest_phone: string;
  loyalty_tier: string;
}

interface AvailableRoom {
  room_id: number;
  room_number: string;
  room_type_id: number;
  type_name: string;
  base_price_inr: number;
}

interface LedgerSummary {
  cash_collected_inr: number;
  digital_revenue_inr: number;
  refunds_inr: number;
  pending_settlements_inr: number;
}

interface LedgerTx {
  payment_id: number;
  invoice_id: number;
  booking_id: number;
  amount_inr: number;
  payment_method: string;
  transaction_type: string;
  paid_at: string;
  branch_name: string;
  booking_channel: string;
  guest_name: string;
  invoice_status?: string;
  balance_due_inr?: number;
}

interface PayrollRecord {
  payroll_id: number;
  staff_id: number;
  full_name: string;
  email: string;
  role: string;
  dept_name: string;
  pay_month: string;
  base_salary_inr: number;
  bonus_inr: number;
  deductions_inr: number;
  net_pay_inr: number;
  status: "PENDING" | "PAID";
  paid_at: string | null;
}

export function ErpDashboardPage({
  selectedBranchId,
  onBranchChange,
}: {
  selectedBranchId?: number;
  onBranchChange?: (id: number) => void;
} = {}) {
  const { token, user } = useAuthStore();
  const role = user?.role ?? "STAFF";
  const isPlatformAdmin = role === "PLATFORM_ADMIN";
  const isChainAdmin = role === "CHAIN_ADMIN";
  const isBranchManager = role === "BRANCH_MANAGER";
  const isFrontDesk = role === "FRONT_DESK";
  const isDeptHead = role === "DEPT_HEAD";
  const isManagerOrAdmin = isPlatformAdmin || isChainAdmin || isBranchManager;
  const isHR = isManagerOrAdmin || isDeptHead;

  const canSwitchBranch = isPlatformAdmin || isChainAdmin;
  const canViewTimeline = isFrontDesk || isBranchManager;
  const canTakeWalkIn = isFrontDesk || isBranchManager;
  const canViewDepts = isHR;
  const canViewTasks = isManagerOrAdmin || isDeptHead || role === "STAFF";
  const canViewLedger = isFrontDesk || isManagerOrAdmin;
  const canViewAnalytics = isManagerOrAdmin;
  const canViewPayroll = isHR;
  const canManagePricing = isManagerOrAdmin;

  const defaultTab = canViewAnalytics
    ? "analytics"
    : canViewTimeline
    ? "timeline"
    : canViewDepts
    ? "departments"
    : "tasks";

  const [internalBranchId, setInternalBranchId] = useState<number>(user?.branch_id ?? 1);
  const branchId = selectedBranchId ?? internalBranchId;
  const setBranchId = (id: number) => {
    setInternalBranchId(id);
    onBranchChange?.(id);
  };
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [subTab, setSubTab] = useState<
    "analytics" | "timeline" | "departments" | "staff" | "tasks" | "ledger" | "payroll" | "pricing" | "hostdesk"
  >(defaultTab);
  const [hostDeskRest, setHostDeskRest] = useState<{ restaurant_id: number; name: string; cuisine_type: string } | null>(null);
  const [hostDeskList, setHostDeskList] = useState<HostDeskReservation[]>([]);
  const [branchRoomTypes, setBranchRoomTypes] = useState<Array<{ room_type_id: number; type_name: string; base_price_inr: number; total_rooms: number }>>([]);
  const [priceDrafts, setPriceDrafts] = useState<Record<number, number>>({});
  const [addRoomCounts, setAddRoomCounts] = useState<Record<number, number>>({});
  const [newRtName, setNewRtName] = useState("");
  const [newRtPrice, setNewRtPrice] = useState(6500);
  const [newRtMaxGuests, setNewRtMaxGuests] = useState(2);
  const [newRtSize, setNewRtSize] = useState(380);
  const [newRtCount, setNewRtCount] = useState(2);

  const [rooms, setRooms] = useState<TimelineRoom[]>([]);
  const [bookings, setBookings] = useState<TimelineBooking[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [showTerminated, setShowTerminated] = useState(false);
  const [tasks, setTasks] = useState<ServiceTask[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<LedgerSummary | null>(null);
  const [ledgerTxs, setLedgerTxs] = useState<LedgerTx[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [totalPayrollInr, setTotalPayrollInr] = useState(0);
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Walk-In Modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [availableRooms, setAvailableRooms] = useState<AvailableRoom[]>([]);
  const [wiGuestName, setWiGuestName] = useState("");
  const [wiGuestEmail, setWiGuestEmail] = useState("");
  const [wiGuestPhone, setWiGuestPhone] = useState("+91-9876543210");
  const [wiRoomTypeId, setWiRoomTypeId] = useState<number>(1);
  const [wiCheckIn, setWiCheckIn] = useState(addDaysISO(new Date(), 0));
  const [wiCheckOut, setWiCheckOut] = useState(addDaysISO(new Date(), 2));
  const [wiMethod, setWiMethod] = useState<"CASH" | "UPI" | "CARD">("CASH");

  // Hire Employee Modal
  const [hireOpen, setHireOpen] = useState(false);
  const [hireName, setHireName] = useState("");
  const [hireEmail, setHireEmail] = useState("");
  const [hirePassword, setHirePassword] = useState("");
  const [hireRole, setHireRole] = useState<"STAFF" | "DEPT_HEAD" | "FRONT_DESK" | "BRANCH_MANAGER">("FRONT_DESK");
  const [hireDeptId, setHireDeptId] = useState<number>(1);
  const [hireSalary, setHireSalary] = useState<number>(35000);

  const loadErpData = async () => {
    setErrorMsg(null);
    try {
      const brRes = await apiRequest<{ branches: BranchOption[] }>("/api/operations/branches", {}, token);
      setBranches(brRes.branches);
      const activeBranchId =
        canSwitchBranch && brRes.branches.length > 0 && !brRes.branches.some((b) => b.branch_id === branchId)
          ? brRes.branches[0].branch_id
          : branchId;

      if (activeBranchId !== branchId) {
        setBranchId(activeBranchId);
        return;
      }

      if (canViewTimeline) {
        const tlRes = await apiRequest<{ rooms: TimelineRoom[]; bookings: TimelineBooking[] }>(
          `/api/operations/timeline?branch_id=${activeBranchId}`,
          {},
          token
        );
        setRooms(tlRes.rooms);
        setBookings(tlRes.bookings);
      }

      if (canViewDepts) {
        const deptRes = await apiRequest<{ departments: DepartmentItem[]; staff: StaffMember[] }>(
          `/api/operations/departments?branch_id=${activeBranchId}&include_terminated=${showTerminated}`,
          {},
          token
        );
        setDepartments(deptRes.departments);
        if (deptRes.departments.length > 0) setHireDeptId(deptRes.departments[0].dept_id);
        setStaff(deptRes.staff);
      }

      if (canViewTasks) {
        const taskRes = await apiRequest<{ tasks: ServiceTask[] }>(
          `/api/operations/tasks?branch_id=${activeBranchId}`,
          {},
          token
        );
        setTasks(taskRes.tasks);
      }

      if (canViewLedger) {
        const ledRes = await apiRequest<{ summary: LedgerSummary; transactions: LedgerTx[] }>(
          `/api/operations/ledger?branch_id=${activeBranchId}`,
          {},
          token
        );
        setLedgerSummary(ledRes.summary);
        setLedgerTxs(ledRes.transactions);
      }

      if (canViewPayroll) {
        const prRes = await apiRequest<{ records: PayrollRecord[]; total_payroll_inr: number }>(
          `/api/operations/payroll?branch_id=${activeBranchId}&pay_month=${payMonth}`,
          {},
          token
        );
        setPayrollRecords(prRes.records);
        setTotalPayrollInr(prRes.total_payroll_inr);
      }

      if (canManagePricing) {
        const rtRes = await apiRequest<{ room_types: Array<{ room_type_id: number; type_name: string; base_price_inr: number; total_rooms: number }> }>(
          `/api/operations/room-types?branch_id=${activeBranchId}`,
          {},
          token
        );
        setBranchRoomTypes(rtRes.room_types);
        const drafts: Record<number, number> = {};
        rtRes.room_types.forEach((rt) => {
          drafts[rt.room_type_id] = rt.base_price_inr;
        });
        setPriceDrafts(drafts);
      }

      if (isFrontDesk || isBranchManager || isDeptHead) {
        const hdRes = await apiRequest<{
          restaurant: { restaurant_id: number; name: string; cuisine_type: string } | null;
          reservations: HostDeskReservation[];
        }>(`/api/dining/host-desk?branch_id=${activeBranchId}`, {}, token);
        setHostDeskRest(hdRes.restaurant);
        setHostDeskList(hdRes.reservations);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load ERP data");
    }
  };

  useEffect(() => {
    void loadErpData();
  }, [branchId, token, showTerminated, payMonth]);

  useEffect(() => {
    if (!walkInOpen) return;
    apiRequest<{ rooms: AvailableRoom[] }>(
      `/api/operations/rooms/available?branch_id=${branchId}&check_in=${wiCheckIn}&check_out=${wiCheckOut}`,
      {},
      token
    ).then((res) => {
      setAvailableRooms(res.rooms);
      if (res.rooms.length > 0) setWiRoomTypeId(res.rooms[0].room_type_id);
    });
  }, [walkInOpen, branchId, wiCheckIn, wiCheckOut, token]);

  const handleCheckIn = async (bookingId: number) => {
    await apiRequest(`/api/operations/bookings/${bookingId}/check-in`, { method: "POST" }, token);
    setStatusMsg(`Booking #${bookingId} Checked In (Room status synced via MySQL Trigger)`);
    await loadErpData();
  };

  const handleCheckOut = async (bookingId: number) => {
    await apiRequest(`/api/operations/bookings/${bookingId}/check-out`, { method: "POST" }, token);
    setStatusMsg(`Booking #${bookingId} Checked Out (Room marked DIRTY, availability freed & Housekeeping task created)`);
    await loadErpData();
  };

  const handleTerminateStaff = async (staffId: number, fullName: string) => {
    if (!window.confirm(`Terminate ${fullName}? They will immediately lose ERP login access.`)) return;
    await apiRequest(`/api/operations/staff/${staffId}/terminate`, { method: "PATCH" }, token);
    setStatusMsg(`${fullName} has been terminated (soft-terminated preserving 3NF history).`);
    await loadErpData();
  };

  const handleGeneratePayroll = async () => {
    const res = await apiRequest<{ generated_count: number }>(
      "/api/operations/payroll/generate",
      { method: "POST", body: JSON.stringify({ branch_id: branchId, pay_month: payMonth }) },
      token
    );
    setStatusMsg(`Generated ${res.generated_count} payroll record(s) for ${payMonth}.`);
    await loadErpData();
  };

  const handleMarkPaid = async (payrollId: number) => {
    await apiRequest(`/api/operations/payroll/${payrollId}/pay`, { method: "PATCH" }, token);
    setStatusMsg(`Payroll #${payrollId} marked PAID.`);
    await loadErpData();
  };

  return (
    <div className="w-full space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-light text-[#121212]">Internal Hotel ERP Operations</h1>
          <p className="text-xs text-[#52524E]">
            Role: <span className="font-bold text-[#121212]">{role}</span> • Strict RBAC &amp; MySQL Trigger-backed workflows
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(isPlatformAdmin || isChainAdmin) && (
            <Link
              to="/partner/register"
              className="border border-[#121212] bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#121212] hover:bg-[#FBFBF9]"
            >
              + Add New Hotel
            </Link>
          )}
          {canTakeWalkIn && (
            <button
              onClick={() => setWalkInOpen(true)}
              className="flex items-center gap-1.5 bg-[#121212] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white hover:bg-[#1f1f1f]"
            >
              <PlusCircle className="h-4 w-4" /> New Walk-In Booking
            </button>
          )}
          <div className="flex items-center gap-2 border border-[#E5E5E0] bg-white px-3 py-2 text-xs">
            <Building className="h-4 w-4 text-[#121212]" />
            <select
              disabled={!canSwitchBranch}
              value={branchId}
              onChange={(e) => setBranchId(Number(e.target.value))}
              className="bg-transparent font-semibold text-[#121212] focus:outline-none disabled:opacity-80"
            >
              {branches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>
                  {b.name} — {b.city}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-[#15803D]">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Role-Gated Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E5E0] pb-2">
        {canViewAnalytics && (
          <button
            onClick={() => setSubTab("analytics")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "analytics" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <BarChart3 className="h-4 w-4" /> Analytics &amp; Forecasts
          </button>
        )}
        {canViewTimeline && (
          <button
            onClick={() => setSubTab("timeline")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "timeline" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <CalendarDays className="h-4 w-4" /> Front Desk Timeline
          </button>
        )}
        {canViewDepts && (
          <>
            <button
              onClick={() => setSubTab("departments")}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
                subTab === "departments" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
              }`}
            >
              <Building className="h-4 w-4" /> Departments
            </button>
            <button
              onClick={() => setSubTab("staff")}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
                subTab === "staff" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
              }`}
            >
              <Users className="h-4 w-4" /> Staff Roster ({staff.length})
            </button>
          </>
        )}
        {canViewTasks && (
          <button
            onClick={() => setSubTab("tasks")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "tasks" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <ClipboardList className="h-4 w-4" /> Service Tasks ({tasks.filter((t) => t.status !== "COMPLETED").length})
          </button>
        )}
        {canViewLedger && (
          <button
            onClick={() => setSubTab("ledger")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "ledger" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <IndianRupee className="h-4 w-4" /> Money Flow &amp; Cash Register
          </button>
        )}
        {canViewPayroll && (
          <button
            onClick={() => setSubTab("payroll")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "payroll" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <Banknote className="h-4 w-4" /> Payroll
          </button>
        )}
        {canManagePricing && (
          <button
            onClick={() => setSubTab("pricing")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "pricing" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <IndianRupee className="h-4 w-4" /> Room Pricing
          </button>
        )}
        {hostDeskRest && (
          <button
            onClick={() => setSubTab("hostdesk")}
            className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] ${
              subTab === "hostdesk" ? "bg-[#121212] text-white" : "text-[#52524E] hover:text-[#121212]"
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" /> Restaurant Host Desk ({hostDeskList.filter((r) => r.status === "CONFIRMED" || r.status === "SEATED").length})
          </button>
        )}
      </div>

      {subTab === "analytics" && canViewAnalytics && (
        <div className="-mx-4 sm:-mx-6">
          <AnalyticsDashboardPage branchId={branchId} />
        </div>
      )}

      {subTab === "timeline" && canViewTimeline && (
        <div className="overflow-hidden border border-[#E5E5E0] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FBFBF9] text-[#52524E]">
              <tr>
                <th className="px-4 py-3 font-semibold">Room</th>
                <th className="px-4 py-3 font-semibold">Category &amp; Rate</th>
                <th className="px-4 py-3 font-semibold">Live Status</th>
                <th className="px-4 py-3 font-semibold">Active / Upcoming Bookings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E0]">
              {rooms.map((room) => {
                const roomBookings = bookings.filter((b) => b.room_id === room.room_id);
                return (
                  <tr key={room.room_id}>
                    <td className="px-4 py-3 font-bold text-[#121212]">Room {room.room_number}</td>
                    <td className="px-4 py-3 text-[#52524E]">
                      {room.type_name} ({formatINR(room.base_price_inr)})
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                          room.room_status === "AVAILABLE"
                            ? "bg-emerald-50 text-[#15803D]"
                            : room.room_status === "OCCUPIED"
                            ? "bg-[#121212] text-white"
                            : "bg-amber-50 text-[#B45309]"
                        }`}
                      >
                        {room.room_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {roomBookings.length === 0 ? (
                        <span className="text-[#52524E]">No active bookings in window</span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {roomBookings.map((b) => (
                            <div
                              key={b.booking_id}
                              className="flex items-center gap-2 border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5"
                            >
                              <span className="font-semibold text-[#121212]">
                                {b.booking_code ?? `#${b.booking_id}`} • {b.guest_name}
                              </span>
                              {b.loyalty_tier && b.loyalty_tier !== "BRONZE" && (
                                <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-[#B45309]">
                                  {b.loyalty_tier}
                                </span>
                              )}
                              <span className="text-[11px] text-[#52524E]">
                                ({b.check_in_date} → {b.check_out_date})
                              </span>
                              {b.status === "CONFIRMED" && canTakeWalkIn && (
                                <button
                                  onClick={() => void handleCheckIn(b.booking_id)}
                                  className="flex items-center gap-1 bg-[#121212] px-2 py-0.5 text-[10px] font-bold text-white"
                                >
                                  <LogIn className="h-3 w-3" /> Check-In
                                </button>
                              )}
                              {b.status === "CHECKED_IN" && canTakeWalkIn && (
                                <button
                                  onClick={() => void handleCheckOut(b.booking_id)}
                                  className="flex items-center gap-1 bg-[#B45309] px-2 py-0.5 text-[10px] font-bold text-white"
                                >
                                  <LogOut className="h-3 w-3" /> Check-Out
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {subTab === "departments" && canViewDepts && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">Branch Departments</h2>
            <button
              onClick={() => setSubTab("staff")}
              className="border border-[#E5E5E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#121212] hover:bg-[#FBFBF9]"
            >
              Manage Staff Roster →
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {departments.map((d) => (
              <div key={d.dept_id} className="border border-[#E5E5E0] bg-white p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#121212]">{d.name}</h3>
                  <span className="border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-0.5 text-[11px] font-semibold">
                    {d.staff_count} Active
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#52524E]">
                  Type: {d.dept_type} • Budget: {formatINR(d.budget_inr)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "staff" && canViewDepts && (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-[#121212]">Staff Roster &amp; Hiring</h2>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-[#52524E]">
                <input
                  type="checkbox"
                  checked={showTerminated}
                  onChange={(e) => setShowTerminated(e.target.checked)}
                />
                Show Terminated
              </label>
              {isHR && (
                <button
                  onClick={() => setHireOpen(true)}
                  className="flex items-center gap-1.5 bg-[#121212] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f1f1f]"
                >
                  <PlusCircle className="h-3.5 w-3.5" /> Hire Employee
                </button>
              )}
            </div>
          </div>
          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Name</th>
                  <th className="px-4 py-2.5 font-semibold">Department</th>
                  <th className="px-4 py-2.5 font-semibold">Role</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  {isHR && <th className="px-4 py-2.5 font-semibold">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {staff.map((s) => (
                  <tr key={s.staff_id}>
                    <td className="px-4 py-2.5 font-semibold text-[#121212]">
                      {s.full_name}
                      <span className="block text-[10px] font-normal text-[#52524E]">{s.email}</span>
                    </td>
                    <td className="px-4 py-2.5 text-[#52524E]">{s.dept_name}</td>
                    <td className="px-4 py-2.5">
                      <span className="border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-0.5 text-[10px] font-bold">
                        {s.role}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold ${
                          s.employment_status === "TERMINATED"
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-[#15803D]"
                        }`}
                      >
                        {s.employment_status ?? "ACTIVE"}
                      </span>
                    </td>
                    {isHR && (
                      <td className="px-4 py-2.5">
                        {s.employment_status !== "TERMINATED" &&
                          (isPlatformAdmin ||
                            (isChainAdmin && !["CHAIN_ADMIN", "PLATFORM_ADMIN"].includes(s.role)) ||
                            (isBranchManager && !["BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN"].includes(s.role)) ||
                            (isDeptHead && ["STAFF", "FRONT_DESK"].includes(s.role))) && (
                            <button
                              onClick={() => void handleTerminateStaff(s.staff_id, s.full_name)}
                              className="flex items-center gap-1 border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <UserMinus className="h-3 w-3" /> Terminate
                            </button>
                          )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "tasks" && canViewTasks && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tasks.map((t) => (
            <div key={t.task_id} className="border border-[#E5E5E0] bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#121212]">{t.task_type}</span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold ${
                    t.status === "COMPLETED"
                      ? "bg-emerald-50 text-[#15803D]"
                      : t.status === "IN_PROGRESS"
                      ? "bg-[#121212] text-white"
                      : "bg-amber-50 text-[#B45309]"
                  }`}
                >
                  {t.status}
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-[#121212]">
                {t.room_number ? `Room ${t.room_number}` : "General"} • {t.dept_name}
              </p>
              <p className="mt-1 text-xs text-[#52524E]">{t.notes}</p>
              {t.status !== "COMPLETED" && (
                <div className="mt-3 flex gap-2 border-t border-[#E5E5E0] pt-3">
                  <button
                    onClick={() =>
                      void apiRequest(
                        `/api/operations/tasks/${t.task_id}`,
                        { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) },
                        token
                      ).then(() => loadErpData())
                    }
                    className="bg-[#121212] px-3 py-1 text-[11px] font-semibold text-white"
                  >
                    Mark Completed
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === "ledger" && canViewLedger && ledgerSummary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="border border-[#E5E5E0] bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Cash Collected</p>
              <p className="mt-1 text-2xl font-bold text-[#121212]">{formatINR(ledgerSummary.cash_collected_inr)}</p>
            </div>
            <div className="border border-[#E5E5E0] bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">UPI / Card / NetBanking</p>
              <p className="mt-1 text-2xl font-bold text-[#15803D]">{formatINR(ledgerSummary.digital_revenue_inr)}</p>
            </div>
            <div className="border border-[#E5E5E0] bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Pending Settlements</p>
              <p className="mt-1 text-2xl font-bold text-[#B45309]">{formatINR(ledgerSummary.pending_settlements_inr)}</p>
            </div>
            <div className="border border-[#E5E5E0] bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52524E]">Refunds Issued</p>
              <p className="mt-1 text-2xl font-bold text-red-700">{formatINR(ledgerSummary.refunds_inr)}</p>
            </div>
          </div>

          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Payment #</th>
                  <th className="px-4 py-3 font-semibold">Guest</th>
                  <th className="px-4 py-3 font-semibold">Channel</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Settlement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {ledgerTxs.map((tx) => (
                  <tr key={tx.payment_id}>
                    <td className="px-4 py-2.5 font-semibold">#{tx.payment_id} (Bk #{tx.booking_id})</td>
                    <td className="px-4 py-2.5">{tx.guest_name}</td>
                    <td className="px-4 py-2.5">{tx.booking_channel}</td>
                    <td className="px-4 py-2.5 font-semibold">{tx.payment_method}</td>
                    <td className="px-4 py-2.5">{tx.transaction_type}</td>
                    <td className="px-4 py-2.5 font-bold">{formatINR(tx.amount_inr)}</td>
                    <td className="px-4 py-2.5">
                      {tx.invoice_status === "PARTIALLY_PAID" && (tx.balance_due_inr ?? 0) > 0 ? (
                        <div className="flex items-center gap-2">
                          <span className="bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                            PARTIALLY PAID — Bal {formatINR(tx.balance_due_inr ?? 0)}
                          </span>
                          <button
                            onClick={() => {
                              void apiRequest(
                                `/api/operations/invoices/${tx.invoice_id}/settle`,
                                { method: "POST", body: JSON.stringify({ payment_method: "CASH" }) },
                                token
                              ).then(() => {
                                setStatusMsg(`Invoice #${tx.invoice_id} balance settled!`);
                                return loadErpData();
                              });
                            }}
                            className="bg-[#121212] px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            Collect Balance
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#15803D]">
                          {tx.invoice_status ?? "PAID"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "payroll" && canViewPayroll && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E5E5E0] bg-white p-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold uppercase tracking-[0.08em] text-[#52524E]">
                Pay Month:
              </label>
              <input
                type="month"
                value={payMonth}
                onChange={(e) => setPayMonth(e.target.value)}
                className="border border-[#E5E5E0] bg-[#FBFBF9] px-3 py-1.5 text-xs font-semibold"
              />
              <span className="text-xs font-bold text-[#121212]">
                Total Branch Payroll: {formatINR(totalPayrollInr)}
              </span>
            </div>
            <button
              onClick={() => void handleGeneratePayroll()}
              className="bg-[#121212] px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white"
            >
              Generate Monthly Payroll
            </button>
          </div>

          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Role &amp; Dept</th>
                  <th className="px-4 py-3 font-semibold">Base</th>
                  <th className="px-4 py-3 font-semibold">Net Pay</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {payrollRecords.map((pr) => (
                  <tr key={pr.payroll_id}>
                    <td className="px-4 py-2.5 font-semibold text-[#121212]">{pr.full_name}</td>
                    <td className="px-4 py-2.5 text-[#52524E]">{pr.role} • {pr.dept_name}</td>
                    <td className="px-4 py-2.5">{formatINR(pr.base_salary_inr)}</td>
                    <td className="px-4 py-2.5 font-bold">{formatINR(pr.net_pay_inr)}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold ${
                          pr.status === "PAID" ? "bg-emerald-50 text-[#15803D]" : "bg-amber-50 text-[#B45309]"
                        }`}
                      >
                        {pr.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {pr.status === "PENDING" && (
                        <button
                          onClick={() => void handleMarkPaid(pr.payroll_id)}
                          className="bg-[#121212] px-3 py-1 text-[10px] font-semibold text-white"
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "pricing" && canManagePricing && (
        <div className="space-y-4">
          {/* Add New Room Category & Inventory */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRtName.trim()) return;
              void apiRequest<{ room_numbers: string[] }>(
                "/api/operations/room-types",
                {
                  method: "POST",
                  body: JSON.stringify({
                    branch_id: branchId,
                    type_name: newRtName.trim(),
                    base_price_inr: newRtPrice,
                    max_occupancy: newRtMaxGuests,
                    size_sqft: newRtSize,
                    rooms_count: newRtCount,
                  }),
                },
                token
              ).then((res) => {
                setStatusMsg(
                  `Added "${newRtName.trim()}" with ${res.room_numbers.length} rooms (#${res.room_numbers.join(", #")})!`
                );
                setNewRtName("");
                return loadErpData();
              });
            }}
            className="grid grid-cols-1 gap-3 border border-[#E5E5E0] bg-white p-4 sm:grid-cols-6 sm:items-end"
          >
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                New Room Category
              </label>
              <input
                required
                value={newRtName}
                onChange={(e) => setNewRtName(e.target.value)}
                placeholder="e.g. Garden Pool Suite"
                className="w-full border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                Rate (₹/night)
              </label>
              <input
                type="number"
                min={500}
                value={newRtPrice}
                onChange={(e) => setNewRtPrice(Number(e.target.value))}
                className="w-full border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                Max Guests
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={newRtMaxGuests}
                onChange={(e) => setNewRtMaxGuests(Number(e.target.value))}
                className="w-full border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.08em] text-[#52524E]">
                No. of Rooms
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={newRtCount}
                onChange={(e) => setNewRtCount(Number(e.target.value))}
                className="w-full border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1.5 bg-[#121212] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1f1f1f]"
              >
                <PlusCircle className="h-3.5 w-3.5" /> Add Room Type
              </button>
            </div>
          </form>

          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Room Category</th>
                  <th className="px-4 py-3 font-semibold">Inventory</th>
                  <th className="px-4 py-3 font-semibold">Add Rooms</th>
                  <th className="px-4 py-3 font-semibold">Current Rate</th>
                  <th className="px-4 py-3 font-semibold">New Nightly Rate (₹)</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {branchRoomTypes.map((rt) => (
                  <tr key={rt.room_type_id}>
                    <td className="px-4 py-3 font-bold text-[#121212]">{rt.type_name}</td>
                    <td className="px-4 py-3 text-[#52524E]">{rt.total_rooms} rooms</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={addRoomCounts[rt.room_type_id] ?? 1}
                          onChange={(e) =>
                            setAddRoomCounts({ ...addRoomCounts, [rt.room_type_id]: Math.max(1, Number(e.target.value)) })
                          }
                          className="w-16 border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-1 text-xs font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cnt = addRoomCounts[rt.room_type_id] ?? 1;
                            void apiRequest<{ room_numbers: string[] }>(
                              `/api/operations/room-types/${rt.room_type_id}/rooms`,
                              { method: "POST", body: JSON.stringify({ count: cnt }) },
                              token
                            ).then((res) => {
                              setStatusMsg(
                                `Added ${res.room_numbers.length} room(s) to ${rt.type_name} (#${res.room_numbers.join(", #")})!`
                              );
                              return loadErpData();
                            });
                          }}
                          className="border border-[#121212] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#121212] hover:bg-[#121212] hover:text-white"
                        >
                          + Add
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatINR(rt.base_price_inr)}</td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={500}
                        value={priceDrafts[rt.room_type_id] ?? rt.base_price_inr}
                        onChange={(e) =>
                          setPriceDrafts({ ...priceDrafts, [rt.room_type_id]: Number(e.target.value) })
                        }
                        className="w-32 border border-[#E5E5E0] bg-[#FBFBF9] px-2.5 py-1.5 text-xs font-semibold"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() =>
                          void apiRequest(
                            `/api/operations/room-types/${rt.room_type_id}/price`,
                            {
                              method: "PATCH",
                              body: JSON.stringify({
                                base_price_inr: priceDrafts[rt.room_type_id] ?? rt.base_price_inr,
                              }),
                            },
                            token
                          ).then(() => {
                            setStatusMsg(
                              `Updated ${rt.type_name} rate to ${formatINR(priceDrafts[rt.room_type_id] ?? rt.base_price_inr)}! Live on Discovery & Map.`
                            );
                            return loadErpData();
                          })
                        }
                        className="bg-[#121212] px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Save Price
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "hostdesk" && hostDeskRest && (
        <div className="space-y-4">
          <div className="border border-[#E5E5E0] bg-white p-4">
            <h2 className="text-sm font-bold text-[#121212]">{hostDeskRest.name}</h2>
            <p className="text-xs text-[#52524E]">{hostDeskRest.cuisine_type} • Live Table Reservations</p>
          </div>
          <div className="overflow-hidden border border-[#E5E5E0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBFBF9] text-[#52524E]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Ref</th>
                  <th className="px-4 py-3 font-semibold">Guest</th>
                  <th className="px-4 py-3 font-semibold">Date &amp; Slot</th>
                  <th className="px-4 py-3 font-semibold">Table</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Host Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E0]">
                {hostDeskList.map((r) => (
                  <tr key={r.reservation_id}>
                    <td className="px-4 py-2.5 font-mono font-bold">{r.reservation_code}</td>
                    <td className="px-4 py-2.5 font-semibold">
                      {r.guest_name}
                      <span className="block text-[10px] font-normal text-[#52524E]">{r.guest_phone}</span>
                    </td>
                    <td className="px-4 py-2.5">{r.reservation_date} @ {r.time_slot} ({r.party_size}p)</td>
                    <td className="px-4 py-2.5 font-bold">{r.table_number} ({r.location_zone})</td>
                    <td className="px-4 py-2.5">
                      <span className="border border-[#E5E5E0] bg-[#FBFBF9] px-2 py-0.5 text-[10px] font-bold">
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex gap-1.5">
                        {r.status === "CONFIRMED" && (
                          <button
                            onClick={() =>
                              void apiRequest(
                                `/api/dining/reservations/${r.reservation_id}/status`,
                                { method: "PATCH", body: JSON.stringify({ status: "SEATED" }) },
                                token
                              ).then(() => loadErpData())
                            }
                            className="bg-[#121212] px-2.5 py-1 text-[10px] font-semibold text-white"
                          >
                            Seat Guest
                          </button>
                        )}
                        {r.status === "SEATED" && (
                          <button
                            onClick={() =>
                              void apiRequest(
                                `/api/dining/reservations/${r.reservation_id}/status`,
                                { method: "PATCH", body: JSON.stringify({ status: "COMPLETED" }) },
                                token
                              ).then(() => loadErpData())
                            }
                            className="bg-[#15803D] px-2.5 py-1 text-[10px] font-semibold text-white"
                          >
                            Complete &amp; Free
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {walkInOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
              <h3 className="text-sm font-bold uppercase tracking-[0.08em]">New Walk-In / Phone Booking</h3>
              <button onClick={() => setWalkInOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void apiRequest(
                  "/api/bookings/walk-in",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      branch_id: branchId,
                      room_type_id: wiRoomTypeId,
                      check_in_date: wiCheckIn,
                      check_out_date: wiCheckOut,
                      num_guests: 2,
                      guest_name: wiGuestName,
                      guest_email: wiGuestEmail,
                      guest_phone: wiGuestPhone,
                      booking_channel: "WALK_IN",
                      payment_method: wiMethod,
                      check_in_now: true,
                    }),
                  },
                  token
                ).then(() => {
                  setWalkInOpen(false);
                  setStatusMsg("Walk-in booking confirmed & payment recorded in Cash Register.");
                  return loadErpData();
                });
              }}
              className="mt-4 space-y-3"
            >
              <input required placeholder="Guest Full Name" value={wiGuestName} onChange={(e) => setWiGuestName(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required type="email" placeholder="Guest Email" value={wiGuestEmail} onChange={(e) => setWiGuestEmail(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required placeholder="Guest Phone (+91...)" value={wiGuestPhone} onChange={(e) => setWiGuestPhone(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <select value={wiRoomTypeId} onChange={(e) => setWiRoomTypeId(Number(e.target.value))} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs">
                {availableRooms.length === 0 ? (
                  <option value={0}>No rooms available for selected dates</option>
                ) : (
                  availableRooms.map((r) => (
                    <option key={r.room_id} value={r.room_type_id}>
                      Room #{r.room_number} — {r.type_name} ({formatINR(r.base_price_inr)}/night)
                    </option>
                  ))
                )}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={wiCheckIn} onChange={(e) => setWiCheckIn(e.target.value)} className="border border-[#E5E5E0] bg-white px-2 py-2 text-xs" />
                <input type="date" value={wiCheckOut} onChange={(e) => setWiCheckOut(e.target.value)} className="border border-[#E5E5E0] bg-white px-2 py-2 text-xs" />
              </div>
              <select value={wiMethod} onChange={(e) => setWiMethod(e.target.value as "CASH" | "UPI" | "CARD")} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs">
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="CARD">CARD</option>
              </select>
              <button type="submit" disabled={availableRooms.length === 0} className="w-full bg-[#121212] py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white disabled:opacity-50">
                Confirm Walk-In &amp; Check-In
              </button>
            </form>
          </div>
        </div>
      )}

      {hireOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md border border-[#E5E5E0] bg-[#FBFBF9] p-6">
            <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
              <h3 className="text-sm font-bold uppercase tracking-[0.08em]">Hire New Employee</h3>
              <button onClick={() => setHireOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void apiRequest(
                  "/api/operations/staff",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      branch_id: branchId,
                      dept_id: hireDeptId,
                      full_name: hireName,
                      email: hireEmail,
                      password: hirePassword,
                      role: hireRole,
                      salary_inr: hireSalary,
                    }),
                  },
                  token
                ).then(() => {
                  setHireOpen(false);
                  setStatusMsg(`Hired ${hireName} (${hireRole})! They can now log into /erp/login.`);
                  return loadErpData();
                });
              }}
              className="mt-4 space-y-3"
            >
              <input required placeholder="Full Name" value={hireName} onChange={(e) => setHireName(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required type="email" placeholder="Staff Email" value={hireEmail} onChange={(e) => setHireEmail(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <input required type="password" placeholder="Strong Password (8+ chars, Upper, Lower, Digit, Special)" value={hirePassword} onChange={(e) => setHirePassword(e.target.value)} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <select value={hireDeptId} onChange={(e) => setHireDeptId(Number(e.target.value))} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs">
                {departments.map((d) => (
                  <option key={d.dept_id} value={d.dept_id}>{d.name}</option>
                ))}
              </select>
              <select value={hireRole} onChange={(e) => setHireRole(e.target.value as "STAFF" | "DEPT_HEAD" | "FRONT_DESK" | "BRANCH_MANAGER")} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs">
                <option value="FRONT_DESK">FRONT_DESK</option>
                <option value="STAFF">STAFF</option>
                {isManagerOrAdmin && <option value="DEPT_HEAD">DEPT_HEAD</option>}
                {(isChainAdmin || isPlatformAdmin) && <option value="BRANCH_MANAGER">BRANCH_MANAGER</option>}
              </select>
              <input required type="number" placeholder="Monthly Salary (INR)" value={hireSalary} onChange={(e) => setHireSalary(Number(e.target.value))} className="w-full border border-[#E5E5E0] bg-white px-3 py-2 text-xs" />
              <button type="submit" className="w-full bg-[#121212] py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-white">
                Confirm Hire
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
