import { Routes, Route, Navigate } from "react-router-dom";
import Header from "./components/Header.jsx";
import Home from "./pages/Home.jsx";
import ModuleEntry from "./pages/ModuleEntry.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import FarmerRegisterPage from "./pages/FarmerRegisterPage.jsx";
import FarmerLoginPage from "./pages/FarmerLoginPage.jsx";
import FarmerDashboard from "./pages/FarmerDashboard.jsx";
import FarmerProduceManager from "./components/FarmerProduceManager.jsx";
import AiQualityInspectorPage from "./pages/AiQualityInspectorPage.jsx";

import MandiForecast from "./components/MandiForecast.jsx";
import BuyerRegisterPage from "./pages/BuyerRegisterPage.jsx";
import BuyerLoginPage from "./pages/BuyerLoginPage.jsx";
import BuyerDashboard from "./pages/BuyerDashboard.jsx";
import RetailerRegisterPage from "./pages/RetailerRegisterPage.jsx";
import RetailerDashboard from "./pages/RetailerDashboard.jsx";
import LogisticsLoginPage from "./pages/LogisticsLoginPage.jsx";
import LogisticsRegisterPage from "./pages/LogisticsRegisterPage.jsx";
import LogisticsDashboard from "./pages/LogisticsDashboard.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import RoleDashboard from "./pages/RoleDashboard.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import { dashboardPath } from "./pages/LoginPage.jsx";

/**
 * Guards a role-specific dashboard.
 * - Not logged in -> redirect to that role's login page.
 * - Logged in but wrong role -> redirect to the user's own dashboard.
 */
function ProtectedRole({ role, children }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to={`/login?module=${role}`} replace />;
  }
  const hasRole = user.role === role || (Array.isArray(user.roles) && user.roles.includes(role));
  if (!hasRole) {
    return <Navigate to={dashboardPath(user.role || (user.roles && user.roles[0]) || "farmer")} replace />;
  }
  return children;
}

/**
 * Top-level app with all routes.
 */
import { LocationProvider } from "./context/LocationContext.jsx";
import { VoiceActionProvider } from "./context/VoiceActionContext.jsx";
import VoiceAssistant from "./components/VoiceAssistant.jsx";

export default function App() {
  return (
    <VoiceActionProvider>
      <LocationProvider>
        <Header />
        <main className="app-main">
            <Routes>
            <Route path="/" element={<Home />} />
            {/* Module entry pages */}
            <Route path="/buyer" element={<ModuleEntry moduleKey="buyer" />} />
            <Route path="/retailer" element={<ModuleEntry moduleKey="retailer" />} />
            <Route path="/logistics" element={<ModuleEntry moduleKey="logistics" />} />
            {/* Authentication */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/farmer/register" element={<FarmerRegisterPage />} />
            <Route path="/farmer/login" element={<FarmerLoginPage />} />
            <Route path="/buyer/register" element={<BuyerRegisterPage />} />
            <Route path="/buyer/login" element={<BuyerLoginPage />} />
            <Route path="/retailer/register" element={<RetailerRegisterPage />} />
            <Route path="/retailer/login" element={<LoginPage defaultRole="retailer" />} />
            <Route path="/consumer/login" element={<LoginPage defaultRole="consumer" />} />
            <Route path="/logistics/login" element={<LogisticsLoginPage />} />
            <Route path="/logistics/register" element={<LogisticsRegisterPage />} />
            {/* Protected role dashboards */}
            <Route path="/farmer" element={<FarmerDashboard />} />
            <Route path="/farmer/dashboard" element={<FarmerDashboard />} />
            <Route path="/farmer/crops" element={<FarmerProduceManager />} />
            <Route path="/farmer/ai-grading" element={<AiQualityInspectorPage />} />

            <Route path="/farmer/mandi-forecast" element={<MandiForecast />} />
            <Route path="/buyer/dashboard" element={<BuyerDashboard />} />
            <Route path="/retailer/dashboard" element={<RetailerDashboard />} />
            <Route path="/logistics/dashboard" element={<LogisticsDashboard />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <VoiceAssistant floating={true} />
      </LocationProvider>
    </VoiceActionProvider>
  );
}
