import React, { useState, useEffect, useRef } from "react";
import { colors, typography, radii } from "../../design-system/tokens";
import { Icons } from "../../design-system/Icons";
import { UserAvatar } from "../common/UserAvatar";
import { SantaHat } from "../seasonal/Christmas";
import { isViewEnabled } from "../../config/modules";
import { resolveViewConfig } from "../../config/viewConfig";

export type ModuleViewKey =
  | "self_service"
  | "command_centre"
  | "reports_analytics"
  | "employee_settings"
  | "workforce_directory"
  | "dashboard"
  | "assets"
  | "performance_pms"
  | "performance_setup"
  | "company_setup"
  | "objectives"
  | "my_profile"
  | "payslips"
  | "document_centre"
  | "my_performance"
  | "my_leave"
  | "skills_marketplace"
  | "admin_nerve_center"
  | "lifecycle_portals"
  | "asset_management"
  | "time_and_leave"
  | "helpdesk"
  | "projects"
  | "governance_import"
  | "approval_workflows"
  | "disciplinary"
  | "policies_handbook"
  | "organogram"
  | "celebrations"
  | "team_celebrations";

export type UserPersona = "hr_director" | "hr_admin" | "line_manager" | "employee";

interface AppSidebarProps {
  currentView: ModuleViewKey;
  onSelectView: (view: ModuleViewKey) => void;
  persona: UserPersona;
  onSelectPersona: (p: UserPersona) => void;
  onOpenDede?: () => void;
  onOpenOmniAgent?: () => void;
  currentUser?: { name: string; email: string; avatarText: string } | null;
  photoUrl?: string | null;
  onSignOut?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  counts: {
    employees: number;
    cycles: number;
    assets: number;
    leaves: number;
    tickets: number;
    projects: number;
  };
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentView,
  onSelectView,
  persona,
  onSelectPersona,
  onOpenDede,
  onOpenOmniAgent,
  currentUser,
  photoUrl,
  onSignOut,
  mobileOpen = false,
  onCloseMobile,
  counts,
}) => {
  // By default, sidebar is auto-hide (unpinned). Users can pin to stop auto-hide.
  const [isPinned, setIsPinned] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("scoreview_sidebar_pinned");
        return stored === "true";
      } catch (e) { }
    }
    return false; // Auto-hide by default!
  });

  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showPersonaMenu, setShowPersonaMenu] = useState(false);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isMobileViewport || !mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => closeButtonRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseMobile?.();
        return;
      }
      if (e.key === "Tab" && asideRef.current) {
        const focusables = Array.from(
          asideRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || !asideRef.current.contains(active) || active === first) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || !asideRef.current.contains(active) || active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isMobileViewport, mobileOpen, onCloseMobile]);

  // On mobile/tablet drawer, always render expanded labels when open.
  // On desktop: when pinned, controlled by manual toggle; when unpinned, auto-hide until hovered.
  const isEffectiveCollapsed = isMobileViewport ? false : (isPinned ? collapsed : !isSidebarHovered);

  const togglePin = (pinnedState?: boolean) => {
    setIsPinned((prev) => {
      const next = pinnedState !== undefined ? pinnedState : !prev;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("scoreview_sidebar_pinned", next ? "true" : "false");
        } catch (e) { }
      }
      if (next) {
        setCollapsed(false);
      }
      return next;
    });
  };

  // Shortcut ⌘[ or Ctrl+[ to toggle sidebar collapse / pin
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "[") {
        e.preventDefault();
        if (!isPinned) {
          togglePin(true);
        } else {
          setCollapsed((prev) => !prev);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPinned]);

  const personaLabels: Record<UserPersona, { title: string; badge: string }> = {
    hr_director: { title: "Executive / HR", badge: "HR" },
    hr_admin: { title: "HR Governance", badge: "HR" },
    line_manager: { title: "My Team", badge: "Team" },
    employee: { title: "My Work", badge: "Self" },
  };

  const getNavSections = (): {
    group: string;
    items: {
      key: ModuleViewKey;
      label: string;
      icon: React.ComponentType<{ size?: number; color?: string }>;
      badge?: string;
      badgeType?: "emerald" | "peach" | "indigo" | "neutral";
    }[];
  }[] => {
    // 1. ESS — EMPLOYEE SELF-SERVICE (/ess) — TC-ARCH-01: No directory route in ESS
    if (persona === "employee") {
      const cfg = resolveViewConfig("employee");
      return [
        {
          group: "MY WORK",
          items: [
            {
              key: "self_service" as ModuleViewKey,
              label: "My Profile & Requests",
              icon: Icons.Users,
            },
            {
              key: "my_leave" as ModuleViewKey,
              label: "My Leave",
              icon: Icons.Calendar,
            },
            ...(cfg.employeeOrgChart
              ? [
                  {
                    key: "organogram" as ModuleViewKey,
                    label: "Org Chart",
                    icon: Icons.GitBranch,
                  },
                ]
              : []),
            {
              key: "celebrations" as ModuleViewKey,
              label: "Celebrations",
              icon: Icons.Cake,
            },
            {
              key: "my_performance" as ModuleViewKey,
              label: "My Performance",
              icon: Icons.Target,
            },
            {
              key: "skills_marketplace" as ModuleViewKey,
              label: "Skills & Internal Gigs",
              icon: Icons.Compass,
            },
            {
              key: "document_centre" as ModuleViewKey,
              label: "My Documents",
              icon: Icons.BookOpen,
            },
            {
              key: "policies_handbook" as ModuleViewKey,
              label: "Policies & Handbooks",
              icon: Icons.BookOpen,
            },
            {
              key: "helpdesk" as ModuleViewKey,
              label: "Support Requests",
              icon: Icons.LifeBuoy,
              badge: counts.tickets > 0 ? `${counts.tickets}` : undefined,
              badgeType: "emerald" as const,
            },
          ],
        },
      ];
    }

    // 2. MSS — MANAGER SELF-SERVICE (/mss) + ESS Secondary Context
    if (persona === "line_manager") {
      return [
        {
          group: "MY TEAM",
          items: [
            {
              key: "workforce_directory" as ModuleViewKey,
              label: "Team Roster",
              icon: Icons.Users,
            },
            {
              key: "team_celebrations" as ModuleViewKey,
              label: "Team Celebrations",
              icon: Icons.Cake,
            },
            {
              key: "time_and_leave" as ModuleViewKey,
              label: "Leave Approvals & Coverage",
              icon: Icons.Calendar,
              badge: counts.leaves > 0 ? `${counts.leaves}` : undefined,
              badgeType: "peach" as const,
            },
            {
              key: "objectives" as ModuleViewKey,
              label: "Team Goals & Alignment",
              icon: Icons.Target,
            },
            {
              key: "performance_pms" as ModuleViewKey,
              label: "Report Reviews",
              icon: Icons.Target,
            },
            {
              key: "skills_marketplace" as ModuleViewKey,
              label: "Team Skills & Heatmap",
              icon: Icons.Compass,
            },
            {
              key: "projects" as ModuleViewKey,
              label: "Team Analytics & Projects",
              icon: Icons.Briefcase,
            },
          ],
        },
        {
          group: "MY WORK",
          items: [
            {
              key: "self_service" as ModuleViewKey,
              label: "My Profile & Requests",
              icon: Icons.Users,
            },
            {
              key: "my_leave" as ModuleViewKey,
              label: "My Leave",
              icon: Icons.Calendar,
            },
            {
              key: "my_performance" as ModuleViewKey,
              label: "My Performance",
              icon: Icons.Target,
            },
            {
              key: "document_centre" as ModuleViewKey,
              label: "My Documents",
              icon: Icons.BookOpen,
            },
          ],
        },
      ];
    }

    // 3. HR ADMIN / HR DIRECTOR (HR CONSOLE)
    return [
      {
        group: "MY WORKSPACE",
        items: [
          {
            key: "self_service" as ModuleViewKey,
            label: "My Self-Service",
            icon: Icons.Users,
          },
          {
            key: "my_performance" as ModuleViewKey,
            label: "My Performance",
            icon: Icons.Target,
          },
          {
            key: "my_leave" as ModuleViewKey,
            label: "My Leave",
            icon: Icons.Calendar,
          },
          {
            key: "document_centre" as ModuleViewKey,
            label: "Document Centre",
            icon: Icons.BookOpen,
          },
        ],
      },
      {
        group: "WORKFORCE INTELLIGENCE",
        items: [
          {
            key: "command_centre" as ModuleViewKey,
            label: "ScoReview Console",
            icon: Icons.CommandCentre,
          },
          {
            key: "reports_analytics" as ModuleViewKey,
            label: "Strategic Reports & AI",
            icon: Icons.BarChart,
          },
          {
            key: "workforce_directory" as ModuleViewKey,
            label: "Workforce Directory",
            icon: Icons.Users,
          },
          {
            key: "projects" as ModuleViewKey,
            label: "Client Engagements",
            icon: Icons.Briefcase,
          },
        ],
      },
      {
        group: "TALENT & CAREER",
        items: [
          {
            key: "performance_pms" as ModuleViewKey,
            label: "Appraisals (PMS)",
            icon: Icons.Target,
          },
          {
            key: "objectives" as ModuleViewKey,
            label: "OKR & BSC Objectives",
            icon: Icons.Target,
          },
          {
            key: "performance_setup" as ModuleViewKey,
            label: "Performance Setup",
            icon: Icons.Settings,
          },
          {
            key: "skills_marketplace" as ModuleViewKey,
            label: "Skills & Internal Gigs",
            icon: Icons.Compass,
          },
        ],
      },
      {
        group: "OPERATIONS & AUTOMATION",
        items: [
          {
            key: "admin_nerve_center" as ModuleViewKey,
            label: "Operations Nerve Center",
            icon: Icons.ShieldCheck,
          },
          {
            key: "lifecycle_portals" as ModuleViewKey,
            label: "Onboarding & Exit",
            icon: Icons.Plane,
          },
        ],
      },
      {
        group: "TIME & ASSETS",
        items: [
          {
            key: "time_and_leave" as ModuleViewKey,
            label: "Leaves & Shifts",
            icon: Icons.Calendar,
            badge: counts.leaves > 0 ? `${counts.leaves}` : undefined,
            badgeType: "peach" as const,
          },
          {
            key: "asset_management" as ModuleViewKey,
            label: "Hardware & Fleet",
            icon: Icons.Laptop,
          },
          {
            key: "helpdesk" as ModuleViewKey,
            label: "IT Helpdesk",
            icon: Icons.LifeBuoy,
            badge: counts.tickets > 0 ? `${counts.tickets}` : undefined,
            badgeType: "emerald" as const,
          },
        ],
      },
      {
        group: "GOVERNANCE & DATA",
        items: [
          {
            key: "employee_settings" as ModuleViewKey,
            label: "Employee Settings",
            icon: Icons.Settings,
          },
          {
            key: "approval_workflows" as ModuleViewKey,
            label: "Approval Workflows",
            icon: Icons.FileCheck,
          },
          { key: "company_setup" as ModuleViewKey, label: "Company Setup", icon: Icons.Settings },
          {
            key: "organogram" as ModuleViewKey,
            label: "Organogram",
            icon: Icons.GitBranch,
          },
          { key: "governance_import" as ModuleViewKey, label: "Data Governance", icon: Icons.ShieldCheck },
          { key: "disciplinary" as ModuleViewKey, label: "Disciplinary Management", icon: Icons.AlertTriangle },
          { key: "policies_handbook" as ModuleViewKey, label: "Policies & Handbooks", icon: Icons.BookOpen },
        ],
      },
    ];
  };

  const navSections = getNavSections();

  // Disabled modules are hidden (not removed); groups left empty disappear with them.
  const visibleNavSections = navSections
    .map((section) => ({ ...section, items: section.items.filter((item) => isViewEnabled(item.key)) }))
    .filter((section) => section.items.length > 0);

  return (
    <div
      className="sc-sidebar-wrapper"
      style={{
        width: isMobileViewport ? "0px" : isPinned ? (collapsed ? "68px" : "240px") : "68px",
        flexShrink: 0,
        position: "relative",
        transition: "width 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      <style>{`
        .sc-sidebar button:focus-visible {
          outline: 2px solid #a5b4fc;
          outline-offset: 2px;
        }
        @media (max-width: 1023px) {
          .sc-sidebar-wrapper {
            width: 0px !important;
          }
        }
      `}</style>
      {isMobileViewport && mobileOpen && (
        <div
          className="sc-sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            zIndex: 45,
          }}
        />
      )}
      <aside
        ref={asideRef}
        id="sc-mobile-nav-drawer"
        className="sc-sidebar"
        role={isMobileViewport ? "dialog" : undefined}
        aria-modal={isMobileViewport && mobileOpen ? true : undefined}
        aria-hidden={isMobileViewport && !mobileOpen ? true : undefined}
        aria-label="Primary navigation"
        onMouseEnter={() => {
          if (!isMobileViewport && !isPinned) setIsSidebarHovered(true);
        }}
        onMouseLeave={() => {
          if (!isMobileViewport && !isPinned) {
            setIsSidebarHovered(false);
            setShowPersonaMenu(false);
          }
        }}
        style={{
          width: isMobileViewport ? "260px" : isEffectiveCollapsed ? "68px" : "240px",
          maxWidth: isMobileViewport ? "85vw" : undefined,
          backgroundColor: `var(--season-rail, ${colors.indigoPrimary})`,
          color: colors.textInverse,
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          height: "100vh",
          position: isMobileViewport ? "fixed" : isPinned ? "sticky" : "fixed",
          left: 0,
          top: 0,
          bottom: 0,
          borderRight: "1px solid rgba(255, 255, 255, 0.08)",
          transition: "width 0.2s cubic-bezier(0.16, 1, 0.3, 1), transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.2s ease",
          transform: isMobileViewport ? (mobileOpen ? "translateX(0)" : "translateX(-100%)") : undefined,
          visibility: isMobileViewport && !mobileOpen ? "hidden" : "visible",
          userSelect: "none",
          zIndex: isMobileViewport ? 50 : 40,
          boxShadow: isMobileViewport
            ? (mobileOpen ? "0 20px 25px -5px rgba(0, 0, 0, 0.5), 4px 0 16px rgba(0, 0, 0, 0.35)" : "none")
            : (!isPinned && isSidebarHovered)
              ? "0 20px 25px -5px rgba(0, 0, 0, 0.5), 4px 0 16px rgba(0, 0, 0, 0.35)"
              : "none",
        }}
      >
        {/* Brand & Organization Header */}
        <div
          style={{
            padding: isEffectiveCollapsed ? "1rem 0.5rem" : "1.1rem 0.85rem",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            flexDirection: isPinned && collapsed && !isMobileViewport ? "column" : "row",
            alignItems: "center",
            justifyContent: isEffectiveCollapsed ? "center" : "space-between",
            gap: isPinned && collapsed && !isMobileViewport ? "0.5rem" : undefined,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", overflow: "hidden" }}>
            <div
              className="xm-mark"
              style={{
                width: "32px",
                height: "32px",
                borderRadius: radii.md,
                backgroundColor: `var(--season-accent, ${colors.indigoAction})`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "13px",
                letterSpacing: "-0.02em",
                color: "#ffffff",
                flexShrink: 0,
                boxShadow: "0 2px 6px rgba(79, 70, 229, 0.35)",
              }}
            >
              SC
              <SantaHat size={24} />
            </div>
            {!isEffectiveCollapsed && (
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span
                  style={{
                    fontSize: typography.sizes.sm,
                    fontWeight: 700,
                    color: "#ffffff",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    letterSpacing: "-0.01em",
                  }}
                >
                  Senrab ConsulTech
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <span
                    style={{
                      width: "5px",
                      height: "5px",
                      borderRadius: "50%",
                      backgroundColor: colors.emeraldAction,
                    }}
                  />
                  <span
                    style={{
                      fontSize: "10px",
                      color: "#cbd5e1",
                      letterSpacing: "0.04em",
                      textTransform: "uppercase",
                    }}
                  >
                    Enterprise 45
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Compact Expand Button when Desktop Sidebar is Pinned & Collapsed */}
          {!isMobileViewport && isPinned && collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar (⌘[)"
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.18)",
                color: "#cbd5e1",
                cursor: "pointer",
                padding: "5px",
                borderRadius: radii.sm,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "color 0.15s ease, background-color 0.15s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = "#ffffff";
                e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.14)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = "#cbd5e1";
                e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
              }}
            >
              <Icons.SidebarExpand size={15} />
            </button>
          )}

          {/* Mobile Close Button or Desktop Pin / Auto-Hide Toggle */}
          {!isEffectiveCollapsed && isMobileViewport ? (
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              title="Close navigation menu"
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.18)",
                color: "#e2e8f0",
                cursor: "pointer",
                padding: "5px 8px",
                borderRadius: radii.sm,
                display: "flex",
                alignItems: "center",
                gap: "0.25rem",
                fontSize: "11px",
                fontWeight: 600,
              }}
            >
              <Icons.X size={14} color="#e2e8f0" />
              <span>Close</span>
            </button>
          ) : !isEffectiveCollapsed && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <button
                type="button"
                onClick={() => togglePin()}
                aria-label={isPinned ? "Disable pinned sidebar and enable auto-hide" : "Pin sidebar open"}
                aria-pressed={isPinned}
                title={
                  isPinned
                    ? "Sidebar is Pinned Open. Click to enable Auto-Hide by default."
                    : "Auto-Hide is Active by default. Click to Pin sidebar open."
                }
                style={{
                  background: isPinned ? "rgba(16, 185, 129, 0.15)" : "rgba(255, 255, 255, 0.08)",
                  border: `1px solid ${isPinned ? colors.emeraldAction : "rgba(255, 255, 255, 0.18)"}`,
                  color: isPinned ? "#6ee7b7" : "#e2e8f0",
                  cursor: "pointer",
                  padding: "4px 8px",
                  borderRadius: radii.sm,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.3rem",
                  fontSize: "10px",
                  fontWeight: 700,
                  transition: "background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease",
                }}
              >
                {isPinned ? <Icons.Pin size={12} color="#6ee7b7" /> : <Icons.PinOff size={12} color="#cbd5e1" />}
                <span>{isPinned ? "Pinned" : "Auto-Hide"}</span>
              </button>

              {isPinned && (
                <button
                  type="button"
                  onClick={() => setCollapsed(!collapsed)}
                  aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                  title={collapsed ? "Expand sidebar (⌘[)" : "Collapse sidebar (⌘[)"}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#cbd5e1",
                    cursor: "pointer",
                    padding: "4px",
                    borderRadius: radii.sm,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "color 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
                  onMouseLeave={(e) => (e.currentTarget.style.color = "#cbd5e1")}
                >
                  {collapsed ? <Icons.SidebarExpand size={15} /> : <Icons.SidebarCollapse size={15} />}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Role / Persona Switcher Bar */}
        {!isEffectiveCollapsed && (
          <div style={{ padding: "0.6rem 0.85rem", borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
              <span style={{ color: "#cbd5e1", fontSize: "10px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Platform Role
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "3px", backgroundColor: "rgba(0, 0, 0, 0.25)", padding: "2px", borderRadius: radii.md }}>
              <button
                type="button"
                onClick={() => {
                  onSelectPersona("employee");
                  onSelectView("self_service");
                }}
                aria-pressed={persona === "employee"}
                title="Switch to Employee self-service"
                style={{
                  padding: "0.3rem 0.2rem",
                  fontSize: "10px",
                  fontWeight: persona === "employee" ? 700 : 500,
                  borderRadius: radii.sm,
                  border: "none",
                  backgroundColor: persona === "employee" ? "#047857" : "transparent",
                  color: persona === "employee" ? "#ffffff" : "#cbd5e1",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                Employee
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectPersona("line_manager");
                }}
                aria-pressed={persona === "line_manager"}
                title="Switch to Supervisor (Line Manager)"
                style={{
                  padding: "0.3rem 0.2rem",
                  fontSize: "10px",
                  fontWeight: persona === "line_manager" ? 700 : 500,
                  borderRadius: radii.sm,
                  border: "none",
                  backgroundColor: persona === "line_manager" ? "#4338ca" : "transparent",
                  color: persona === "line_manager" ? "#ffffff" : "#cbd5e1",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                Supervisor
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectPersona("hr_admin");
                }}
                aria-pressed={persona === "hr_admin" || persona === "hr_director"}
                title="Switch to Admin (HR Administrator)"
                style={{
                  padding: "0.3rem 0.2rem",
                  fontSize: "10px",
                  fontWeight: persona === "hr_admin" || persona === "hr_director" ? 700 : 500,
                  borderRadius: radii.sm,
                  border: "none",
                  backgroundColor: persona === "hr_admin" || persona === "hr_director" ? "#0f5c4d" : "transparent",
                  color: persona === "hr_admin" || persona === "hr_director" ? "#ffffff" : "#cbd5e1",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                Admin
              </button>
            </div>
          </div>
        )}

        {/* Dede AI Assistant Trigger */}
        <div style={{ padding: isEffectiveCollapsed ? "0.6rem 0.4rem 0" : "0.6rem 0.85rem 0" }}>
          <button
            type="button"
            onClick={() => {
              if (isMobileViewport) onCloseMobile?.();
              if (onOpenDede) onOpenDede();
              else if (onOpenOmniAgent) onOpenOmniAgent();
              else window.dispatchEvent(new Event("dede:open"));
            }}
            aria-label="Ask Dede AI (⌘J)"
            style={{
              width: "100%",
              padding: "0.5rem 0.65rem",
              borderRadius: radii.md,
              backgroundColor: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.18)",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: isEffectiveCollapsed ? "center" : "space-between",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: 600,
              transition: "background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease",
            }}
            title="Ask Dede AI (⌘J)"
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.13)";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.32)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
              e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.18)";
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <img
                src="/dede/dede-avatar-light-32.png"
                alt="Dede"
                style={{ width: "18px", height: "18px", borderRadius: "50%", objectFit: "cover", flex: "none" }}
              />
              {!isEffectiveCollapsed && <span>Ask Dede AI</span>}
            </div>
            {!isEffectiveCollapsed && (
              <span style={{ fontSize: "10px", fontFamily: typography.fontMono, padding: "0.1rem 0.35rem", borderRadius: radii.sm, backgroundColor: "rgba(255,255,255,0.14)", color: "#e2e8f0" }}>
                ⌘J
              </span>
            )}
          </button>
        </div>

        {/* Navigation Sections */}
        <nav aria-label="Navigation sections" style={{ flex: 1, padding: isEffectiveCollapsed ? "0.85rem 0.35rem" : "0.85rem", overflowY: "auto" }}>
          {visibleNavSections.map((section, sIdx) => (
            <div key={sIdx} style={{ marginBottom: "1.15rem" }}>
              {!isEffectiveCollapsed && (
                <div
                  style={{
                    fontSize: "10px",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "#94a3b8",
                    padding: "0.25rem 0.5rem 0.35rem",
                    textTransform: "uppercase",
                  }}
                >
                  {section.group}
                </div>
              )}
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {section.items.map((item) => {
                  const isActive = currentView === item.key;
                  const IconComponent = item.icon;
                  const isHovered = hoveredItem === item.key;
                  const accessibleName = item.badge ? `${item.label}, ${item.badge}` : item.label;

                  return (
                    <li key={item.key} style={{ margin: "2px 0", position: "relative" }}>
                      <button
                        type="button"
                        aria-label={accessibleName}
                        aria-current={isActive ? "page" : undefined}
                        title={isEffectiveCollapsed ? (item.badge ? `${item.label} (${item.badge})` : item.label) : undefined}
                        onClick={() => {
                          onSelectView(item.key);
                          if (isMobileViewport) {
                            onCloseMobile?.();
                          } else if (!isPinned) {
                            setIsSidebarHovered(false);
                            setShowPersonaMenu(false);
                          }
                        }}
                        onMouseEnter={() => setHoveredItem(item.key)}
                        onMouseLeave={() => setHoveredItem(null)}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.65rem",
                          padding: isEffectiveCollapsed ? "0.65rem 0" : "0.5rem",
                          justifyContent: isEffectiveCollapsed ? "center" : "space-between",
                          backgroundColor: isActive
                            ? "rgba(79, 70, 229, 0.22)"
                            : isHovered
                              ? "rgba(255, 255, 255, 0.08)"
                              : "transparent",
                          border: "none",
                          borderRadius: radii.md,
                          cursor: "pointer",
                          color: isActive ? "#ffffff" : isHovered ? "#ffffff" : "#cbd5e1",
                          fontWeight: isActive ? 600 : 400,
                          fontSize: typography.sizes.sm,
                          textAlign: "left",
                          transition: "background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease, box-shadow 0.12s ease, opacity 0.12s ease",
                          borderLeft: isActive && !isEffectiveCollapsed ? `3px solid ${colors.indigoAction}` : "3px solid transparent",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0 }}>
                          <IconComponent
                            size={16}
                            color={isActive ? "#a5b4fc" : isHovered ? "#ffffff" : "#cbd5e1"}
                          />
                          {!isEffectiveCollapsed && <span>{item.label}</span>}
                        </div>

                        {!isEffectiveCollapsed && item.badge && (
                          <span
                            style={{
                              fontSize: "10px",
                              padding: "0.1rem 0.45rem",
                              borderRadius: radii.full,
                              fontWeight: 600,
                              fontVariantNumeric: "tabular-nums",
                              backgroundColor:
                                item.badgeType === "emerald"
                                  ? "rgba(16, 185, 129, 0.2)"
                                  : item.badgeType === "peach"
                                    ? "rgba(249, 115, 22, 0.2)"
                                    : item.badgeType === "indigo"
                                      ? "rgba(99, 102, 241, 0.25)"
                                      : "rgba(255, 255, 255, 0.1)",
                              color:
                                item.badgeType === "emerald"
                                  ? "#6ee7b7"
                                  : item.badgeType === "peach"
                                    ? "#fdba74"
                                    : item.badgeType === "indigo"
                                      ? "#c7d2fe"
                                      : "#cbd5e1",
                              border: `1px solid ${item.badgeType === "emerald"
                                  ? "rgba(16, 185, 129, 0.35)"
                                  : item.badgeType === "peach"
                                    ? "rgba(249, 115, 22, 0.35)"
                                    : item.badgeType === "indigo"
                                      ? "rgba(99, 102, 241, 0.35)"
                                      : "rgba(255, 255, 255, 0.15)"
                                }`,
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>

                      {/* Collapsed Tooltip Flyout */}
                      {isEffectiveCollapsed && isHovered && (
                        <div
                          style={{
                            position: "absolute",
                            left: "72px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            backgroundColor: colors.indigoDark,
                            color: "#ffffff",
                            padding: "0.35rem 0.65rem",
                            borderRadius: radii.md,
                            fontSize: "11px",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                            border: "1px solid rgba(255, 255, 255, 0.15)",
                            zIndex: 60,
                            pointerEvents: "none",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.4rem",
                          }}
                        >
                          <span>{item.label}</span>
                          {item.badge && (
                            <span
                              style={{
                                fontSize: "9px",
                                padding: "0.05rem 0.3rem",
                                borderRadius: radii.sm,
                                backgroundColor: "rgba(255,255,255,0.2)",
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User Session Bar */}
        <div
          style={{
            padding: isEffectiveCollapsed ? "0.85rem 0.5rem" : "0.85rem 0.85rem",
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: isEffectiveCollapsed ? "center" : "space-between",
            gap: "0.65rem",
            backgroundColor: "rgba(0, 0, 0, 0.2)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0, flex: 1 }}>
            <UserAvatar name={currentUser?.name || "Paa Kwesi Barnes"} initials={currentUser?.avatarText || "PB"} photoUrl={photoUrl} size={30} />
            {!isEffectiveCollapsed && (
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    fontSize: typography.sizes.xs,
                    fontWeight: 600,
                    color: "#ffffff",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {currentUser?.name || "Paa Kwesi Barnes"}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    color: "#cbd5e1",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {currentUser?.email || "paa.barnes@bscscoreview.com"}
                </span>
              </div>
            )}
          </div>
          {onSignOut && !isEffectiveCollapsed && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign Out / Lock Session"
              style={{
                background: "none",
                border: "none",
                color: "#cbd5e1",
                cursor: "pointer",
                padding: "0.25rem",
                borderRadius: radii.sm,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#f87171")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#cbd5e1")}
            >
              <Icons.LogOut size={14} />
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
