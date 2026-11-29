import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Lock,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ROLE_DISPLAY_NAMES, useDashboardFeedback } from '../../components/DashboardShell';
import { ReviewRecord, StaffUser } from '../../types';
import { formatIndianDateTime, formatTime12h } from '../../utils/format';

// ==================== RESERVATIONS ====================

interface AdminReservation {
  id: number;
  customerName: string;
  customerPhone: string;
  reservationDate: string;
  timeSlot: string;
  guestCount: number;
  tableLabel: string;
  specialInstructions: string;
  status: string;
}

export const AdminReservationsPanel: React.FC = () => {
  const { apiFetch, subscribeWs } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [list, setList] = useState<AdminReservation[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ reservations: AdminReservation[] }>('/api/admin/reservations');
      setList(res.reservations || []);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
    return subscribeWs((msg) => {
      if (msg.event === 'reservation:created') load();
    });
  }, [load, subscribeWs]);

  const setStatus = async (r: AdminReservation, status: string) => {
    if (status === 'CANCELLED') {
      const ok = await confirm({
        title: `Cancel reservation for ${r.customerName}?`,
        message: `Slot ${r.reservationDate} at ${formatTime12h(r.timeSlot)} will be released.`,
        confirmLabel: 'Cancel Reservation',
        tone: 'danger',
      });
      if (!ok) return;
    }
    try {
      await apiFetch(`/api/admin/reservations/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Reservation marked ${status}.`, status === 'CANCELLED' ? 'warning' : 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update reservation.', 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q && !`${r.customerName} ${r.customerPhone} ${r.tableLabel}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [list, search, statusFilter]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Table Reservations</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">Double-booking protected table reservations.</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by guest name, phone, or table..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="SEATED">Seated</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 bg-[#171513] border border-[#2A2622] rounded-xl text-xs text-[#9C9186]">
          No reservations match this filter.
        </div>
      ) : (
        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[#8C8277] border-b border-[#2A2622]">
              <tr>
                <th className="py-2 pr-4 font-medium">Guest</th>
                <th className="py-2 pr-4 font-medium">Date & Slot</th>
                <th className="py-2 pr-4 font-medium">Party</th>
                <th className="py-2 pr-4 font-medium">Table</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-4">
                    <p className="font-medium text-[#FAF7F2]">{r.customerName}</p>
                    <p className="text-[11px] text-[#9C9186] font-mono">{r.customerPhone}</p>
                  </td>
                  <td className="py-2.5 pr-4 font-mono tabular-nums">
                    {r.reservationDate} · {formatTime12h(r.timeSlot)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono tabular-nums">{r.guestCount}</td>
                  <td className="py-2.5 pr-4 text-[#E2B072]">{r.tableLabel}</td>
                  <td className="py-2.5 pr-4 font-mono">{r.status}</td>
                  <td className="py-2.5 text-right space-x-2">
                    {r.status !== 'SEATED' && r.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => setStatus(r, 'SEATED')}
                        className="px-2.5 py-1 bg-[#2E7D47] text-white rounded text-[11px] cursor-pointer"
                      >
                        Seat Guest
                      </button>
                    )}
                    {r.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => setStatus(r, 'CANCELLED')}
                        className="px-2.5 py-1 text-[#F09A8A] hover:underline text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ==================== STAFF, ROLES & SHIFTS ====================

const ROLE_MATRIX = [
  {
    role: 'OWNER',
    label: 'Restaurant Owner',
    portal: '/admin & /staff',
    access: 'Full access: financial reports, expenses, staff account creation, GST/business settings, all operations.',
  },
  {
    role: 'MANAGER',
    label: 'Restaurant Manager',
    portal: '/admin & /staff',
    access: 'Operational access: orders, menu, tables, reservations, inventory, billing, customers, sales reports. No staff creation or business settings edits.',
  },
  {
    role: 'CHEF',
    label: 'Kitchen Staff',
    portal: '/staff only',
    access: 'Order preparation, KDS & per-item prep status, menu availability toggle, stock viewing & low-stock reporting. Blocked from financial & owner APIs.',
  },
  {
    role: 'WAITER',
    label: 'Waiter / Service Staff',
    portal: '/staff only',
    access: 'Assigned & active orders, table availability, service requests, reservations, menu availability, low-stock alerts. Blocked from financial & owner APIs.',
  },
  {
    role: 'INVENTORY_STAFF',
    label: 'Inventory Staff',
    portal: '/staff only',
    access: 'Full stock management: add/edit ingredients, log purchases/wastage/adjustments, monitor reorder alerts, check menu availability. Blocked from financials.',
  },
];

function generateStrongPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%&!';
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export const AdminStaffPanel: React.FC = () => {
  const { apiFetch, dbUser } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [usersList, setUsersList] = useState<StaffUser[]>([]);
  const [schedules, setSchedules] = useState<
    Array<{
      id: number;
      staffName: string;
      staffRole: string;
      shiftDate: string;
      shiftLabel: string;
      startTime: string;
      endTime: string;
      attendanceStatus: string;
      assignedTask: string;
    }>
  >([]);

  // Create staff form (Owner-only, with assigned credentials)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(true);
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState('WAITER');
  const [newSection, setNewSection] = useState('Main Dining');
  const [creatingStaff, setCreatingStaff] = useState(false);

  // One-time credential handoff card shown right after creation or password reset
  const [issuedCredentials, setIssuedCredentials] = useState<{
    displayName: string;
    role: string;
    email: string;
    username?: string | null;
    password: string;
    portalPath: string;
  } | null>(null);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);

  const [selUserId, setSelUserId] = useState<number>(0);
  const [shiftDate, setShiftDate] = useState(new Date().toISOString().slice(0, 10));
  const [shiftLabel, setShiftLabel] = useState('Morning');
  const [attendanceStatus, setAttendanceStatus] = useState('PRESENT');
  const [assignedTask, setAssignedTask] = useState('');

  const isOwner = dbUser?.role === 'OWNER';

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: StaffUser[]; schedules: typeof schedules }>('/api/admin/staff');
      setUsersList(res.users || []);
      setSchedules(res.schedules || []);
      if (res.users?.length > 0 && selUserId === 0) setSelUserId(res.users[0].id);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch, selUserId]);

  useEffect(() => {
    load();
  }, [load]);

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    if (newPassword.length < 8) {
      notify('Assigned password must be at least 8 characters long.', 'error');
      return;
    }
    setCreatingStaff(true);
    try {
      const assignedPwd = newPassword;
      const assignedEmail = newEmail.trim().toLowerCase();
      const assignedName = newName.trim();
      const assignedUsername = newUsername.trim().toLowerCase() || null;
      const assignedRole = newRole;

      await apiFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          displayName: assignedName,
          email: assignedEmail,
          username: assignedUsername || undefined,
          password: assignedPwd,
          phone: newPhone,
          role: assignedRole,
          assignedSection: newSection,
        }),
      });

      setIssuedCredentials({
        displayName: assignedName,
        role: assignedRole,
        email: assignedEmail,
        username: assignedUsername,
        password: assignedPwd,
        portalPath: ['OWNER', 'MANAGER'].includes(assignedRole) ? '/admin or /staff' : '/staff',
      });
      setNewName('');
      setNewEmail('');
      setNewUsername('');
      setNewPassword('');
      setNewPhone('');
      notify(`Staff account created for ${assignedName}. Share the assigned credentials below.`, 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to create staff account.', 'error');
    } finally {
      setCreatingStaff(false);
    }
  };

  const submitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPasswordVal.length < 8) {
      notify('New password must be at least 8 characters long.', 'error');
      return;
    }
    setResettingPwd(true);
    try {
      await apiFetch(`/api/admin/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      });
      setIssuedCredentials({
        displayName: resetTarget.displayName,
        role: resetTarget.role,
        email: resetTarget.email,
        username: resetTarget.username,
        password: resetPasswordVal,
        portalPath: ['OWNER', 'MANAGER'].includes(resetTarget.role) ? '/admin or /staff' : '/staff',
      });
      setResetTarget(null);
      setResetPasswordVal('');
      notify(`Password reset for ${resetTarget.displayName}. Their active sessions were revoked.`, 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to reset password.', 'error');
    } finally {
      setResettingPwd(false);
    }
  };

  const copyCredentials = async () => {
    if (!issuedCredentials) return;
    const lines = [
      `Venkatgiri Restaurant Staff Login`,
      `Name: ${issuedCredentials.displayName}`,
      `Role: ${ROLE_DISPLAY_NAMES[issuedCredentials.role] || issuedCredentials.role}`,
      `Portal: ${issuedCredentials.portalPath}`,
      `Email: ${issuedCredentials.email}`,
      ...(issuedCredentials.username ? [`Username: ${issuedCredentials.username}`] : []),
      `Password: ${issuedCredentials.password}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify('Login credentials copied to clipboard.', 'success');
    } catch {
      notify('Unable to copy automatically — please copy from the card above.', 'info');
    }
  };

  const patchStaff = async (id: number, body: Record<string, unknown>, msg: string) => {
    try {
      await apiFetch(`/api/admin/staff/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      notify(msg, 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update staff account.', 'error');
    }
  };

  const deleteStaff = async (u: StaffUser) => {
    const ok = await confirm({
      title: `Remove ${u.displayName}?`,
      message: `This removes ${u.email} (${ROLE_DISPLAY_NAMES[u.role] || u.role}) from your staff directory and immediately signs them out.`,
      confirmLabel: 'Remove Account',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/staff/${u.id}`, { method: 'DELETE' });
      notify(`Removed ${u.displayName}.`, 'info');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to delete account.', 'error');
    }
  };

  const addShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selUserId) return;
    try {
      await apiFetch('/api/admin/staff/schedules', {
        method: 'POST',
        body: JSON.stringify({
          userId: selUserId,
          shiftDate,
          shiftLabel,
          startTime: shiftLabel === 'Morning' ? '07:00' : '15:00',
          endTime: shiftLabel === 'Morning' ? '15:00' : '23:00',
          attendanceStatus,
          assignedTask,
        }),
      });
      setAssignedTask('');
      notify('Shift schedule recorded.', 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to log shift.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Staff Accounts, Credentials & Permissions</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">
          Create staff accounts with assigned email/username & password, reset staff passwords, enforce backend role permissions, and schedule shifts.
        </p>
      </div>

      {/* One-time Issued Credentials Handoff Banner */}
      {issuedCredentials && (
        <div className="p-5 bg-[#1B1813] border border-[#C27832] rounded-xl space-y-3 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-[#E2B072]">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="font-semibold">
                Assigned Credentials Ready for {issuedCredentials.displayName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIssuedCredentials(null)}
              className="text-[#9C9186] hover:text-white cursor-pointer"
              aria-label="Dismiss credentials banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[#BDB2A4]">
            Share these credentials securely with your team member. For security, the password is encrypted in the database and cannot be viewed again after you dismiss this box.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#100F0E] border border-[#2C2620] rounded-lg p-3 font-mono text-[11px]">
            <div>
              <span className="text-[#8C8277] block">Portal</span>
              <span className="text-[#E2B072]">{issuedCredentials.portalPath}</span>
            </div>
            <div>
              <span className="text-[#8C8277] block">Login Email</span>
              <span className="text-white break-all">{issuedCredentials.email}</span>
            </div>
            <div>
              <span className="text-[#8C8277] block">Username</span>
              <span className="text-white">{issuedCredentials.username || '—'}</span>
            </div>
            <div>
              <span className="text-[#8C8277] block">Assigned Password</span>
              <span className="text-[#86D99C] font-semibold">{issuedCredentials.password}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={copyCredentials}
              className="px-3.5 py-2 bg-[#C27832] text-[#141210] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Credentials</span>
            </button>
            <button
              type="button"
              onClick={() => setIssuedCredentials(null)}
              className="px-3.5 py-2 border border-[#332E29] text-[#BFB5A8] rounded-lg cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Create Staff Account (Owner Only) */}
      {isOwner ? (
        <form onSubmit={createStaff} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="font-serif text-xl text-[#FAF7F2] flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#C27832]" />
              <span>Add Staff Member & Assign Credentials</span>
            </h3>
            <span className="text-[11px] text-[#9C9186]">
              Staff sign in at /staff with their assigned email or username & password
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full Name *"
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Login Email *"
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="Username (optional, e.g. ravi.chef)"
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
            <div className="sm:col-span-2 flex gap-1.5">
              <div className="relative flex-1">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Assigned Password (min 8) *"
                  className="w-full px-3 py-2 pr-8 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9C9186] hover:text-white cursor-pointer"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                >
                  {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewPassword(generateStrongPassword(12));
                  setShowNewPassword(true);
                }}
                title="Generate strong password"
                className="px-2.5 py-2 text-[11px] bg-[#211D19] border border-[#3A322B] text-[#E2B072] rounded-lg hover:border-[#C27832] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Generate</span>
              </button>
            </div>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            >
              <option value="MANAGER">Restaurant Manager</option>
              <option value="CHEF">Kitchen Staff (Chef)</option>
              <option value="WAITER">Waiter / Service Staff</option>
              <option value="INVENTORY_STAFF">Inventory Staff</option>
              <option value="CASHIER">Billing / Cashier</option>
            </select>
            <input
              type="text"
              value={newSection}
              onChange={(e) => setNewSection(e.target.value)}
              placeholder="Section (e.g. Tandoor)"
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <input
              type="text"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone (optional)"
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
            <button
              type="submit"
              disabled={creatingStaff}
              className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg hover:bg-[#D58B43] cursor-pointer"
            >
              {creatingStaff ? 'Creating...' : '+ Add Staff'}
            </button>
          </div>
        </form>
      ) : (
        <div className="p-4 bg-[#1B1815] border border-[#332B23] rounded-xl text-xs text-[#C8BFA8] flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#C27832] shrink-0" />
          <span>Only the Restaurant Owner can create staff accounts, assign/reset passwords, or change roles.</span>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={submitResetPassword}
            className="max-w-md w-full p-6 bg-[#171513] border border-[#332C25] rounded-xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl text-[#FAF7F2]">Reset Staff Password</h3>
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setResetPasswordVal('');
                }}
                className="text-[#9C9186] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#9C9186]">
              Assign a new login password for <strong className="text-white">{resetTarget.displayName}</strong> ({resetTarget.email}). Any active sessions for this user will be signed out immediately.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={8}
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="flex-1 px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
              />
              <button
                type="button"
                onClick={() => setResetPasswordVal(generateStrongPassword(12))}
                className="px-3 py-2 bg-[#211D19] border border-[#3A322B] text-[#E2B072] rounded-lg cursor-pointer"
              >
                Generate
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setResetPasswordVal('');
                }}
                className="px-4 py-2 border border-[#332E29] text-[#BFB5A8] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resettingPwd}
                className="px-4 py-2 bg-[#C27832] text-[#141210] font-semibold rounded-lg cursor-pointer"
              >
                {resettingPwd ? 'Resetting...' : 'Save New Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Directory Table */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[#8C8277] border-b border-[#2A2622]">
            <tr>
              <th className="py-2 pr-4 font-medium">Team Member</th>
              <th className="py-2 pr-4 font-medium">Login Credentials & Phone</th>
              <th className="py-2 pr-4 font-medium">Assigned Role</th>
              <th className="py-2 pr-4 font-medium">Section</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              {isOwner && <th className="py-2 font-medium text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
            {usersList.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-4 font-medium text-[#FAF7F2]">
                  {u.displayName}
                  {u.id === dbUser?.id && <span className="ml-1.5 text-[10px] text-[#C27832]">(You)</span>}
                </td>
                <td className="py-2.5 pr-4 text-[#9C9186]">
                  <div className="text-[#E5DDD2]">{u.email}</div>
                  {u.username && <div className="font-mono text-[11px] text-[#E2B072]">@{u.username}</div>}
                  {u.phone && <div className="font-mono text-[11px]">{u.phone}</div>}
                </td>
                <td className="py-2.5 pr-4">
                  <select
                    disabled={!isOwner || u.id === dbUser?.id}
                    value={u.role}
                    onChange={(e) => patchStaff(u.id, { role: e.target.value }, `Updated ${u.displayName}'s role.`)}
                    className="px-2.5 py-1 bg-[#100F0E] border border-[#302B26] rounded text-white text-xs disabled:opacity-60"
                  >
                    {['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER', 'CUSTOMER'].map((r) => (
                      <option key={r} value={r}>
                        {ROLE_DISPLAY_NAMES[r] || r}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2.5 pr-4 text-[#C8C0B4]">{u.assignedSection || '—'}</td>
                <td className="py-2.5 pr-4">
                  <button
                    type="button"
                    disabled={!isOwner || u.id === dbUser?.id}
                    onClick={() =>
                      patchStaff(
                        u.id,
                        { isActive: !u.isActive },
                        `${u.displayName} ${u.isActive ? 'suspended & signed out' : 'activated'}.`
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer disabled:opacity-60 ${
                      u.isActive ? 'bg-[#1D3222] text-[#8EC582]' : 'bg-[#311B19] text-[#F09A8A]'
                    }`}
                  >
                    {u.isActive ? 'Active' : 'Suspended'}
                  </button>
                </td>
                {isOwner && (
                  <td className="py-2.5 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setResetPasswordVal('');
                      }}
                      className="p-1.5 text-[#E2B072] hover:bg-[#272019] rounded cursor-pointer"
                      title="Reset password"
                    >
                      <KeyRound className="w-3.5 h-3.5 inline" />
                    </button>
                    {u.id !== dbUser?.id && u.role !== 'OWNER' && (
                      <button
                        type="button"
                        onClick={() => deleteStaff(u)}
                        className="p-1.5 text-[#D9887D] hover:bg-[#2B1715] rounded cursor-pointer"
                        title="Remove account"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Role Permissions Matrix */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Backend-Enforced Role Permissions Matrix</h3>
        <div className="divide-y divide-[#231F1B] text-xs">
          {ROLE_MATRIX.map((r) => (
            <div key={r.role} className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-start">
              <div className="md:col-span-3 font-semibold text-[#E2B072]">{r.label}</div>
              <div className="md:col-span-2 font-mono text-[11px] text-[#9C9186]">{r.portal}</div>
              <div className="md:col-span-7 text-[#D8CFC2] leading-relaxed">{r.access}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Shift & Attendance Logger */}
      <form onSubmit={addShift} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Log Shift & Attendance</h3>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <select
            value={selUserId}
            onChange={(e) => setSelUserId(Number(e.target.value))}
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          >
            {usersList.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({ROLE_DISPLAY_NAMES[u.role] || u.role})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={shiftDate}
            onChange={(e) => setShiftDate(e.target.value)}
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
          <select
            value={shiftLabel}
            onChange={(e) => setShiftLabel(e.target.value)}
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          >
            <option value="Morning">Morning (07:00–15:00)</option>
            <option value="Evening">Evening (15:00–23:00)</option>
            <option value="Full Day">Full Day</option>
          </select>
          <select
            value={attendanceStatus}
            onChange={(e) => setAttendanceStatus(e.target.value)}
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          >
            <option value="PRESENT">Present</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="LATE">Late</option>
            <option value="ON_LEAVE">On Leave</option>
          </select>
          <input
            type="text"
            value={assignedTask}
            onChange={(e) => setAssignedTask(e.target.value)}
            placeholder="Station / Task note"
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg cursor-pointer"
        >
          Save Shift Record
        </button>

        {schedules.length > 0 && (
          <div className="pt-3 border-t border-[#25211D] divide-y divide-[#231F1B] text-xs">
            {schedules.slice(0, 8).map((s) => (
              <div key={s.id} className="py-2 flex items-center justify-between text-[#D8CFC2]">
                <span>
                  <strong className="text-[#FAF7F2]">{s.staffName}</strong> ({s.staffRole}) · {s.shiftDate} · {s.shiftLabel}
                  {s.assignedTask ? ` — ${s.assignedTask}` : ''}
                </span>
                <span className="font-mono text-[#8EC582]">{s.attendanceStatus}</span>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
};

// ==================== REVIEWS, COMPLAINTS & COUPONS ====================

export const AdminFeedbackCouponsPanel: React.FC = () => {
  const { apiFetch } = useApp();
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([]);
  const [complaintsList, setComplaintsList] = useState<
    Array<{ id: number; customerName: string; category: string; description: string; status: string; createdAt: string }>
  >([]);
  const [couponsList, setCouponsList] = useState<
    Array<{ id: number; code: string; description: string; discountType: string; discountValue: string; minOrderAmount: string; usageCount: number }>
  >([]);
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});

  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState<'PERCENT' | 'FLAT'>('PERCENT');
  const [newVal, setNewVal] = useState('10');
  const [newMin, setNewMin] = useState('300');

  const load = useCallback(async () => {
    try {
      const [revRes, compRes, coupRes] = await Promise.all([
        fetch('/api/reviews').then((r) => r.json()),
        apiFetch<{ complaints: typeof complaintsList }>('/api/admin/complaints'),
        apiFetch<{ coupons: typeof couponsList }>('/api/admin/coupons'),
      ]);
      setReviewsList(revRes.reviews || []);
      setComplaintsList(compRes.complaints || []);
      setCouponsList(coupRes.coupons || []);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const sendReply = async (id: number) => {
    const text = replyDraft[id]?.trim();
    if (!text) return;
    await apiFetch(`/api/admin/reviews/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply: text }),
    });
    setReplyDraft((prev) => ({ ...prev, [id]: '' }));
    await load();
  };

  const resolveComplaint = async (id: number) => {
    await apiFetch(`/api/admin/complaints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'RESOLVED', resolutionNotes: 'Addressed by floor manager' }),
    });
    await load();
  };

  const createCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;
    await apiFetch('/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: newCode,
        description: newDesc,
        discountType: newType,
        discountValue: Number(newVal),
        minOrderAmount: Number(newMin),
      }),
    });
    setNewCode('');
    setNewDesc('');
    await load();
  };

  return (
    <div className="space-y-6">
      <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Reviews, Complaints & Coupons</h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Reviews with Owner Reply */}
        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <h3 className="font-serif text-xl text-[#FAF7F2]">Customer Reviews ({reviewsList.length})</h3>
          {reviewsList.length === 0 ? (
            <p className="text-xs text-[#8C8277]">No direct reviews submitted yet.</p>
          ) : (
            reviewsList.map((rev) => (
              <div key={rev.id} className="p-3.5 bg-[#1E1B18] border border-[#2E2924] rounded-lg space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#FAF7F2]">{rev.customerName}</span>
                  <span className="font-mono text-[#E2B072]">{rev.rating} ★</span>
                </div>
                <p className="text-[#D8CFC2]">{rev.comment}</p>
                {rev.ownerReply ? (
                  <p className="text-[#8EC582]">Owner Reply: {rev.ownerReply}</p>
                ) : (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDraft[rev.id] || ''}
                      onChange={(e) => setReplyDraft((p) => ({ ...p, [rev.id]: e.target.value }))}
                      placeholder="Write owner response..."
                      className="flex-1 px-2.5 py-1.5 bg-[#100F0E] border border-[#302B26] rounded text-white"
                    />
                    <button
                      type="button"
                      onClick={() => sendReply(rev.id)}
                      className="px-3 py-1.5 bg-[#C27832] text-[#161412] font-semibold rounded cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Complaints Queue */}
        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <h3 className="font-serif text-xl text-[#FAF7F2]">Guest Issues & Complaints ({complaintsList.length})</h3>
          {complaintsList.length === 0 ? (
            <p className="text-xs text-[#8C8277]">No open guest complaints.</p>
          ) : (
            complaintsList.map((c) => (
              <div key={c.id} className="p-3.5 bg-[#1E1B18] border border-[#2E2924] rounded-lg space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#FAF7F2]">{c.customerName} · {c.category}</span>
                  <span className="font-mono text-[#9C9186]">{formatIndianDateTime(c.createdAt)}</span>
                </div>
                <p className="text-[#D8CFC2]">{c.description}</p>
                {c.status !== 'RESOLVED' ? (
                  <button
                    type="button"
                    onClick={() => resolveComplaint(c.id)}
                    className="px-3 py-1 bg-[#2E7D47] text-white rounded cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <span className="text-[#8EC582] font-mono">RESOLVED</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Promotional Coupons */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Promotional Coupons</h3>
        <form onSubmit={createCoupon} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
          <input
            type="text"
            required
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="CODE (e.g. GULBARGA15)"
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white uppercase font-mono"
          />
          <input
            type="text"
            required
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description"
            className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as 'PERCENT' | 'FLAT')}
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          >
            <option value="PERCENT">Percent %</option>
            <option value="FLAT">Flat ₹</option>
          </select>
          <input
            type="number"
            value={newVal}
            onChange={(e) => setNewVal(e.target.value)}
            placeholder="Value"
            className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg cursor-pointer"
          >
            Create Coupon
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {couponsList.map((c) => (
            <div key={c.id} className="p-3.5 bg-[#1D1A17] border border-[#2E2924] rounded-lg text-xs space-y-1">
              <div className="flex justify-between">
                <span className="font-mono font-semibold text-[#E2B072]">{c.code}</span>
                <span className="font-mono text-[#9C9186]">{c.usageCount} uses</span>
              </div>
              <p className="text-[#D8CFC2]">{c.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ==================== PART 1: OWNER BUSINESS VERIFICATION SCREEN ====================

export const AdminBusinessVerificationPanel: React.FC = () => {
  const { restaurant, apiFetch, refreshBootstrap, dbUser } = useApp();
  const { notify } = useDashboardFeedback();
  const [form, setForm] = useState(restaurant);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const isOwner = dbUser?.role === 'OWNER';

  useEffect(() => {
    if (restaurant) setForm(restaurant);
  }, [restaurant]);

  if (!form) return null;

  const toggleFlag = (key: keyof typeof form.verificationFlags) => {
    if (!isOwner) return;
    setForm((prev) =>
      prev
        ? {
            ...prev,
            verificationFlags: { ...prev.verificationFlags, [key]: !prev.verificationFlags[key] },
          }
        : prev
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSaving(true);
    setSavedNotice('');
    try {
      await apiFetch('/api/admin/restaurant', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await refreshBootstrap();
      setSavedNotice('Business profile and verification approvals saved to Cloud SQL.');
      notify('Restaurant settings saved.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const flagEntries = Object.entries(form.verificationFlags) as Array<
    [keyof typeof form.verificationFlags, boolean]
  >;
  const verifiedCount = flagEntries.filter(([, v]) => v).length;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">
            Owner Business Verification & Outlet Settings
          </h2>
          <p className="text-xs text-[#9C9186] mt-0.5 tabular-nums">
            {verifiedCount} of {flagEntries.length} business attributes explicitly verified by owner.
          </p>
        </div>
        {isOwner ? (
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] flex items-center gap-2 cursor-pointer self-start"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save & Publish Approved Changes'}</span>
          </button>
        ) : (
          <div className="px-3.5 py-2 rounded-lg bg-[#1F1B17] border border-[#362E26] text-xs text-[#C8BFA8] flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#C27832]" />
            <span>Owner-only settings (read-only for Manager)</span>
          </div>
        )}
      </div>

      {/* Conflicting Public Listings Notice (Part 1 Requirement) */}
      <div className="p-4 bg-[#241D14] border border-[#5E4521] rounded-xl flex items-start gap-3 text-xs text-[#E8C594]">
        <AlertCircle className="w-4 h-4 text-[#E2B072] mt-0.5 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold text-[#FAF7F2]">Outlet Disambiguation Warning — Kalaburagi Listings</p>
          <p className="leading-relaxed">
            Multiple similarly named listings exist in Kalaburagi (Jewargi Road / Banjara Circle vs. Old Jewargi Road /
            NGO Colony). Conflicting data has NOT been merged. Candidate phone is <strong>+91 99021 09444</strong>;{' '}
            {form.alternatePhoneNote}
          </p>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3.5 bg-[#1C2F21] border border-[#2E5939] rounded-lg text-xs text-[#8EC582] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Owner Approval Checklist */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C27832]" />
          <span>Pre-Activation Verification Checklist</span>
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {flagEntries.map(([key, checked]) => (
            <label
              key={key}
              className={`p-3 rounded-lg border flex items-center gap-2.5 cursor-pointer ${
                checked ? 'bg-[#1A291E] border-[#2E5939] text-[#8EC582]' : 'bg-[#100F0E] border-[#2E2924] text-[#D8CFC2]'
              }`}
            >
              <input type="checkbox" checked={checked} onChange={() => toggleFlag(key)} />
              <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Business Fields */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">Business Name</span>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">Dietary & Cuisine Classification</span>
          <input
            type="text"
            value={form.dietaryType}
            onChange={(e) => setForm({ ...form, dietaryType: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-[#9C9186]">Outlet Street Address</span>
          <input
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">Verified Phone Number</span>
          <input
            type="text"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">WhatsApp Contact (Optional)</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={form.whatsappNumber || ''}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              placeholder="+91 ..."
              className="flex-1 px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
            <label className="flex items-center gap-1.5 px-3 bg-[#100F0E] border border-[#302B26] rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={form.whatsappEnabled}
                onChange={(e) => setForm({ ...form, whatsappEnabled: e.target.checked })}
              />
              <span>Show</span>
            </label>
          </div>
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">Opening Time (24h IST)</span>
          <input
            type="time"
            value={form.openingTime}
            onChange={(e) => setForm({ ...form, openingTime: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">Closing Time (24h IST)</span>
          <input
            type="time"
            value={form.closingTime}
            onChange={(e) => setForm({ ...form, closingTime: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[#9C9186]">GSTIN (Printed on Tax Invoices)</span>
          <input
            type="text"
            value={form.gstNumber}
            onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
            placeholder="29XXXXX0000X1Z5"
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono uppercase"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">GST Rate (%)</span>
            <input
              type="number"
              step="0.5"
              value={form.gstRatePercent}
              onChange={(e) => setForm({ ...form, gstRatePercent: e.target.value })}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-[#9C9186]">Service Charge (%)</span>
            <input
              type="number"
              step="0.5"
              value={form.serviceChargePercent}
              onChange={(e) => setForm({ ...form, serviceChargePercent: e.target.value })}
              className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
          </label>
        </div>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-[#9C9186]">Custom Official Logo URL (Optional — replaces default emblem)</span>
          <input
            type="url"
            value={form.logoUrl}
            onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
            placeholder="https://..."
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
          />
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-[#9C9186]">Owner-Approved Restaurant Story Copy</span>
          <textarea
            rows={4}
            value={form.storyContent}
            onChange={(e) => setForm({ ...form, storyContent: e.target.value })}
            className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white leading-relaxed"
          />
        </label>
      </div>

      {/* Payment Mode & Live Razorpay Separation Architecture */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl text-[#FAF7F2] flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#E2B072]" />
            <span>Payment Mode &amp; Future Razorpay Readiness</span>
          </h3>
          <span className="px-2.5 py-1 rounded bg-[#33240F] border border-[#8C5B19] text-[#F5C16C] text-[11px] font-semibold">
            Demo Payment Mode Active · Live Razorpay Isolated
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-[#1E1913] border border-[#5B3D1B] rounded-lg space-y-1.5">
            <p className="font-semibold text-[#F5C16C] uppercase tracking-wider text-[11px]">
              1. Demo Payment Mode (Sandbox — Active Now)
            </p>
            <p className="text-[#D8CFC2] leading-relaxed">
              Runs strictly on isolated <span className="font-mono text-white">/api/payments/demo/*</span> endpoints.
              Simulates both <strong className="text-[#8EC582]">DEMO_PAID</strong> and{' '}
              <strong className="text-[#F09A8A]">DEMO_FAILED</strong> outcomes across Takeaway, Table QR ordering, and
              Admin Billing with zero real transactions. Demo payments are tagged separately and excluded from live
              verified revenue &amp; profit reports.
            </p>
          </div>
          <div className="p-4 bg-[#131110] border border-[#2C2722] rounded-lg space-y-1.5">
            <p className="font-semibold text-[#E5DDD2] uppercase tracking-wider text-[11px]">
              2. Live Razorpay Gateway ({restaurant?.razorpayConfigured ? 'Configured' : 'Not Configured Yet'})
            </p>
            <p className="text-[#9C9186] leading-relaxed">
              Kept completely separate on <span className="font-mono text-[#D8CFC2]">/api/payments/razorpay/*</span>{' '}
              with HMAC-SHA256 signature verification. When you are ready to accept real online payments later, simply
              add <span className="font-mono text-[#E2B072]">RAZORPAY_KEY_ID</span> and{' '}
              <span className="font-mono text-[#E2B072]">RAZORPAY_KEY_SECRET</span> in Settings → Secrets.
            </p>
          </div>
        </div>
      </div>
    </form>
  );
};
