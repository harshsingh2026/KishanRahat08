import { useState, useEffect, useRef } from "react";
import RaiseComplaintModal from "./RaiseComplaintModal.jsx";
import CustomerCareModal from "./CustomerCareModal.jsx";
import HelpFaqModal from "./HelpFaqModal.jsx";

const MENU_ITEMS = [
  { id: "complaint", icon: "📢", label: "Raise Complaint" },
  { id: "customer-care", icon: "🎧", label: "Customer Care" },
  { id: "faq", icon: "❓", label: "Help & FAQ" },
];

export default function HelpFloatingButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);
  const [isCustomerCareModalOpen, setIsCustomerCareModalOpen] = useState(false);
  const [isFaqModalOpen, setIsFaqModalOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);

  // Close menu when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setIsOpen(false);
        setShowTooltip(false);
        if (buttonRef.current) {
          buttonRef.current.focus();
        }
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const toggleHelp = (e) => {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
    setShowTooltip(false);
  };

  const handleMenuItemClick = (item) => {
    setIsOpen(false);
    if (item.id === "complaint") {
      setIsComplaintModalOpen(true);
    } else if (item.id === "customer-care") {
      setIsCustomerCareModalOpen(true);
    } else if (item.id === "faq") {
      setIsFaqModalOpen(true);
    }
  };

  return (
    <>
      <div
        ref={containerRef}
        className="kr-help-floating-container"
        onMouseEnter={() => !isOpen && setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
      >
        {/* Tooltip: "Need Help?" */}
        {showTooltip && !isOpen && (
          <div
            role="tooltip"
            id="kr-help-tooltip"
            className="kr-help-tooltip"
            aria-hidden="false"
          >
            <span>Need Help?</span>
            <div className="kr-help-tooltip-arrow" />
          </div>
        )}

        {/* Small Clean Floating Menu */}
        {isOpen && (
          <div
            className="kr-help-menu"
            role="menu"
            aria-label="Help options"
            aria-orientation="vertical"
          >
            {MENU_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                id={`btn-help-menu-${item.id}`}
                className="kr-help-menu-item"
                role="menuitem"
                onClick={() => handleMenuItemClick(item)}
              >
                <span className="kr-help-menu-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="kr-help-menu-label">{item.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Floating Action Button */}
        <button
          ref={buttonRef}
          type="button"
          id="btn-floating-help"
          className={`kr-help-floating-btn ${isOpen ? "active" : ""}`}
          onClick={toggleHelp}
          onFocus={() => !isOpen && setShowTooltip(true)}
          onBlur={() => setShowTooltip(false)}
          aria-label="Need Help? KisanRahat Support"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-describedby={!isOpen && showTooltip ? "kr-help-tooltip" : undefined}
        >
          <span className="kr-help-btn-icon" aria-hidden="true">
            🎧
          </span>
          <span className="kr-help-btn-text">Help</span>
        </button>
      </div>

      {/* Raise Complaint Modal */}
      <RaiseComplaintModal
        isOpen={isComplaintModalOpen}
        onClose={() => setIsComplaintModalOpen(false)}
      />

      {/* Customer Care Modal */}
      <CustomerCareModal
        isOpen={isCustomerCareModalOpen}
        onClose={() => setIsCustomerCareModalOpen(false)}
      />

      {/* Help & FAQ Modal */}
      <HelpFaqModal
        isOpen={isFaqModalOpen}
        onClose={() => setIsFaqModalOpen(false)}
      />
    </>
  );
}
