import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  ChefHat,
  ClipboardList,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Package,
  RefreshCw,
  Save,
  Search,
  Send,
  User,
  Utensils,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CredentialAuthCard } from '../../components/CredentialAuthCard';
import {
  DashboardFeedbackProvider,
  DashboardShell,
  ROLE_DISPLAY_NAMES,
  SidebarNavItem,
  useDashboardFeedback,
} from '../../components/DashboardShell';
import { IngredientRecord, StaffUser } from '../../types';
import { AdminKdsPanel } from '../admin/AdminOverviewAndKds';
import { AdminFloorWaiterPanel } from '../admin/AdminFloorTablesQr';
import { AdminInventoryPanel } from '../admin/AdminBillingInventoryMenu';
import { AdminReservationsPanel } from '../admin/AdminOperationsAndVerification';
import { AdminOrdersPanel } from '../admin/AdminOrdersAndCustomers';
import { formatINR } from '../../utils/format';

type StaffTabId =
  | 'workspace'
  | 'orders'
  | 'kds'
  | 'floor'
  | 'reservations'
  | 'menu'
  | 'inventory'
  | 'profile';

type StaffPreviewRole = 'ACTUAL' | 'CHEF' | 'WAITER' | 'INVENTORY_STAFF';

const ALLOWED_STAFF_ROLES: StaffUser['role'][] = [
  'OWNER',
  'MANAGER',
  'CHEF',
  'WAITER',
  'INVENTORY_STAFF',
  'CASHIER',
];

interface StaffSummaryPayload {
  role: string;
  counts: {
    newOrders: number;
    preparingOrders: number;
    readyOrders: number;
    myAssignedOrders: number;
    openServiceRequests: number;
    todayReservations: number;
    availableTables: number;
    occupiedTables: number;
    totalTables: number;
    lowStockCount: number;
  };
  lowStockItems: Array<{
    id: number;
    name: string;
    category: string;
    currentStock: number;
    reorderLevel: number;
    unit: string;
  }>;
  myShifts: Array<{
    id: number;
    shiftDate: string;
    shiftLabel: string;
    startTime: string;
    endTime: string;
    attendanceStatus: string;
    assignedTask: string;
  }>;
}

// ==================== STAFF WORKSPACE OVERVIEW (STRICTLY NON-FINANCIAL) ====================

const StaffWorkspacePanel: React.FC<{
  effectiveRole: string;
  onJump: (tab: StaffTabId) => void;
}> = ({ effectiveRole, onJump }) => {
  const { apiFetch, subscribeWs, dbUser } = useApp();
  const [summary, setSummary] = useState<StaffSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<StaffSummaryPayload>('/api/staff/summary');
      setSummary(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
    return subscribeWs((msg) => {
      if (
        msg.event.startsWith('order:') ||
        msg.event.startsWith('table:') ||
        msg.event.startsWith('service:') ||
        msg.event.startsWith('inventory:')
      ) {
        load();
      }
    });
  }, [load, subscribeWs]);

  if (loading || !summary) {
    return <div className="p-8 text-xs text-[#9C9186]">Loading shift workspace...</div>;
  }

  const c = summary.counts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">
            Welcome, {dbUser?.displayName}
          </h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            {ROLE_DISPLAY_NAMES[effectiveRole] || effectiveRole}
            {dbUser?.assignedSection ? ` · Section: ${dbUser.assignedSection}` : ''} · Live Shift Operations
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3.5 py-2 text-xs font-medium bg-[#1D1A17] border border-[#302B26] text-[#E5DDD2] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Shift Board</span>
        </button>
      </div>

      {/* Operational KPI Strip — Zero Financial Data */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'New Orders', value: String(c.newOrders), sub: `${c.myAssignedOrders} assigned to you`, tone: 'text-[#E2B072]' },
          { label: 'Preparing / Ready', value: `${c.preparingOrders} / ${c.readyOrders}`, sub: 'Live kitchen queue', tone: 'text-[#86D99C]' },
          { label: 'Tables Available', value: `${c.availableTables} / ${c.totalTables}`, sub: `${c.occupiedTables} currently active`, tone: 'text-[#FAF7F2]' },
          { label: "Today's Bookings", value: String(c.todayReservations), sub: `${c.openServiceRequests} waiter call(s)`, tone: 'text-[#FAF7F2]' },
          {
            label: 'Low Stock Alerts',
            value: String(c.lowStockCount),
            sub: 'Ingredients at reorder level',
            tone: c.lowStockCount > 0 ? 'text-[#F09A8A]' : 'text-[#86D99C]',
          },
        ].map((card) => (
          <div key={card.label} className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl space-y-1">
            <p className="text-[11px] text-[#9C9186]">{card.label}</p>
            <p className={`font-mono text-2xl font-semibold tabular-nums ${card.tone}`}>{card.value}</p>
            <p className="text-[11px] text-[#7D7369]">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Role-Specific Quick Launch Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {['CHEF', 'WAITER', 'MANAGER', 'OWNER'].includes(effectiveRole) && (
          <button
            type="button"
            onClick={() => onJump('orders')}
            className="p-5 bg-[#171513] border border-[#2A2622] hover:border-[#C27832] rounded-xl text-left space-y-2 cursor-pointer transition-colors"
          >
            <ClipboardList className="w-5 h-5 text-[#C27832]" />
            <h3 className="font-serif text-lg text-[#FAF7F2]">Orders & Preparation</h3>
            <p className="text-xs text-[#9C9186]">
              View assigned orders, accept incoming tickets, and update dish preparation status.
            </p>
          </button>
        )}
        {['WAITER', 'CASHIER', 'MANAGER', 'OWNER'].includes(effectiveRole) && (
          <button
            type="button"
            onClick={() => onJump('floor')}
            className="p-5 bg-[#171513] border border-[#2A2622] hover:border-[#C27832] rounded-xl text-left space-y-2 cursor-pointer transition-colors"
          >
            <Utensils className="w-5 h-5 text-[#C27832]" />
            <h3 className="font-serif text-lg text-[#FAF7F2]">Tables & Service Calls</h3>
            <p className="text-xs text-[#9C9186]">
              Update dining table availability and respond to guest waiter requests in real time.
            </p>
          </button>
        )}
        <button
          type="button"
          onClick={() => onJump('inventory')}
          className="p-5 bg-[#171513] border border-[#2A2622] hover:border-[#C27832] rounded-xl text-left space-y-2 cursor-pointer transition-colors"
        >
          <Package className="w-5 h-5 text-[#C27832]" />
          <h3 className="font-serif text-lg text-[#FAF7F2]">
            {effectiveRole === 'INVENTORY_STAFF' ? 'Manage Stock & Supplies' : 'Stock Monitor & Alerts'}
          </h3>
          <p className="text-xs text-[#9C9186]">
            {effectiveRole === 'INVENTORY_STAFF'
              ? 'Log stock purchases, wastage, reorder levels, and add new ingredients.'
              : 'Monitor kitchen ingredient availability and report low stock to management.'}
          </p>
        </button>
      </div>

      {/* Low Stock Items & Personal Shifts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl text-[#FAF7F2]">Low Stock Warnings</h3>
            <button
              type="button"
              onClick={() => onJump('inventory')}
              className="text-xs text-[#E2B072] hover:underline cursor-pointer"
            >
              Open Stock →
            </button>
          </div>
          {summary.lowStockItems.length === 0 ? (
            <p className="text-xs text-[#86D99C]">All tracked ingredients are above reorder levels.</p>
          ) : (
            <div className="divide-y divide-[#231F1B] text-xs">
              {summary.lowStockItems.map((item) => (
                <div key={item.id} className="py-2 flex items-center justify-between">
                  <span className="text-[#FAF7F2] font-medium flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F09A8A]" />
                    {item.name}
                  </span>
                  <span className="font-mono text-[#F09A8A] tabular-nums">
                    {item.currentStock} / {item.reorderLevel} {item.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
          <h3 className="font-serif text-xl text-[#FAF7F2]">My Scheduled Shifts</h3>
          {summary.myShifts.length === 0 ? (
            <p className="text-xs text-[#8C8277]">No shifts scheduled for your account yet.</p>
          ) : (
            <div className="divide-y divide-[#231F1B] text-xs">
              {summary.myShifts.map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[#FAF7F2] font-medium">
                      {s.shiftDate} · {s.shiftLabel} ({s.startTime}–{s.endTime})
                    </p>
                    {s.assignedTask && <p className="text-[11px] text-[#9C9186]">{s.assignedTask}</p>}
                  </div>
                  <span className="font-mono text-[11px] text-[#86D99C]">{s.attendanceStatus}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== STAFF MENU AVAILABILITY PANEL ====================

const StaffMenuAvailabilityPanel: React.FC = () => {
  const { categories, menuItems, apiFetch, refreshBootstrap } = useApp();
  const { notify } = useDashboardFeedback();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<number | 'ALL'>('ALL');
  const [busyId, setBusyId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (catFilter !== 'ALL' && item.categoryId !== catFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, catFilter, search]);

  const toggleAvailability = async (id: number, current: boolean, name: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/staff/menu/${id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !current }),
      });
      await refreshBootstrap();
      notify(`${name} marked ${!current ? 'Available' : 'Sold Out'}.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update availability.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Menu Availability</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">
          Check live dish status and mark items Sold Out / Available immediately. Pricing edits remain Owner/Manager only.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
          className="px-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[#8C8277] border-b border-[#2A2622]">
            <tr>
              <th className="py-2 pr-4 font-medium">Dish</th>
              <th className="py-2 pr-4 font-medium">Station</th>
              <th className="py-2 pr-4 font-medium text-right">Menu Price</th>
              <th className="py-2 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
            {filtered.map((item) => (
              <tr key={item.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium text-[#FAF7F2]">{item.name}</p>
                  <p className="text-[11px] text-[#8C8277]">
                    {item.spiceLevel} · {item.prepTimeMins}m prep
                  </p>
                </td>
                <td className="py-2.5 pr-4 font-mono text-[11px] text-[#9C9186]">
                  {item.kitchenStation.replace('_', ' ')}
                </td>
                <td className="py-2.5 pr-4 font-mono text-right tabular-nums text-[#C8C0B4]">
                  {formatINR(item.price)}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => toggleAvailability(item.id, item.isAvailable, item.name)}
                    className={`px-3 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      item.isAvailable
                        ? 'bg-[#1D3222] text-[#8EC582] hover:bg-[#24402B]'
                        : 'bg-[#311B19] text-[#F09A8A] hover:bg-[#402320]'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Sold Out'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ==================== STAFF STOCK MONITOR & LOW-INVENTORY REPORTER ====================

const StaffLowStockMonitorPanel: React.FC = () => {
  const { apiFetch } = useApp();
  const { notify } = useDashboardFeedback();
  const [ingredients, setIngredients] = useState<IngredientRecord[]>([]);
  const [lowStockSummary, setLowStockSummary] = useState<StaffSummaryPayload['lowStockItems']>([]);
  const [ingredientId, setIngredientId] = useState<number>(0);
  const [estimatedRemaining, setEstimatedRemaining] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const sum = await apiFetch<StaffSummaryPayload>('/api/staff/summary');
      setLowStockSummary(sum.lowStockItems || []);
      // Try fetching full ingredient list if role has INVENTORY_ROLES (CHEF/INVENTORY_STAFF/MANAGER/OWNER)
      try {
        const inv = await apiFetch<{ ingredients: IngredientRecord[] }>('/api/admin/inventory');
        setIngredients(inv.ingredients || []);
        if (inv.ingredients?.length > 0 && ingredientId === 0) {
          setIngredientId(inv.ingredients[0].id);
        }
      } catch {
        // Waiter/Cashier uses lowStockItems list cleanly without 403 error noise
        if (sum.lowStockItems?.length > 0 && ingredientId === 0) {
          setIngredientId(sum.lowStockItems[0].id);
        }
      }
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch, ingredientId]);

  useEffect(() => {
    load();
  }, [load]);

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingredientId) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/staff/inventory/report-low-stock', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId,
          estimatedRemaining: estimatedRemaining ? Number(estimatedRemaining) : undefined,
          notes,
        }),
      });
      setEstimatedRemaining('');
      setNotes('');
      notify('Low inventory alert sent to Inventory & Management team.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to send low-stock alert.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectableItems =
    ingredients.length > 0
      ? ingredients.map((i) => ({ id: i.id, name: i.name, unit: i.unit }))
      : lowStockSummary.map((i) => ({ id: i.id, name: i.name, unit: i.unit }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Stock Monitor & Low-Inventory Alerts</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">
          Check current stock levels and immediately flag running-low ingredients for restocking.
        </p>
      </div>

      {/* Report Low Stock Form */}
      <form onSubmit={submitReport} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Report Low Stock to Inventory Team</h3>
        {selectableItems.length === 0 ? (
          <p className="text-xs text-[#9C9186]">All stock items are currently above reorder threshold.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <select
              value={ingredientId}
              onChange={(e) => setIngredientId(Number(e.target.value))}
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            >
              {selectableItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.unit})
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.1"
              value={estimatedRemaining}
              onChange={(e) => setEstimatedRemaining(e.target.value)}
              placeholder="Est. left (optional)"
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
            <input
              type="text"
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Urgency / shift note (e.g. needed before dinner rush)"
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending...' : 'Report Low'}</span>
            </button>
          </div>
        )}
      </form>

      {/* Current Stock Table */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        <h3 className="font-serif text-xl text-[#FAF7F2] mb-3">
          {ingredients.length > 0 ? 'Kitchen Ingredient Stock Levels' : 'Active Low-Stock Alerts'}
        </h3>
        {(ingredients.length > 0 ? ingredients : lowStockSummary).length === 0 ? (
          <p className="text-xs text-[#86D99C]">No low-stock items at this time.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="text-[#8C8277] border-b border-[#2A2622]">
              <tr>
                <th className="py-2 pr-4 font-medium">Ingredient</th>
                <th className="py-2 pr-4 font-medium text-right">Current Stock</th>
                <th className="py-2 pr-4 font-medium text-right">Reorder Level</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
              {(ingredients.length > 0 ? ingredients : lowStockSummary).map((ing) => {
                const low = Number(ing.currentStock) <= Number(ing.reorderLevel);
                return (
                  <tr key={ing.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#FAF7F2]">{ing.name}</td>
                    <td className="py-2.5 pr-4 font-mono text-right tabular-nums">
                      {Number(ing.currentStock).toFixed(2)} {ing.unit}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-right text-[#9C9186] tabular-nums">
                      {Number(ing.reorderLevel).toFixed(2)} {ing.unit}
                    </td>
                    <td className="py-2.5">
                      {low ? (
                        <span className="inline-flex items-center gap-1 text-[#F09A8A] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Low Stock
                        </span>
                      ) : (
                        <span className="text-[#8EC582]">Nominal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

// ==================== STAFF OWN PROFILE PANEL ====================

const StaffProfilePanel: React.FC = () => {
  const { dbUser, apiFetch, refreshUser, changeOwnPassword } = useApp();
  const { notify } = useDashboardFeedback();
  const [displayName, setDisplayName] = useState(dbUser?.displayName || '');
  const [phone, setPhone] = useState(dbUser?.phone || '');
  const [assignedSection, setAssignedSection] = useState(dbUser?.assignedSection || '');
  const [saving, setSaving] = useState(false);

  // Self-service password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);

  useEffect(() => {
    if (dbUser) {
      setDisplayName(dbUser.displayName || '');
      setPhone(dbUser.phone || '');
      setAssignedSection(dbUser.assignedSection || '');
    }
  }, [dbUser]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, phone, assignedSection }),
      });
      await refreshUser();
      notify('Your staff profile has been updated.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('New password must be at least 8 characters long.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('New password and confirmation do not match.', 'error');
      return;
    }
    setChangingPwd(true);
    try {
      await changeOwnPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Your password has been updated.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update password.', 'error');
    } finally {
      setChangingPwd(false);
    }
  };

  if (!dbUser) return null;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">My Staff Profile</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">
          Update your contact details, active floor/kitchen section, and login password. Role permissions are managed by the Restaurant Owner.
        </p>
      </div>

      {dbUser.mustChangePassword && (
        <div className="p-4 bg-[#251B12] border border-[#6E4520] rounded-xl text-xs text-[#F2C98A] flex items-start gap-2.5">
          <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-[#E2B072]" />
          <div>
            <p className="font-semibold">Temporary Password Active</p>
            <p className="text-[#D8B98A] mt-0.5">
              You signed in using a temporary password assigned by the Restaurant Owner. Please update your personal password below.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="p-6 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Full Name</span>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Phone Number</span>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 ..."
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Login Email</span>
            <input
              type="email"
              disabled
              value={dbUser.email}
              className="w-full px-3 py-2 bg-[#12100E] border border-[#25211D] rounded-lg text-[#8C8277]"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Assigned Role</span>
            <input
              type="text"
              disabled
              value={ROLE_DISPLAY_NAMES[dbUser.role] || dbUser.role}
              className="w-full px-3 py-2 bg-[#12100E] border border-[#25211D] rounded-lg text-[#E2B072]"
            />
          </label>
          {dbUser.username && (
            <label className="space-y-1.5">
              <span className="text-[#9C9186]">Assigned Username</span>
              <input
                type="text"
                disabled
                value={`@${dbUser.username}`}
                className="w-full px-3 py-2 bg-[#12100E] border border-[#25211D] rounded-lg text-[#8C8277] font-mono"
              />
            </label>
          )}
          <label className={dbUser.username ? 'space-y-1.5' : 'sm:col-span-2 space-y-1.5'}>
            <span className="text-[#9C9186]">Assigned Kitchen Station / Dining Section</span>
            <input
              type="text"
              value={assignedSection}
              onChange={(e) => setAssignedSection(e.target.value)}
              placeholder="e.g. Main Dining Hall, Tandoor Counter, South Indian Tiffin..."
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 bg-[#C27832] text-[#141210] font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </form>

      <form onSubmit={handlePasswordUpdate} className="p-6 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-xl text-[#FAF7F2]">Change Password</h3>
            <p className="text-[11px] text-[#9C9186]">
              Update your assigned login password. Existing sessions on other devices will be signed out automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            className="text-[#9C9186] hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPwd ? 'Hide' : 'Show'}</span>
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Current Password</span>
            <input
              type={showPwd ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">New Password (min 8)</span>
            <input
              type={showPwd ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Confirm New Password</span>
            <input
              type={showPwd ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={changingPwd}
          className="px-5 py-2.5 bg-[#1D1A17] border border-[#C27832]/50 text-[#E2B072] hover:bg-[#27221D] font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>{changingPwd ? 'Updating Password...' : 'Update Password'}</span>
        </button>
      </form>
    </div>
  );
};

// ==================== MAIN STAFF PORTAL SHELL ====================

function StaffPortalInner() {
  const { dbUser, authLoading, signOutUser, wsConnected } = useApp();
  const [activeTab, setActiveTab] = useState<StaffTabId>('workspace');
  const [previewRole, setPreviewRole] = useState<StaffPreviewRole>('ACTUAL');

  const isManagement = dbUser?.role === 'OWNER' || dbUser?.role === 'MANAGER';
  const effectiveRole = isManagement && previewRole !== 'ACTUAL' ? previewRole : dbUser?.role || 'CUSTOMER';

  const navItems = useMemo<SidebarNavItem[]>(() => {
    const items: SidebarNavItem[] = [
      { id: 'workspace', label: 'My Workspace', group: 'Shift Overview', icon: LayoutDashboard },
    ];

    if (['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'CASHIER'].includes(effectiveRole)) {
      items.push({ id: 'orders', label: 'Orders & Prep', group: 'Service & Kitchen', icon: ClipboardList });
    }
    if (['OWNER', 'MANAGER', 'CHEF'].includes(effectiveRole)) {
      items.push({ id: 'kds', label: 'Kitchen Display (KDS)', group: 'Service & Kitchen', icon: ChefHat });
    }
    if (['OWNER', 'MANAGER', 'WAITER', 'CASHIER'].includes(effectiveRole)) {
      items.push({ id: 'floor', label: 'Tables & Service Calls', group: 'Service & Kitchen', icon: Utensils });
      items.push({ id: 'reservations', label: 'Reservations', group: 'Service & Kitchen', icon: CalendarClock });
    }

    items.push({ id: 'menu', label: 'Menu Availability', group: 'Catalog & Stock', icon: BookOpen });
    items.push({
      id: 'inventory',
      label: effectiveRole === 'INVENTORY_STAFF' ? 'Inventory Management' : 'Stock & Low Alerts',
      group: 'Catalog & Stock',
      icon: Package,
    });
    items.push({ id: 'profile', label: 'My Profile', group: 'Account', icon: User });

    return items;
  }, [effectiveRole]);

  // Reset active tab if role preview hides the current tab
  useEffect(() => {
    if (!navItems.some((n) => n.id === activeTab)) {
      setActiveTab('workspace');
    }
  }, [navItems, activeTab]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center text-sm">
        Loading Venkatgiri Staff Workspace...
      </div>
    );
  }

  if (!dbUser) {
    return <CredentialAuthCard portal="staff" />;
  }

  if (!ALLOWED_STAFF_ROLES.includes(dbUser.role)) {
    return (
      <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center p-4">
        <div className="max-w-md w-full p-8 bg-[#161412] border border-[#2C2722] rounded-xl text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold">Staff Role Required</h1>
          <p className="text-xs text-[#9C9186] leading-relaxed">
            Signed in as <strong className="text-white">{dbUser.email}</strong> (Customer account). Ask the Restaurant Owner to create or assign your Kitchen, Waiter, or Inventory Staff role.
          </p>
          <div className="flex justify-center gap-3">
            <Link to="/" className="px-4 py-2 text-xs bg-[#C27832] text-[#141210] font-semibold rounded-lg">
              Return to Website
            </Link>
            <button
              type="button"
              onClick={signOutUser}
              className="px-4 py-2 text-xs border border-[#332E29] text-[#BFB5A8] rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const canManageInventoryDirectly = ['OWNER', 'MANAGER', 'INVENTORY_STAFF'].includes(effectiveRole);

  return (
    <DashboardShell
      portalLabel="Staff Portal"
      portalSubtitle="Venkatgiri Staff"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={(id) => setActiveTab(id as StaffTabId)}
      user={dbUser}
      onLogout={signOutUser}
      wsConnected={wsConnected}
      switchPortalLink={isManagement ? { to: '/admin', label: 'Back to Admin Console' } : undefined}
      topBarRight={
        isManagement ? (
          <select
            value={previewRole}
            onChange={(e) => setPreviewRole(e.target.value as StaffPreviewRole)}
            className="px-2.5 py-1 text-[11px] bg-[#1A1714] border border-[#332D27] rounded-lg text-[#E2B072]"
            title="Preview how each staff role sees the Staff Dashboard"
          >
            <option value="ACTUAL">View: Full Staff ({ROLE_DISPLAY_NAMES[dbUser.role]})</option>
            <option value="CHEF">Preview: Kitchen Staff</option>
            <option value="WAITER">Preview: Waiter / Service Staff</option>
            <option value="INVENTORY_STAFF">Preview: Inventory Staff</option>
          </select>
        ) : undefined
      }
    >
      {activeTab === 'workspace' && (
        <StaffWorkspacePanel effectiveRole={effectiveRole} onJump={(t) => setActiveTab(t)} />
      )}
      {activeTab === 'orders' && <AdminOrdersPanel allowStaffAssign={false} />}
      {activeTab === 'kds' && <AdminKdsPanel />}
      {activeTab === 'floor' && <AdminFloorWaiterPanel />}
      {activeTab === 'reservations' && <AdminReservationsPanel />}
      {activeTab === 'menu' && <StaffMenuAvailabilityPanel />}
      {activeTab === 'inventory' &&
        (canManageInventoryDirectly ? <AdminInventoryPanel /> : <StaffLowStockMonitorPanel />)}
      {activeTab === 'profile' && <StaffProfilePanel />}
    </DashboardShell>
  );
}

export const StaffPortal: React.FC = () => (
  <DashboardFeedbackProvider>
    <StaffPortalInner />
  </DashboardFeedbackProvider>
);
