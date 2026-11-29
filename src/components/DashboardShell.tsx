import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Info,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { StaffUser } from '../types';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

interface DashboardFeedbackValue {
  notify: (message: string, tone?: ToastTone) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const DashboardFeedbackContext = createContext<DashboardFeedbackValue>({
  notify: () => {},
  confirm: async () => true,
});

export function useDashboardFeedback() {
  return useContext(DashboardFeedbackContext);
}

export function DashboardFeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (val: boolean) => void;
  } | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const handleConfirmDecision = (result: boolean) => {
    if (confirmState) {
      confirmState.resolve(result);
      setConfirmState(null);
    }
  };

  return (
    <DashboardFeedbackContext.Provider value={{ notify, confirm }}>
      {children}

      {/* Toast stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-[90] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        {toasts.map((t) => {
          const styles =
            t.tone === 'success'
              ? 'border-[#539E6B]/45 bg-[#131F17] text-[#C6E8D0]'
              : t.tone === 'error'
                ? 'border-[#C95C4C]/45 bg-[#231412] text-[#F5C6BE]'
                : t.tone === 'warning'
                  ? 'border-[#C27832]/50 bg-[#221A11] text-[#F0D3AE]'
                  : 'border-[#332E29] bg-[#1A1714] text-[#F3ECE1]';
          const Icon =
            t.tone === 'success'
              ? CheckCircle2
              : t.tone === 'error' || t.tone === 'warning'
                ? AlertTriangle
                : Info;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-lg border shadow-xl text-sm ${styles}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirmation Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-[#2C2824] bg-[#161412] p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                  confirmState.opts.tone === 'danger'
                    ? 'bg-[#C95C4C]/15 text-[#E57D6D]'
                    : 'bg-[#C27832]/15 text-[#E2B072]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-serif text-lg text-[#F7F3EC]">{confirmState.opts.title}</h3>
                <p className="text-sm text-[#A59D92] mt-1 leading-relaxed">
                  {confirmState.opts.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#25221E]">
              <button
                type="button"
                onClick={() => handleConfirmDecision(false)}
                className="px-4 py-2 rounded-lg border border-[#302B26] text-xs font-medium text-[#CEC7BC] hover:bg-[#1F1C19]"
              >
                {confirmState.opts.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDecision(true)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                  confirmState.opts.tone === 'danger'
                    ? 'bg-[#B94638] hover:bg-[#CC5142] text-white'
                    : 'bg-[#C27832] hover:bg-[#D58B43] text-[#11100E]'
                }`}
              >
                {confirmState.opts.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardFeedbackContext.Provider>
  );
}

export interface SidebarNavItem {
  id: string;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

export const ROLE_DISPLAY_NAMES: Record<string, string> = {
  OWNER: 'Restaurant Owner',
  MANAGER: 'Restaurant Manager',
  CHEF: 'Kitchen Staff',
  WAITER: 'Waiter / Service Staff',
  INVENTORY_STAFF: 'Inventory Staff',
  CASHIER: 'Billing & Cashier',
  CUSTOMER: 'Customer',
};

interface DashboardShellProps {
  portalLabel: string;
  portalSubtitle: string;
  navItems: SidebarNavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  user: StaffUser;
  onLogout: () => void;
  wsConnected: boolean;
  switchPortalLink?: { to: string; label: string };
  topBarRight?: React.ReactNode;
  children: React.ReactNode;
}

export function DashboardShell({
  portalLabel,
  portalSubtitle,
  navItems,
  activeTab,
  onSelectTab,
  user,
  onLogout,
  wsConnected,
  switchPortalLink,
  topBarRight,
  children,
}: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close mobile drawer on route/tab selection
  const selectTab = (id: string) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const groups = Array.from(new Set(navItems.map((n) => n.group)));
  const activeItem = navItems.find((n) => n.id === activeTab);

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#13110F] border-r border-[#24201C] text-[#F4EFE6]">
      {/* Brand header */}
      <div className="h-16 px-5 border-b border-[#24201C] flex items-center justify-between shrink-0">
        <div className="min-w-0">
          <div className="font-serif text-base text-[#F7F3EC] tracking-tight truncate">
            Venkatgiri
          </div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-[#C27832] truncate">
            {portalLabel}
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-[#9B9388] hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((grp) => (
          <div key={grp} className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7D756A]">
              {grp}
            </div>
            {navItems
              .filter((item) => item.group === grp)
              .map((item) => {
                const Icon = item.icon;
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors ${
                      active
                        ? 'bg-[#C27832] text-[#11100E] font-semibold'
                        : 'text-[#B8B0A4] hover:bg-[#1C1916] hover:text-[#F7F3EC]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span
                        className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          active
                            ? 'bg-[#11100E]/20 text-[#11100E]'
                            : 'bg-[#26221D] text-[#E2B072]'
                        }`}
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        ))}
      </nav>

      {/* Bottom user & links */}
      <div className="p-3 border-t border-[#24201C] space-y-2 shrink-0 bg-[#100E0C]">
        {switchPortalLink && (
          <Link
            to={switchPortalLink.to}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#1A1714] border border-[#2C2722] text-xs text-[#E2B072] hover:bg-[#231F1B]"
          >
            <span>{switchPortalLink.label}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        )}
        <Link
          to="/"
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-[#A59D92] hover:text-[#F4EFE6] hover:bg-[#1A1714]"
        >
          <span>Customer Website</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
        <div className="pt-2 border-t border-[#221E1A] flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F4EFE6] truncate">{user.displayName}</div>
            <div className="text-[11px] text-[#8E867B] truncate">
              {ROLE_DISPLAY_NAMES[user.role] || user.role}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="p-2 rounded-lg text-[#9B9388] hover:text-[#F4EFE6] hover:bg-[#1E1B18]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0D0C0B] text-[#F5F2EB] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarBody}</aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-68 max-w-[85vw] h-full">{sidebarBody}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#13110F]/95 backdrop-blur-md border-b border-[#24201C] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#2C2824] text-[#D7D0C5] hover:bg-[#1D1A17]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#8E867B]">
                <span className="hidden sm:inline">{portalSubtitle}</span>
                <span className="hidden sm:inline text-[#4B453E]">/</span>
                <span className="text-[#F5F2EB] font-medium truncate">
                  {activeItem?.label || portalLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {topBarRight}
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#A59D92]">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-[#539E6B]' : 'bg-[#C27832]'
                }`}
              />
              <span>{wsConnected ? 'Live sync' : 'Reconnecting'}</span>
            </div>
            <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[#C8C0B4] border-l border-[#26221E] pl-3">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C27832]" />
              <span>{ROLE_DISPLAY_NAMES[user.role] || user.role}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
