import PerishableTransitClock from "../components/PerishableTransitClock.jsx";
import MilkRunPoolingEngine from "../components/MilkRunPoolingEngine.jsx";
import BackhaulMatchingEngine from "../components/BackhaulMatchingEngine.jsx";
import LogisticsFareCalculator from "../components/LogisticsFareCalculator.jsx";
import TripNavigator from "../components/TripNavigator.jsx";
import { useEffect, useState } from "react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getToken } from "../api/auth.js";
import { fetchMyTrips } from "../api/navigation.js";

// Mock data only — no backend API calls yet.
const MOCK_JOBS = [
  { id: "JOB-501", from: "Nashik", to: "Mumbai", schedule: "08:00 AM" },
  { id: "JOB-502", from: "Pune", to: "Aurangabad", schedule: "11:30 AM" },
  { id: "JOB-503", from: "Nagpur", to: "Amravati", schedule: "02:00 PM" },
];

const MOCK_TASKS = [
  { id: "T-901", type: "pickup", from: "Village Market, Nashik", status: "pending" },
  { id: "T-902", type: "delivery", to: "Wholesale Market, Mumbai", status: "done" },
  { id: "T-903", type: "pickup", from: "GreenValley Farm, Pune", status: "pending" },
];

const MOCK_ACTIVE = [
  { id: "DEL-401", task: "T-901", status: "loaded" },
  { id: "DEL-398", task: "T-890", status: "onTheWay" },
];

const NAVIGATION_TRIPS = [
  {
    id: "NAV-ACTIVE-1",
    label: "Fresh Produce Delivery — Farm to Hub",
    pickupAddress: "Sonipat Farm Gate 2, Haryana",
    dropoffAddress: "Azadpur APMC Central Hub, Delhi",
    pickupCoordinates: [28.9931, 77.0151],
    dropoffCoordinates: [28.7087, 77.1724],
    status: "active",
  },
  {
    id: "NAV-ACTIVE-2",
    label: "Dairy Products — Village to City Mandi",
    pickupAddress: "Panipat Village Hub, Haryana",
    dropoffAddress: "Karnal Aggro Mandi, Haryana",
    pickupCoordinates: [29.3909, 76.9635],
    dropoffCoordinates: [29.687, 76.988],
    status: "active",
  },
  {
    id: "NAV-ACTIVE-3",
    label: "Perishable Transit — Farm to Hub",
    pickupAddress: "Karnal Agri Sector 4, Haryana",
    dropoffAddress: "Azadpur APMC Central Hub, Delhi",
    pickupCoordinates: [29.687, 76.988],
    dropoffCoordinates: [28.7087, 77.1724],
    status: "active",
  },
];

const TASK_TYPE_KEY = {
  pickup: "taskPickup",
  delivery: "taskDelivery",
};

const TASK_STATUS_KEY = {
  pending: "taskPending",
  done: "taskDone",
};

const DELIVERY_STATUS_KEY = {
  loaded: "loaded",
  onTheWay: "onTheWay",
};

const VEHICLE_TYPE_KEY = (vt) =>
  vt ? `vehicleType${vt.charAt(0).toUpperCase()}${vt.slice(1)}` : "";

const QUICK_ACTIONS = [
  { key: "quickFindJobs", icon: "\u{1F50D}" },
  { key: "quickPickups", icon: "\u{1F4DC}" },
  { key: "quickActiveDeliveries", icon: "\u{1F69A}" },
  { key: "quickVehicle", icon: "\u{1F697}" },
];

/**
 * Protected Logistics Dashboard.
 *
 * Access is granted only when:
 *  - a JWT token is present, and
 *  - the stored token verifies against the backend (GET /api/auth/me), and
 *  - the authenticated user's role is "logistics".
 *
 * Otherwise the user is redirected to the Logistics Login page. Any invalid or
 * expired token clears the session before redirecting.
 */
export default function LogisticsDashboard() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [verifying, setVerifying] = useState(Boolean(getToken()));
  const [navTrips, setNavTrips] = useState(NAVIGATION_TRIPS);
  const [navigatingTrip, setNavigatingTrip] = useState(null);

  useEffect(() => {
    if (!getToken()) {
      setVerifying(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        if (cancelled) return;
        if (!res.ok) {
          logout();
          navigate("/logistics/login", { replace: true });
          return;
        }
        setVerifying(false);
      } catch {
        if (!cancelled) setVerifying(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  if (!getToken()) {
    return <Navigate to="/logistics/login" replace />;
  }

  const hasLogisticsRole = user?.role === "logistics" || (Array.isArray(user?.roles) && user.roles.includes("logistics"));
  if (user && !hasLogisticsRole) {
    return <Navigate to="/logistics/login" replace />;
  }

  if (verifying || !user) {
    return (
      <section className="auth-page page-section">
        <div className="auth-card">{t("submitting")}</div>
      </section>
    );
  }

  function handleLogout() {
    logout();
    navigate("/logistics/login", { replace: true });
  }

  const vehicleTypeKey = VEHICLE_TYPE_KEY(user.vehicleType);

  return (
    <section className="page-section">
      <div className="dashboard-header">
        <span className="entry-icon" aria-hidden="true">
          {"\u{1F69A}"}
        </span>
        <h1>{t("logisticsDashboardTitle")}</h1>
        <p className="entry-desc">
          {t("loggedInAs")}: <strong>{user.name}</strong> ({t("roleLogistics")})
        </p>
      </div>

      {/* Header and logistics profile */}
      <div className="dashboard-welcome">
        <span className="dashboard-welcome-title">
          {t("logisticsWelcome", { name: user.name })}
        </span>
        <span className="dashboard-welcome-date">
          {vehicleTypeKey ? `${t(vehicleTypeKey)} &middot; ` : ""}
          {user.vehicleNumber || ""}
        </span>
      </div>

      {/* Available delivery jobs */}
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">
            {"\u{1F4DC}"}
          </span>
          <h2>{t("availableJobsSection")}</h2>
        </div>
        <div className="dash-list">
          {MOCK_JOBS.map((job) => (
            <div className="dash-row" key={job.id}>
              <span className="dash-row-main">
                <strong>
                  {job.id} &middot; {t("jobFromLabel")} {job.from} →{" "}
                  {t("jobToLabel")} {job.to}
                </strong>
                <span className="dash-row-sub">
                  {t("jobScheduleLabel")}: {job.schedule}
                </span>
              </span>
              <span className="dash-badge dash-badge-available">
                {t("jobAvailable")}
              </span>
              <button type="button" className="btn btn-outline">
                {t("acceptJob")}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Platform-Enforced Standard Logistics Fare Calculator */}
      <LogisticsFareCalculator />

      {/* Return-Load / Backhaul Matching Engine */}
      <BackhaulMatchingEngine />

      {/* Milk-Run Multi-Stop Pooling Engine */}
      <MilkRunPoolingEngine />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Milk-Run Multi-Stop Pooling Engine */}
      <MilkRunPoolingEngine />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Return-Load / Backhaul Matching Engine */}
      <BackhaulMatchingEngine />

      {/* Milk-Run Multi-Stop Pooling Engine */}
      <MilkRunPoolingEngine />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Milk-Run Multi-Stop Pooling Engine */}
      <MilkRunPoolingEngine />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Perishable Produce Transit Clock */}
      <PerishableTransitClock />

      {/* Pickup and delivery tasks */}
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">
            {"\u{1F4E6}"}
          </span>
          <h2>{t("pickupTasksSection")}</h2>
        </div>
        <div className="dash-list">
          {MOCK_TASKS.map((task) => (
            <div className="dash-row" key={task.id}>
              <span className="dash-row-main">
                <strong>
                  {t(TASK_TYPE_KEY[task.type])} · {task.id}
                </strong>
                <span className="dash-row-sub">
                  {task.from ? `${t("jobFromLabel")} ${task.from}` : `${t("jobToLabel")} ${task.to}`}
                </span>
              </span>
              <span className={`dash-badge dash-badge-${task.status}`}>
                {t(TASK_STATUS_KEY[task.status])}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Vehicle information */}
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">
            {"\u{1F697}"}
          </span>
          <h2>{t("vehicleInfoSection")}</h2>
        </div>
        <div className="dash-list">
          <div className="dash-row">
            <span className="dash-row-main">
              <strong>{t("vehicleTypeLabel")}</strong>
            </span>
            <span className="dash-price">
              {vehicleTypeKey ? t(vehicleTypeKey) : "—"}
            </span>
          </div>
          <div className="dash-row">
            <span className="dash-row-main">
              <strong>{t("vehicleNumberLabel")}</strong>
            </span>
            <span className="dash-price">{user.vehicleNumber || "—"}</span>
          </div>
          <div className="dash-row">
            <span className="dash-row-main">
              <strong>{t("vehicleCapacityLabel")}</strong>
            </span>
            <span className="dash-price">{t("vehicleCapacityValue")}</span>
          </div>
        </div>
      </section>

      {/* Active deliveries */}
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">
            {"\u{1F69A}"}
          </span>
          <h2>{t("activeDeliveriesSection")}</h2>
        </div>
        <div className="dash-list">
          {MOCK_ACTIVE.map((del) => (
            <div className="dash-row" key={del.id}>
              <span className="dash-row-main">
                <strong>{del.id}</strong>
                <span className="dash-row-sub">{del.task}</span>
              </span>
              <span className={`dash-badge dash-badge-${del.status}`}>
                {t(DELIVERY_STATUS_KEY[del.status])}
              </span>
            </div>
          ))}
          {NAVIGATION_TRIPS.map((trip) => (
            <div className="dash-row" key={trip.id}>
              <span className="dash-row-main">
                <strong>{trip.label}</strong>
                <span className="dash-row-sub">
                  📍 {trip.pickupAddress} → 🏁 {trip.dropoffAddress}
                </span>
              </span>
              <span className={`dash-badge dash-badge-active`}>
                {t("jobAvailable")}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setNavigatingTrip(trip)}
              >
                Navigate
              </button>
            </div>
          ))}
        </div>
      </section>

      {navigatingTrip && (
        <TripNavigator
          key={navigatingTrip.id}
          trip={null}
          startData={{
            pickupAddress: navigatingTrip.pickupAddress,
            dropoffAddress: navigatingTrip.dropoffAddress,
            pickupCoordinates: navigatingTrip.pickupCoordinates,
            dropoffCoordinates: navigatingTrip.dropoffCoordinates,
          }}
          onDone={() => setNavigatingTrip(null)}
        />
      )}

      {/* Quick actions */}
      <section className="dash-section">
        <div className="dash-section-head">
          <span className="dash-section-icon" aria-hidden="true">
            {"\u{2699}\u{FE0F}"}
          </span>
          <h2>{t("quickActionsSection")}</h2>
        </div>
        <div className="dash-actions">
          {QUICK_ACTIONS.map((action) => (
            <div className="dash-action-card" key={action.key}>
              <span className="dash-action-icon" aria-hidden="true">
                {action.icon}
              </span>
              <span className="dash-action-title">{t(action.key)}</span>
              <span className="dash-action-desc">{t(`${action.key}Desc`)}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="entry-actions" style={{ marginTop: "28px" }}>
        <Link to="/" className="btn btn-outline">
          {t("backToHome")}
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleLogout}
        >
          {t("logout")}
        </button>
      </div>
    </section>
  );
}




