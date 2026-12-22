import React, { useEffect, useRef, useState } from "react";
import { colors, typography, radii, shadows, surfaceAccent, SurfaceKind } from "../../design-system/tokens";
import { Button } from "../../design-system/Button";
import { Icons } from "../../design-system/Icons";
import { HeaderLights, SeasonGreeting } from "../seasonal/Christmas";
import { ProfileMenu } from "../common/ProfileMenu";
import { ContextSwitcher } from "../common/ContextSwitcher";
import { NotificationBell } from "../modules/NotificationCenterBell";
import { isFeatureEnabled, isViewEnabled } from "../../config/modules";
import type { ModuleViewKey, UserPersona } from "./AppSidebar";
import {
  EXPERIENCE_META,
  ExperienceContext,
  UserContextTuple,
} from "../../domain/orgCore";

interface BreadcrumbAncestor {
  label: string;
  historyIndex: number;
}

interface AppHeaderProps {
  breadcrumb: string;
  breadcrumbAncestors?: BreadcrumbAncestor[];
  onGoBack?: () => void;
  onSelectBreadcrumbAncestor?: (historyIndex: number) => void;
  apiOnline: boolean;
  persona?: UserPersona;
  onSelectPersona?: (persona: UserPersona) => void;
  availableContexts?: UserContextTuple[];
  activeContext?: UserContextTuple;
  onSelectContext?: (contextId: string) => void;
  onOpenCommandPalette: () => void;
  onOpenOmniAgent: () => void;
  onQuickAction?: (action: string) => void;
  onOpenPayslip?: () => void;
  isSandbox?: boolean;
  onToggleSandbox?: () => void;
  locale?: "en" | "fr";
  onToggleLocale?: () => void;
  user?: { name: string; email: string; role: string; avatarText: string };
  photoUrl?: string | null;
  onUploadPhoto?: (file: File) => Promise<string | null>;
  onRemovePhoto?: () => void;
  onNavigate?: (view: ModuleViewKey) => void;
  onSignOut?: () => void;
  isFollowPromptActive?: boolean;
  onToggleFollowPrompt?: () => void;
  onOpenFollowPromptDrawer?: () => void;
  onOpenMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
  mobileMenuButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  breadcrumb,
  breadcrumbAncestors = [],
  onGoBack,
  onSelectBreadcrumbAncestor,
  apiOnline,
  persona,
  onSelectPersona,
  availableContexts = [],
  activeContext,
  onSelectContext,
  onOpenCommandPalette,
  onOpenOmniAgent,
  onQuickAction,
  onOpenPayslip,
  isSandbox = false,
  onToggleSandbox,
  locale = "en",
  onToggleLocale,
  user,
  photoUrl,
  onUploadPhoto,
  onRemovePhoto,
  onNavigate,
  onSignOut,
  isFollowPromptActive = true,
  onToggleFollowPrompt,
  onOpenFollowPromptDrawer,
  onOpenMobileMenu,
  isMobileMenuOpen = false,
  mobileMenuButtonRef,
}) => {
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const quickMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showQuickMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (quickMenuRef.current && !quickMenuRef.current.contains(e.target as Node)) {
        setShowQuickMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowQuickMenu(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [showQuickMenu]);

  const currentSandbox = isSandbox;
  const currentLocale = locale;

  const surfaceKind: SurfaceKind =
    persona === "employee" ? "ess" : persona === "line_manager" ? "manager" : "hr";

  const activeExperience: ExperienceContext =
    activeContext?.experience ?? (persona === "employee" ? "ESS" : persona === "line_manager" ? "MSS" : "HRMS");
  const expMeta = EXPERIENCE_META[activeExperience];
  const headerAccentBorder =
    activeExperience === "ESS"
      ? "none"
      : activeExperience === "MSS"
      ? `3px solid ${colors.indigoAction}`
      : `3px solid ${colors.textPrimary}`;

  const searchPlaceholder =
    activeExperience === "ESS"
      ? "Search my records (Leave, Goals, Skills)..."
      : activeExperience === "MSS"
      ? "Search my team..."
      : "Search employees, policies, cycles...";

  return (
    <>
      <style>{`
        .sc-header button:focus-visible,
        .sc-header a:focus-visible {
          outline: 2px solid ${colors.borderFocus};
          outline-offset: 2px;
        }
        .sc-mobile-menu-btn {
          display: none;
          align-items: center;
          justify-content: center;
          width: 36px;
          height: 36px;
          border: 1px solid ${colors.border};
          border-radius: ${radii.md};
          background-color: ${colors.surface};
          color: ${colors.textPrimary};
          cursor: pointer;
          flex-shrink: 0;
        }
        .sc-mobile-menu-btn:hover {
          background-color: ${colors.surfaceSubtle};
          border-color: ${colors.borderStrong};
        }
        @media (max-width: 1023px) {
          .sc-mobile-menu-btn {
            display: inline-flex;
          }
        }
        @media (max-width: 639px) {
          .sc-header {
            padding: 0.55rem 0.75rem !important;
            gap: 0.5rem !important;
          }
        }
      `}</style>
      <header
        className="sc-header"
        data-surface={surfaceKind}
        style={{
          backgroundColor: colors.surface,
          borderBottom: `1px solid ${colors.border}`,
          borderLeft: headerAccentBorder === "none" ? surfaceAccent[surfaceKind] : headerAccentBorder,
          padding: "0.6rem 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.65rem 1rem",
          position: "sticky",
          top: 0,
          zIndex: 20,
        }}
      >
        {/* Left: Mobile Menu Trigger, Experience Context & Breadcrumb */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            minWidth: 0,
            flexShrink: 1,
          }}
        >
          {onOpenMobileMenu && (
            <button
              ref={mobileMenuButtonRef}
              type="button"
              className="sc-mobile-menu-btn"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              aria-expanded={isMobileMenuOpen}
              aria-controls="sc-mobile-nav-drawer"
              title="Open navigation menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          )}
          <span
            style={{
              fontSize: typography.sizes.xs,
              fontWeight: 700,
              padding: "0.15rem 0.5rem",
              borderRadius: radii.sm,
              backgroundColor: colors.indigoSubtle,
              color: colors.indigoPrimary,
              border: `1px solid ${colors.indigoBorder}`,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {expMeta.shortLabel}
          </span>
          {breadcrumbAncestors.length > 0 && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              aria-label="Go back to previous view"
              title="Go back"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem",
                padding: "0.15rem 0.5rem",
                borderRadius: radii.sm,
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.surfaceSubtle,
                color: colors.textPrimary,
                fontSize: typography.sizes.xs,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              <span aria-hidden="true">←</span>
              <span>Back</span>
            </button>
          )}
          <nav
            aria-label="Breadcrumb"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              minWidth: 0,
              overflow: "hidden",
            }}
          >
            {breadcrumbAncestors.map((ancestor, idx) => (
              <React.Fragment key={`${ancestor.label}-${ancestor.historyIndex}-${idx}`}>
                <button
                  type="button"
                  onClick={() => onSelectBreadcrumbAncestor?.(ancestor.historyIndex)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    color: colors.indigoAccent,
                    fontSize: typography.sizes.xs,
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {ancestor.label}
                </button>
                <span aria-hidden="true" style={{ fontSize: typography.sizes.xs, color: colors.borderStrong }}>
                  /
                </span>
              </React.Fragment>
            ))}
            <span
              aria-current="page"
              title={breadcrumb}
              style={{
                fontSize: typography.sizes.sm,
                color: colors.textPrimary,
                fontWeight: 600,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {breadcrumb}
            </span>
          </nav>
        </div>

        {/* Middle: Scoped Omni-Search Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label={`${searchPlaceholder} (⌘K)`}
          style={{
            flex: "1 1 140px",
            maxWidth: "340px",
            minWidth: "120px",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            backgroundColor: colors.surfaceSubtle,
            border: `1px solid ${colors.border}`,
            borderRadius: radii.md,
            padding: "0.42rem 0.75rem",
            cursor: "pointer",
            textAlign: "left",
            transition: "background-color 0.15s ease, border-color 0.15s ease",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = colors.indigoBorder)}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = colors.border)}
        >
          <Icons.Search size={14} color={colors.indigoAction} />
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: typography.sizes.xs,
              color: colors.textMuted,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {searchPlaceholder}
          </span>
          <span
            style={{
              fontSize: typography.sizes.xs,
              fontFamily: typography.fontMono,
              color: colors.indigoAccent,
              backgroundColor: colors.surface,
              border: `1px solid ${colors.indigoBorder}`,
              borderRadius: radii.sm,
              padding: "0.05rem 0.35rem",
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            ⌘K
          </span>
        </button>

        <SeasonGreeting compact />

        {/* Right: Experience Context Switcher & Actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.5rem",
            position: "relative",
            marginLeft: "auto",
          }}
        >
          {activeContext && onSelectContext ? (
            <ContextSwitcher
              contexts={availableContexts}
              activeContext={activeContext}
              onSelectContext={onSelectContext}
            />
          ) : null}

          {/* Unified Dede AI & Assistant Trigger */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new Event("dede:open"))}
            title="Open Dede, the ScoReview AI assistant"
            style={{
              borderColor: colors.indigoBorder,
              backgroundColor: colors.indigoSubtle,
              color: colors.indigoPrimary,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Icons.Sparkles size={14} color={colors.indigoAction} />
              <span style={{ fontWeight: 600 }}>Ask Dede</span>
            </span>
          </Button>

          {/* Bilingual EN/FR Language Switcher — only interactive when handler is wired */}
          {onToggleLocale && (
            <button
              type="button"
              onClick={onToggleLocale}
              aria-label={currentLocale === "en" ? "Switch language to French" : "Switch language to English"}
              title={currentLocale === "en" ? "Switch to French (Français)" : "Passer à l'anglais (English)"}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
                backgroundColor: colors.surfaceSubtle,
                border: `1px solid ${colors.border}`,
                borderRadius: radii.md,
                padding: "0.3rem 0.55rem",
                fontSize: typography.sizes.xs,
                fontWeight: 700,
                cursor: "pointer",
                color: colors.indigoPrimary,
                transition: "background-color 0.12s ease, border-color 0.12s ease",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.borderColor = colors.indigoBorder)}
              onMouseLeave={(e) => (e.currentTarget.style.borderColor = colors.border)}
            >
              <Icons.Globe size={13} color={colors.indigoAction} />
              <span>{currentLocale === "en" ? "EN" : "FR"}</span>
            </button>
          )}

          {/* Environment Status — interactive toggle only when onToggleSandbox is wired; static badge otherwise */}
          {onToggleSandbox ? (
            <button
              type="button"
              onClick={onToggleSandbox}
              aria-label={currentSandbox ? "Sandbox mode active, switch to Live mode" : "Live mode active, switch to Sandbox mode"}
              title={currentSandbox ? "Sandbox mode: safe for testing" : "Live mode"}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
                backgroundColor: currentSandbox ? colors.warningBg : colors.successBg,
                border: `1px solid ${currentSandbox ? colors.warningBorder : colors.successBorder}`,
                borderRadius: radii.md,
                padding: "0.3rem 0.6rem",
                fontSize: typography.sizes.xs,
                fontWeight: 700,
                cursor: "pointer",
                color: currentSandbox ? colors.peachDark : colors.emeraldDark,
                transition: "background-color 0.15s ease, border-color 0.15s ease",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: currentSandbox ? colors.warning : colors.emeraldAccent,
                }}
              />
              <span>{currentSandbox ? "Sandbox" : "Live"}</span>
            </button>
          ) : (
            <span
              title={apiOnline ? "Connected to live API" : "Local / demo session"}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                backgroundColor: currentSandbox ? colors.warningBg : colors.successBg,
                border: `1px solid ${currentSandbox ? colors.warningBorder : colors.successBorder}`,
                borderRadius: radii.md,
                padding: "0.28rem 0.55rem",
                fontSize: typography.sizes.xs,
                fontWeight: 600,
                color: currentSandbox ? colors.peachDark : colors.emeraldDark,
                whiteSpace: "nowrap",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: currentSandbox ? colors.warning : colors.emeraldAccent,
                }}
              />
              <span>{currentSandbox ? "Sandbox" : "Live"}</span>
            </span>
          )}

          {/* Live Context-Aware Notification Centre */}
          <NotificationBell
            onSwitchContextAndNavigate={(ctx, deepLink) => {
              const targetCtx = availableContexts.find((c) => c.experience === ctx);
              if (targetCtx && onSelectContext && activeContext?.experience !== ctx) {
                onSelectContext(targetCtx.contextId);
              }
              if (deepLink.includes("leave")) onNavigate?.(ctx === "ESS" ? "my_leave" : "time_and_leave");
              else if (deepLink.includes("assets")) onNavigate?.("assets");
              else if (deepLink.includes("celebrations")) onNavigate?.(ctx === "MSS" ? "team_celebrations" : "celebrations");
              else if (deepLink.includes("organogram")) onNavigate?.("organogram");
              else if (deepLink.includes("goals")) onNavigate?.("objectives");
              else onNavigate?.(ctx === "ESS" ? "my_performance" : "performance_pms");
            }}
          />

          {/* Quick Action Button with dropdown */}
          <div ref={quickMenuRef} style={{ position: "relative" }}>
            <Button
              variant="primary"
              size="sm"
              aria-haspopup="menu"
              aria-expanded={showQuickMenu}
              aria-label="Create or jump to quick action"
              onClick={() => setShowQuickMenu((prev) => !prev)}
              style={{
                backgroundColor: `var(--season-accent, ${colors.indigoAccent})`,
                borderColor: `var(--season-accent, ${colors.indigoAccent})`,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                <Icons.Plus size={14} />
                <span>Create / Jump</span>
              </span>
            </Button>

            {showQuickMenu && (
              <div
                role="menu"
                aria-label="Quick actions"
                style={{
                  position: "absolute",
                  top: "120%",
                  right: 0,
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.border}`,
                  borderRadius: radii.md,
                  boxShadow: shadows.md,
                  width: "220px",
                  zIndex: 35,
                  padding: "0.35rem 0",
                }}
              >
                {[
                  { label: "View Latest Payslip", action: "payslip", icon: Icons.FileText, highlight: true, feature: "payslip" as const },
                  { label: "New Employee Record", action: "new_employee", icon: Icons.Users, view: "workforce_directory" as const },
                  { label: "New Appraisal Cycle", action: "new_cycle", icon: Icons.Target, view: "performance_pms" as const },
                  { label: "Log Leave Request", action: "request_leave", icon: Icons.Calendar, view: "time_and_leave" as const },
                  { label: "Report IT Ticket", action: "new_ticket", icon: Icons.LifeBuoy, view: "helpdesk" as const },
                ]
                  .filter((item) => {
                    if ("feature" in item && item.feature && !isFeatureEnabled(item.feature)) return false;
                    if ("view" in item && item.view && !isViewEnabled(item.view)) return false;
                    return true;
                  })
                  .map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <button
                        key={item.action}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          if (item.action === "payslip") {
                            onOpenPayslip?.();
                          } else {
                            onQuickAction?.(item.action);
                          }
                          setShowQuickMenu(false);
                        }}
                        style={{
                          width: "100%",
                          padding: "0.55rem 0.85rem",
                          textAlign: "left",
                          backgroundColor: item.highlight ? colors.emeraldSubtle : "transparent",
                          border: "none",
                          fontSize: typography.sizes.xs,
                          color: item.highlight ? colors.emeraldDark : colors.textPrimary,
                          fontWeight: item.highlight ? 600 : 400,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.6rem",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = item.highlight ? colors.emeraldSubtle : colors.surfaceSubtle)}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = item.highlight ? colors.emeraldSubtle : "transparent")}
                      >
                        <ItemIcon size={14} color={item.highlight ? colors.emeraldDark : colors.textMuted} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {user && onUploadPhoto && onRemovePhoto && onNavigate && onSignOut && (
            <ProfileMenu
              user={user}
              persona={persona}
              photoUrl={photoUrl}
              onUploadPhoto={onUploadPhoto}
              onRemovePhoto={onRemovePhoto}
              onNavigate={onNavigate}
              onSignOut={onSignOut}
            />
          )}
        </div>
        <HeaderLights />
      </header>
    </>
  );
};
