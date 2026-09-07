import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { resetPassword } from "../api/auth.js";

// Maps module keys (URL segment) to backend role codes.
export const MODULE_ROLES = {
  farmer: "farmer",
  consumer: "consumer",
  buyer: "wholesaler",
  wholesaler: "wholesaler",
  retailer: "retailer",
  logistic: "logistic",
  logistics: "logistic",
  admin: "admin",
};

// Role code -> translation key or fallback label.
export const ROLE_LABEL_KEY = {
  farmer: "roleFarmer",
  consumer: "Consumer",
  buyer: "roleBuyer",
  wholesaler: "roleBuyer",
  retailer: "roleRetailer",
  logistic: "roleLogistics",
  logistics: "roleLogistics",
  admin: "roleAdmin",
};

// Returns the dashboard route for a role code.
export function dashboardPath(role) {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "consumer":
      return "/retailer/dashboard?mode=CONSUMER";
    case "buyer":
    case "wholesaler":
      return "/buyer/dashboard";
    case "retailer":
      return "/retailer/dashboard?mode=KIRANA";
    case "logistic":
    case "logistics":
      return "/logistics/dashboard";
    case "farmer":
    default:
      return "/farmer";
  }
}

// 4 Main Modules Configuration matching Home.jsx
export const MODULE_CARDS = [
  {
    key: "farmer",
    role: "farmer",
    activeRoles: ["farmer"],
    labelKey: "farmer",
    descKey: "farmerDesc",
    icon: "👨‍🌾",
    defaultPass: "farmer",
    dashRoute: "/farmer",
  },
  {
    key: "buyer",
    role: "wholesaler",
    activeRoles: ["wholesaler", "buyer"],
    labelKey: "buyer",
    descKey: "buyerDesc",
    icon: "🏪",
    defaultPass: "wholesaler",
    dashRoute: "/buyer/dashboard",
  },
  {
    key: "retailer",
    role: "consumer",
    activeRoles: ["consumer", "retailer"],
    labelKey: "retailer",
    descKey: "retailerDesc",
    icon: "🛒",
    defaultPass: "consumer",
    dashRoute: "/retailer/dashboard?mode=CONSUMER",
  },
  {
    key: "logistics",
    role: "logistic",
    activeRoles: ["logistic", "logistics"],
    labelKey: "logistics",
    descKey: "logisticsDesc",
    icon: "🚚",
    defaultPass: "logistic",
    dashRoute: "/logistics/dashboard",
  },
];

// 5 Main Roles Configuration matching user specifications
export const ROLE_CARDS = [
  {
    role: "farmer",
    label: "Farmer",
    icon: "👨‍🌾",
    desc: "Sell your produce and use the AI voice assistant.",
    defaultPass: "farmer",
    dashRoute: "/farmer",
  },
  {
    role: "consumer",
    label: "Consumer",
    icon: "🛒",
    desc: "Buy fresh farm produce for your shop or home (1–10 kg limits)",
    defaultPass: "consumer",
    dashRoute: "/retailer/dashboard?mode=CONSUMER",
  },
  {
    role: "retailer",
    label: "Retailer / Consumer",
    icon: "🛒",
    desc: "Buy fresh farm produce for your shop or home (10–100 kg limits)",
    defaultPass: "retailer",
    dashRoute: "/retailer/dashboard?mode=KIRANA",
  },
  {
    role: "wholesaler",
    label: "Bulk Buyer",
    icon: "🏪",
    desc: "Buy large quantities of farm produce directly.",
    defaultPass: "wholesaler",
    dashRoute: "/buyer/dashboard",
  },
  {
    role: "logistic",
    label: "Logistics",
    icon: "🚚",
    desc: "Deliver and track produce between places.",
    defaultPass: "logistic",
    dashRoute: "/logistics/dashboard",
  },
];

const DEFAULT_PHONE = "8825326369";

export default function LoginPage({ defaultRole }) {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const param = searchParams.get("module") || searchParams.get("role") || defaultRole;
  const normalizedParam = param && MODULE_ROLES[param] ? param : (defaultRole || "farmer");

  const [selectedRole, setSelectedRole] = useState(normalizedParam);
  const [loginMethod, setLoginMethod] = useState("password"); // "password" | "otp"
  const [mobile, setMobile] = useState(DEFAULT_PHONE);
  const [password, setPassword] = useState("farmer");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // OTP State
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpSuccessMsg, setOtpSuccessMsg] = useState("");

  // Forgot password modal/mode
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotForm, setForgotForm] = useState({ mobile: DEFAULT_PHONE, newPassword: "", confirmPassword: "" });
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);

  // Set initial password based on query role on first load
  useEffect(() => {
    const roleConfig = ROLE_CARDS.find((r) => r.role === normalizedParam) || ROLE_CARDS[0];
    setSelectedRole(roleConfig.role);
    setPassword(roleConfig.defaultPass);
  }, [normalizedParam]);

  useEffect(() => {
    if (param && MODULE_ROLES[param]) {
      const match = ROLE_CARDS.find((r) => r.role === param);
      if (match) {
        setSelectedRole(match.role);
        setPassword(match.defaultPass);
      }
    }
  }, [param]);

  function handleSelectRole(item) {
    setSelectedRole(item.role);
    setMobile(DEFAULT_PHONE);
    setPassword(item.defaultPass);
    setSearchParams({ module: item.role });
    setError("");
    setOtpSent(false);
    setOtpSuccessMsg("");
    setOtpCode("");
  }

  function handleSelectModule(item) {
    let targetRole = item.role;
    if (item.key === "retailer") {
      targetRole = selectedRole === "retailer" ? "retailer" : "consumer";
    }
    const roleConfig = ROLE_CARDS.find((r) => r.role === targetRole) || item;
    setSelectedRole(targetRole);
    setMobile(DEFAULT_PHONE);
    setPassword(roleConfig.defaultPass);
    setSearchParams({ module: targetRole });
    setError("");
    setOtpSent(false);
    setOtpSuccessMsg("");
    setOtpCode("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);

    const res = await login({ mobile: mobile.trim(), password: password.trim(), role: selectedRole });
    setBusy(false);

    if (!res.ok) {
      if (res.error === "invalid_credentials") {
        setError(t("errorInvalidCredentials") || "Invalid mobile number or password.");
      } else if (res.error === "user_not_found") {
        setError(res.message || "No account found with this mobile number.");
      } else if (res.message) {
        setError(res.message);
      } else {
        setError(t("errorServer") || "Server error. Please try again.");
      }
      return;
    }

    const currentCard = ROLE_CARDS.find((r) => r.role === selectedRole);
    const targetPath = currentCard ? currentCard.dashRoute : dashboardPath(selectedRole);
    navigate(targetPath);
  }

  function handleSendOtp() {
    if (!mobile || mobile.trim().length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }
    setError("");
    setOtpSent(true);
    setOtpSuccessMsg(`OTP sent to +91 ${mobile}. (Demo OTP: 123456)`);
    setOtpCode("123456");
  }

  async function handleOtpSubmit(e) {
    e.preventDefault();
    if (!otpCode || otpCode.trim().length < 4) {
      setError("Please enter the received OTP code.");
      return;
    }
    setError("");
    setBusy(true);

    // In demo flow, verify OTP and log in with the designated role credentials
    const currentCard = ROLE_CARDS.find((r) => r.role === selectedRole) || ROLE_CARDS[0];
    const res = await login({
      mobile: mobile.trim(),
      password: currentCard.defaultPass,
      role: selectedRole,
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.message || "OTP verification failed. Please try again.");
      return;
    }

    const targetPath = currentCard.dashRoute;
    navigate(targetPath);
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setForgotError("");
    if (!forgotForm.mobile || forgotForm.mobile.trim().length < 10) {
      setForgotError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!forgotForm.newPassword || forgotForm.newPassword.length < 6) {
      setForgotError("New password must be at least 6 characters.");
      return;
    }
    if (forgotForm.newPassword !== forgotForm.confirmPassword) {
      setForgotError("Passwords do not match.");
      return;
    }

    setForgotBusy(true);
    const res = await resetPassword({
      mobile: forgotForm.mobile.trim(),
      newPassword: forgotForm.newPassword,
    });
    setForgotBusy(false);

    if (!res.ok) {
      setForgotError(res.message || "Could not reset password. Please check your mobile number.");
      return;
    }

    setForgotSuccess(true);
    setTimeout(() => {
      setForgotMode(false);
      setForgotSuccess(false);
      setPassword(forgotForm.newPassword);
    }, 2000);
  }

  const activeCard = ROLE_CARDS.find((r) => r.role === selectedRole) || ROLE_CARDS[0];

  return (
    <section className="page-section" style={{ maxWidth: 1040, margin: "0 auto", padding: "16px" }}>
      {/* Hero Header exactly matching Home.jsx */}
      <div className="hero">
        <h1>{t("homeTitle")}</h1>
        <p>{t("homeSubtitle")}</p>

        <div className="lead-card">
          <p>
            <strong>{t("heroLetsGo")}</strong> — 👉 {t("chooseModule")}
          </p>
        </div>
      </div>

      {/* 4 Large Square Module Cards matching Home.jsx .module-grid */}
      <div className="module-grid" role="tablist" aria-label="Select login role" style={{ marginBottom: "32px" }}>
        {MODULE_CARDS.map((item) => {
          const isActive = item.activeRoles.includes(selectedRole);
          const title = t(item.labelKey);
          const desc = t(item.descKey);
          return (
            <button
              key={item.key}
              id={`role-card-${item.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`module-card ${isActive ? "active" : ""}`}
              onClick={() => handleSelectModule(item)}
            >
              <span className="card-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="card-title">{title}</span>
              <span className="card-desc">{desc}</span>
            </button>
          );
        })}
      </div>

      {/* Main Login Panel for Selected Role */}
      <div className="login-auth-panel">
        {/* Selected Role Header */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px", borderBottom: "1px solid #e5e7eb", paddingBottom: "14px" }}>
          <span style={{ fontSize: "2.2rem" }} aria-hidden="true">
            {activeCard.icon}
          </span>
          <div>
            <h2 style={{ fontSize: "1.3rem", margin: 0, color: "var(--color-primary-dark)", fontWeight: 700 }}>
              {(selectedRole === "consumer" || selectedRole === "retailer")
                ? "Consumer & Retailer Login"
                : `${activeCard.label} Login`}
            </h2>
            <span style={{ fontSize: "0.85rem", color: "var(--color-text-light)" }}>
              {(selectedRole === "consumer" || selectedRole === "retailer")
                ? "Access Consumer & Retailer portal services"
                : `Access ${activeCard.label} features & portal services`}
            </span>
          </div>
        </div>

        {/* Quick Mode Switcher for Consumer + Retailer */}
        {(selectedRole === "consumer" || selectedRole === "retailer") && (
          <div style={{ display: "flex", gap: "8px", marginBottom: "14px", background: "#f8fafc", padding: "6px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
            <button
              type="button"
              id="switch-consumer-role"
              onClick={() => handleSelectRole(ROLE_CARDS.find((r) => r.role === "consumer"))}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "6px",
                border: selectedRole === "consumer" ? "2px solid #16a34a" : "1px solid #e2e8f0",
                background: selectedRole === "consumer" ? "#dcfce7" : "#ffffff",
                color: selectedRole === "consumer" ? "#166534" : "#475569",
                fontWeight: selectedRole === "consumer" ? 700 : 500,
                fontSize: "0.85rem",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              🛒 Consumer (1–10 kg limits)
            </button>
            <button
              type="button"
              id="switch-retailer-role"
              onClick={() => handleSelectRole(ROLE_CARDS.find((r) => r.role === "retailer"))}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "6px",
                border: selectedRole === "retailer" ? "2px solid #d97706" : "1px solid #e2e8f0",
                background: selectedRole === "retailer" ? "#fef3c7" : "#ffffff",
                color: selectedRole === "retailer" ? "#92400e" : "#475569",
                fontWeight: selectedRole === "retailer" ? 700 : 500,
                fontSize: "0.85rem",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              🏪 Retailer / Kirana (10–100 kg limits)
            </button>
          </div>
        )}

        {/* Demo Preset Info Box */}
        <div className="demo-credentials-badge">
          <div>
            <strong>⚡ Demo Preset:</strong> Phone: <code>8825326369</code> | Pass: <code>{activeCard.defaultPass}</code>
          </div>
          <button
            type="button"
            onClick={() => {
              setMobile(DEFAULT_PHONE);
              setPassword(activeCard.defaultPass);
            }}
            style={{
              background: "transparent",
              border: "none",
              color: "#166534",
              fontWeight: 700,
              fontSize: "0.8rem",
              cursor: "pointer",
              textDecoration: "underline",
            }}
          >
            Reset Preset
          </button>
        </div>

        {/* Auth Method Tabs (Password vs OTP) */}
        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            id="tab-password-login"
            className={`auth-tab-btn ${loginMethod === "password" ? "active" : ""}`}
            onClick={() => {
              setLoginMethod("password");
              setError("");
            }}
          >
            <span>🔐</span> Password Login
          </button>
          <button
            type="button"
            id="tab-otp-login"
            className={`auth-tab-btn ${loginMethod === "otp" ? "active" : ""}`}
            onClick={() => {
              setLoginMethod("otp");
              setError("");
            }}
          >
            <span>📱</span> OTP Login
          </button>
        </div>

        {error && <div className="form-error" style={{ marginBottom: "16px" }}>{error}</div>}

        {/* Mode 1: Password Login Form */}
        {loginMethod === "password" && !forgotMode && (
          <form className="auth-form" onSubmit={handleSubmit} style={{ marginTop: 0 }}>
            <label className="field">
              <span className="field-label">{t("mobileLabel") || "Mobile Phone Number"}</span>
              <input
                id="mobile-input"
                type="tel"
                inputMode="numeric"
                className="field-input"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                required
              />
            </label>

            <label className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="field-label">{t("passwordLabel") || "Password"}</span>
                <button
                  type="button"
                  onClick={() => setForgotMode(true)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--color-primary-dark)",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <div style={{ position: "relative" }}>
                <input
                  id="password-input"
                  type={showPassword ? "text" : "password"}
                  className="field-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  style={{ paddingRight: "45px" }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    fontSize: "1.1rem",
                    color: "var(--color-text-light)",
                  }}
                >
                  {showPassword ? "🙈" : "👁️"}
                </button>
              </div>
            </label>

            <button
              id="login-submit-btn"
              type="submit"
              className="btn btn-primary btn-large auth-submit"
              disabled={busy}
            >
              {busy ? (t("submitting") || "Signing in...") : `Sign In as ${activeCard.label}`}
            </button>
          </form>
        )}

        {/* Mode 2: OTP Login Form */}
        {loginMethod === "otp" && !forgotMode && (
          <form className="auth-form" onSubmit={handleOtpSubmit} style={{ marginTop: 0 }}>
            <label className="field">
              <span className="field-label">{t("mobileLabel") || "Mobile Phone Number"}</span>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  id="otp-mobile-input"
                  type="tel"
                  inputMode="numeric"
                  className="field-input"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  required
                />
                <button
                  id="send-otp-btn"
                  type="button"
                  className="btn btn-outline"
                  onClick={handleSendOtp}
                  style={{ whiteSpace: "nowrap", minHeight: "52px" }}
                >
                  {otpSent ? "Resend OTP" : "Send OTP"}
                </button>
              </div>
            </label>

            {otpSuccessMsg && (
              <div className="form-ok" style={{ margin: "4px 0 12px", fontSize: "0.9rem" }}>
                ✅ {otpSuccessMsg}
              </div>
            )}

            {otpSent && (
              <label className="field">
                <span className="field-label">Enter 6-Digit OTP Code</span>
                <input
                  id="otp-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="field-input"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="e.g. 123456"
                  required
                  style={{ letterSpacing: "4px", fontSize: "1.2rem", fontWeight: 700, textAlign: "center" }}
                />
              </label>
            )}

            <button
              id="otp-login-submit-btn"
              type="submit"
              className="btn btn-primary btn-large auth-submit"
              disabled={busy || !otpSent}
            >
              {busy ? "Verifying..." : `Verify & Sign In as ${activeCard.label}`}
            </button>
          </form>
        )}

        {/* Mode 3: Forgot Password Form */}
        {forgotMode && (
          <form className="auth-form" onSubmit={handleForgotSubmit} style={{ marginTop: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <h3 style={{ margin: 0, fontSize: "1.1rem" }}>🔑 Reset Password</h3>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotError("");
                }}
                style={{ background: "none", border: "none", color: "var(--color-primary-dark)", cursor: "pointer", fontWeight: 600 }}
              >
                ← Back to Login
              </button>
            </div>

            {forgotError && <div className="form-error">{forgotError}</div>}
            {forgotSuccess && <div className="form-ok">✅ Password reset successfully! Redirecting...</div>}

            <label className="field">
              <span className="field-label">Registered Mobile Number</span>
              <input
                type="tel"
                className="field-input"
                value={forgotForm.mobile}
                onChange={(e) => setForgotForm({ ...forgotForm, mobile: e.target.value })}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">New Password</span>
              <input
                type="password"
                className="field-input"
                value={forgotForm.newPassword}
                onChange={(e) => setForgotForm({ ...forgotForm, newPassword: e.target.value })}
                placeholder="At least 6 characters"
                required
              />
            </label>

            <label className="field">
              <span className="field-label">Confirm New Password</span>
              <input
                type="password"
                className="field-input"
                value={forgotForm.confirmPassword}
                onChange={(e) => setForgotForm({ ...forgotForm, confirmPassword: e.target.value })}
                placeholder="Repeat password"
                required
              />
            </label>

            <button type="submit" className="btn btn-primary btn-large auth-submit" disabled={forgotBusy || forgotSuccess}>
              {forgotBusy ? "Resetting..." : "Save New Password"}
            </button>
          </form>
        )}

        {/* Registration & Navigation Links */}
        <div style={{ borderTop: "1px solid #e5e7eb", marginTop: "24px", paddingTop: "16px", textAlign: "center" }}>
          <p className="auth-switch" style={{ margin: "0 0 10px 0" }}>
            Don't have an account yet?{" "}
            <Link
              id="register-role-link"
              to={`/register?module=${selectedRole}`}
              className="link"
              style={{ fontWeight: 700 }}
            >
              Register as {activeCard.label} →
            </Link>
          </p>

          <div style={{ display: "flex", gap: "16px", justifyContent: "center", flexWrap: "wrap", marginTop: "12px" }}>
            <Link to="/" className="back-link" style={{ marginTop: 0 }}>
              <span aria-hidden="true">🏠</span> Back to Home
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
