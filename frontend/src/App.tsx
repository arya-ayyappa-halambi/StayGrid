import { useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Navbar } from "./shared/components/Navbar";
import { useAuthStore } from "./shared/stores/authStore";
import { useUIStore } from "./shared/stores/uiStore";
import { DiscoveryPage } from "./features/discovery/DiscoveryPage";
import { HotelDetailPage } from "./features/hotel-detail/HotelDetailPage";
import { DiningDetailPage } from "./features/dining-detail/DiningDetailPage";
import { GuestPortalPage } from "./features/guest-portal/GuestPortalPage";
import { ErpDashboardPage } from "./features/erp/ErpDashboardPage";
import { PlatformAdminDashboard } from "./features/erp/PlatformAdminDashboard";
import { ErpLoginPage } from "./features/erp/ErpLoginPage";
import { PartnerRegisterPage } from "./features/erp/PartnerRegisterPage";
import { AnalyticsDashboardPage } from "./features/analytics/AnalyticsDashboardPage";
import { GuestAuthPage } from "./features/auth/GuestAuthPage";

function CustomerPortal() {
  const { activeTab } = useUIStore();
  return (
    <main className="pb-12">
      {activeTab === "discover" && <DiscoveryPage />}
      {activeTab === "hotel-detail" && <HotelDetailPage />}
      {activeTab === "dining-detail" && <DiningDetailPage />}
      {activeTab === "guest-portal" && <GuestPortalPage />}
    </main>
  );
}

function ErpPortalGuard() {
  const { user } = useAuthStore();
  const [platformBranchId, setPlatformBranchId] = useState<number | undefined>(undefined);
  const [erpBranchId, setErpBranchId] = useState<number>(user?.branch_id ?? 1);

  if (!user || user.role === "GUEST") {
    return <Navigate to="/erp/login" replace />;
  }
  if (user.role === "PLATFORM_ADMIN") {
    return (
      <main className="pb-12">
        <PlatformAdminDashboard
          selectedBranchId={platformBranchId}
          onSelectBranch={setPlatformBranchId}
        />
        <div className="mt-8 border-t border-[#e5e5e5] pt-8">
          <AnalyticsDashboardPage branchId={platformBranchId} />
        </div>
      </main>
    );
  }
  const isManagerOrAdmin = user.role === "BRANCH_MANAGER" || user.role === "CHAIN_ADMIN";
  const activeBranchId = user.role === "CHAIN_ADMIN" ? erpBranchId : (user.branch_id ?? 1);
  return (
    <main className="pb-12">
      <ErpDashboardPage selectedBranchId={activeBranchId} onBranchChange={setErpBranchId} />
      {isManagerOrAdmin && (
        <div className="mt-8 border-t border-[#e5e5e5] pt-8">
          <AnalyticsDashboardPage branchId={activeBranchId} />
        </div>
      )}
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#FBFBF9] text-[#121212]">
        <Navbar />
        <Routes>
          <Route path="/" element={<CustomerPortal />} />
          <Route path="/login" element={<GuestAuthPage />} />
          <Route path="/signup" element={<GuestAuthPage />} />
          <Route path="/erp/login" element={<ErpLoginPage />} />
          <Route path="/erp" element={<ErpPortalGuard />} />
          <Route path="/partner/register" element={<PartnerRegisterPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

export default App;
