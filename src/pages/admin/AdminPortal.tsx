import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CalendarClock,
  ChefHat,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  MessageSquare,
  Package,
  QrCode,
  ShieldCheck,
  TrendingUp,
  UserCog,
  Users,
  Utensils,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CredentialAuthCard } from '../../components/CredentialAuthCard';
import {
  DashboardFeedbackProvider,
  DashboardShell,
  ROLE_DISPLAY_NAMES,
  SidebarNavItem,
} from '../../components/DashboardShell';
import { AdminKdsPanel, AdminOverviewPanel } from './AdminOverviewAndKds';
import { AdminFloorWaiterPanel, AdminTablesQrPanel } from './AdminFloorTablesQr';
import { AdminBillingPanel, AdminInventoryPanel, AdminMenuPanel } from './AdminBillingInventoryMenu';
import {
  AdminBusinessVerificationPanel,
  AdminFeedbackCouponsPanel,
  AdminReservationsPanel,
  AdminStaffPanel,
} from './AdminOperationsAndVerification';
import { AdminCustomersPanel, AdminOrdersPanel } from './AdminOrdersAndCustomers';
import { AdminReportsPanel } from './AdminReportsAndExpenses';

type AdminTabId =
  | 'overview'
  | 'reports'
  | 'orders'
  | 'kds'
  | 'floor'
  | 'tables'
  | 'reservations'
  | 'menu'
  | 'inventory'
  | 'billing'
  | 'customers'
  | 'staff'
  | 'feedback'
  | 'verification';

const MANAGEMENT_ROLES = ['OWNER', 'MANAGER'];
const STAFF_PORTAL_ROLES = ['CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER'];

function AdminPortalInner() {
  const { dbUser, authLoading, signOutUser, wsConnected } = useApp();
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');

  const navItems = useMemo<SidebarNavItem[]>(() => {
    const role = dbUser?.role || 'CUSTOMER';
    const items: SidebarNavItem[] = [
      { id: 'overview', label: 'Dashboard Overview', group: 'Analytics', icon: LayoutDashboard },
      { id: 'reports', label: 'Sales & Profit Reports', group: 'Analytics', icon: TrendingUp },
      { id: 'orders', label: 'Order Management', group: 'Operations', icon: ClipboardList },
      { id: 'kds', label: 'Kitchen Display (KDS)', group: 'Operations', icon: ChefHat },
      { id: 'floor', label: 'Floor & Service Desk', group: 'Operations', icon: Utensils },
      { id: 'tables', label: 'Tables & QR Codes', group: 'Operations', icon: QrCode },
      { id: 'reservations', label: 'Reservations', group: 'Operations', icon: CalendarClock },
      { id: 'menu', label: 'Menu & Categories', group: 'Catalog & Stock', icon: BookOpen },
      { id: 'inventory', label: 'Inventory & Stock', group: 'Catalog & Stock', icon: Package },
      { id: 'billing', label: 'Billing, GST & Payments', group: 'Finance & Guests', icon: CreditCard },
      { id: 'customers', label: 'Customer Directory', group: 'Finance & Guests', icon: Users },
      { id: 'feedback', label: 'Reviews & Coupons', group: 'Finance & Guests', icon: MessageSquare },
      { id: 'staff', label: 'Staff & Permissions', group: 'Administration', icon: UserCog },
      { id: 'verification', label: 'Restaurant Settings', group: 'Administration', icon: ShieldCheck },
    ];
    if (role !== 'OWNER') {
      // Managers see all operational/analytics modules; settings & staff show read-only notice on backend/UI
      return items;
    }
    return items;
  }, [dbUser?.role]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center text-sm">
        Verifying restaurant administration credentials...
      </div>
    );
  }

  if (!dbUser) {
    return <CredentialAuthCard portal="admin" />;
  }

  // Non-management staff are cleanly routed to the dedicated Staff Dashboard
  if (!MANAGEMENT_ROLES.includes(dbUser.role)) {
    const isStaffMember = STAFF_PORTAL_ROLES.includes(dbUser.role);
    return (
      <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full p-8 bg-[#161412] border border-[#2C2722] rounded-xl text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold">
            {isStaffMember ? 'Redirect to Staff Workspace' : 'Management Access Required'}
          </h1>
          <p className="text-xs text-[#9C9186] leading-relaxed">
            Signed in as <strong className="text-white">{dbUser.email}</strong> (Role:{' '}
            <span className="text-[#E2B072]">{ROLE_DISPLAY_NAMES[dbUser.role] || dbUser.role}</span>).
            {isStaffMember
              ? ' Financial reports, staff administration, and business settings are restricted to Restaurant Owners and Managers. Use the dedicated Staff Portal for your shift duties.'
              : ' Please ask the Restaurant Owner to assign your staff role.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {isStaffMember && (
              <Link
                to="/staff"
                className="px-5 py-2.5 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg hover:bg-[#D58B43]"
              >
                Open Staff Dashboard
              </Link>
            )}
            <Link
              to="/"
              className="px-4 py-2.5 text-xs bg-[#1E1B18] border border-[#302B26] text-white rounded-lg"
            >
              Return Home
            </Link>
            <button
              type="button"
              onClick={signOutUser}
              className="px-4 py-2.5 text-xs border border-[#332E29] text-[#BFB5A8] rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <DashboardShell
      portalLabel="Admin Console"
      portalSubtitle="Venkatgiri Admin"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={(id) => setActiveTab(id as AdminTabId)}
      user={dbUser}
      onLogout={signOutUser}
      wsConnected={wsConnected}
      switchPortalLink={{ to: '/staff', label: 'Switch to Staff Portal' }}
    >
      {activeTab === 'overview' && <AdminOverviewPanel />}
      {activeTab === 'reports' && <AdminReportsPanel />}
      {activeTab === 'orders' && <AdminOrdersPanel />}
      {activeTab === 'kds' && <AdminKdsPanel />}
      {activeTab === 'floor' && <AdminFloorWaiterPanel />}
      {activeTab === 'tables' && <AdminTablesQrPanel />}
      {activeTab === 'reservations' && <AdminReservationsPanel />}
      {activeTab === 'menu' && <AdminMenuPanel />}
      {activeTab === 'inventory' && <AdminInventoryPanel />}
      {activeTab === 'billing' && <AdminBillingPanel />}
      {activeTab === 'customers' && <AdminCustomersPanel />}
      {activeTab === 'staff' && <AdminStaffPanel />}
      {activeTab === 'feedback' && <AdminFeedbackCouponsPanel />}
      {activeTab === 'verification' && <AdminBusinessVerificationPanel />}
    </DashboardShell>
  );
}

export const AdminPortal: React.FC = () => (
  <DashboardFeedbackProvider>
    <AdminPortalInner />
  </DashboardFeedbackProvider>
);
