import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChefHat,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDashboardFeedback } from '../../components/DashboardShell';
import { CustomerSummary, OrderRecord, StaffUser } from '../../types';
import { elapsedMinutes, formatINR, formatIndianDateTime } from '../../utils/format';

const ORDER_STATUSES = ['ALL', 'NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'] as const;

const ITEM_STATUS_NEXT: Record<string, string> = {
  NEW: 'PREPARING',
  ACCEPTED: 'PREPARING',
  PREPARING: 'READY',
  READY: 'SERVED',
};

export const AdminOrdersPanel: React.FC<{ allowStaffAssign?: boolean }> = ({
  allowStaffAssign = true,
}) => {
  const { apiFetch, subscribeWs, dbUser } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejectModal, setRejectModal] = useState<{ order: OrderRecord; reason: string } | null>(null);

  const isManagement = dbUser?.role === 'OWNER' || dbUser?.role === 'MANAGER';

  const loadData = useCallback(async () => {
    try {
      const ordRes = await apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders');
      setOrders(ordRes.orders || []);
      if (isManagement && allowStaffAssign) {
        const staffRes = await apiFetch<{ users: StaffUser[] }>('/api/admin/staff');
        setStaffList((staffRes.users || []).filter((u) => u.role !== 'CUSTOMER' && u.isActive));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isManagement, allowStaffAssign]);

  useEffect(() => {
    loadData();
    return subscribeWs((msg) => {
      if (msg.event.startsWith('order:') || msg.event.startsWith('payment:')) {
        loadData();
      }
    });
  }, [loadData, subscribeWs]);

  const updateOrderStatus = async (orderId: number, status: string, rejectionReason?: string) => {
    setBusyId(orderId);
    try {
      const res = await apiFetch<{
        order: OrderRecord;
        lowStockAlerts?: Array<{ name: string; currentStock: number; unit: string }>;
      }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, rejectionReason }),
      });
      notify(`Order updated to ${status}.`, status === 'CANCELLED' ? 'warning' : 'success');
      if (res.lowStockAlerts && res.lowStockAlerts.length > 0) {
        notify(
          `Low stock triggered: ${res.lowStockAlerts.map((a) => `${a.name} (${a.currentStock} ${a.unit})`).join(', ')}`,
          'warning'
        );
      }
      await loadData();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update order.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const assignOrder = async (orderId: number, assignedStaffId: number | null, claimSelf = false) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/admin/orders/${orderId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify(claimSelf ? { claimSelf: true } : { assignedStaffId }),
      });
      notify(claimSelf ? 'Order assigned to you.' : 'Staff assignment updated.', 'success');
      await loadData();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to assign order.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const updateItemStatus = async (orderId: number, itemId: number, itemStatus: string) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/admin/orders/${orderId}/items/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ itemStatus }),
      });
      notify(`Dish status marked ${itemStatus}.`, 'success');
      await loadData();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update item status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModal) return;
    const confirmed = await confirm({
      title: `Reject Order ${rejectModal.order.orderNumber}?`,
      message: 'This will mark the order as cancelled and notify the live queue.',
      confirmLabel: 'Reject Order',
      tone: 'danger',
    });
    if (!confirmed) return;
    const { order, reason } = rejectModal;
    setRejectModal(null);
    await updateOrderStatus(order.id, 'CANCELLED', reason.trim() || 'Rejected by restaurant staff');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && o.orderType !== typeFilter) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.guestName} ${o.guestPhone} ${o.tableLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, typeFilter, search]);

  const counts = useMemo(
    () => ({
      active: orders.filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)).length,
      newCount: orders.filter((o) => o.status === 'NEW').length,
      served: orders.filter((o) => o.status === 'SERVED').length,
      cancelled: orders.filter((o) => o.status === 'CANCELLED').length,
    }),
    [orders]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Order Management</h2>
          <p className="text-xs text-[#9C9186] mt-0.5 tabular-nums">
            {counts.newCount} awaiting acceptance · {counts.active} active · {counts.served} served · {counts.cancelled} cancelled
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="px-3.5 py-2 text-xs font-medium bg-[#1D1A17] border border-[#302B26] text-[#E5DDD2] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order #, guest name, phone, or table..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-[#171513] border border-[#2C2722] rounded-lg overflow-x-auto">
            {ORDER_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer ${
                  statusFilter === st ? 'bg-[#C27832] text-[#141210]' : 'text-[#A99F93] hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          >
            <option value="ALL">All Order Types</option>
            <option value="DINE_IN">Dine-In (QR Table)</option>
            <option value="TAKEAWAY">Takeaway</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-xs text-[#9C9186]">Loading live orders...</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 bg-[#171513] border border-[#2A2622] rounded-xl text-center space-y-2">
          <ChefHat className="w-7 h-7 mx-auto text-[#C27832]" />
          <p className="font-serif text-xl text-[#FAF7F2]">No Matching Orders</p>
          <p className="text-xs text-[#9C9186]">Adjust filters or wait for incoming table/takeaway orders.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const mins = elapsedMinutes(ord.createdAt);
            const delayed =
              mins > ord.estimatedPrepMins + 5 && !['SERVED', 'CANCELLED'].includes(ord.status);
            const payColor =
              ord.paymentStatus === 'VERIFIED'
                ? 'text-[#86D99C]'
                : ord.paymentStatus === 'DEMO_PAID'
                  ? 'text-[#F5C16C]'
                  : ord.paymentStatus === 'DEMO_FAILED'
                    ? 'text-[#F09A8A]'
                    : 'text-[#9C9186]';
            return (
              <div
                key={ord.id}
                className={`p-5 bg-[#171513] border rounded-xl space-y-4 ${
                  delayed ? 'border-[#8C372D]' : 'border-[#2A2622]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3 border-b border-[#24201C]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-[#FAF7F2]">
                        {ord.orderNumber}
                      </span>
                      <span className="text-xs text-[#E2B072] font-medium">
                        {ord.tableLabel || 'Takeaway'}
                        {ord.tableSection ? ` · ${ord.tableSection}` : ''}
                      </span>
                      <span className="text-xs text-[#8C8277]">·</span>
                      <span className="text-xs text-[#D8CFC2]">
                        {ord.guestName}
                        {ord.guestPhone ? ` (${ord.guestPhone})` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9C9186] font-mono tabular-nums">
                      <span>{formatIndianDateTime(ord.createdAt)}</span>
                      <span className={delayed ? 'text-[#F09A8A]' : ''}>
                        <Clock className="w-3 h-3 inline mr-1" />
                        {mins}m elapsed
                      </span>
                      <span className={payColor}>Payment: {ord.paymentStatus || 'UNPAID'}</span>
                      <span>
                        Assigned: {ord.assignedStaffName || 'Unassigned'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <p className="font-mono text-base font-semibold text-[#FAF7F2] tabular-nums">
                        {formatINR(ord.totalAmount)}
                      </p>
                      <p className="font-mono text-[11px] text-[#C27832]">{ord.status}</p>
                    </div>
                  </div>
                </div>

                {/* Per-item prep breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {ord.items.map((line) => {
                    const nextItemSt = ITEM_STATUS_NEXT[line.itemStatus];
                    return (
                      <div
                        key={line.id}
                        className="px-3 py-2 bg-[#12100E] border border-[#24201C] rounded-lg flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[#E2B072] mr-1.5">
                            {line.quantity}×
                          </span>
                          <span className="text-[#EDE6DC]">{line.itemName}</span>
                          {line.spicePreference && (
                            <span className="text-[#8C8277] ml-1">· {line.spicePreference}</span>
                          )}
                          {line.notes && <p className="text-[11px] text-[#E8B36B] mt-0.5">{line.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[10px] text-[#9C9186]">{line.itemStatus}</span>
                          {nextItemSt && !['SERVED', 'CANCELLED'].includes(ord.status) && (
                            <button
                              type="button"
                              disabled={busyId === ord.id}
                              onClick={() => updateItemStatus(ord.id, line.id, nextItemSt)}
                              className="px-2 py-0.5 text-[10px] font-medium bg-[#221E1A] hover:bg-[#2F2923] border border-[#352F29] text-[#E2B072] rounded cursor-pointer"
                            >
                              → {nextItemSt}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {ord.specialInstructions && (
                  <p className="text-xs text-[#E8B36B] bg-[#201A12] border border-[#473419] px-3 py-2 rounded-lg">
                    Guest note: {ord.specialInstructions}
                  </p>
                )}

                {ord.rejectionReason && ord.status === 'CANCELLED' && (
                  <p className="text-xs text-[#F09A8A] bg-[#261614] border border-[#592922] px-3 py-2 rounded-lg">
                    Rejection / Cancellation reason: {ord.rejectionReason}
                  </p>
                )}

                {/* Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#24201C]">
                  <div className="flex flex-wrap items-center gap-2">
                    {isManagement && allowStaffAssign && staffList.length > 0 ? (
                      <select
                        value={ord.assignedStaffId ?? ''}
                        disabled={busyId === ord.id}
                        onChange={(e) =>
                          assignOrder(ord.id, e.target.value ? Number(e.target.value) : null)
                        }
                        className="px-2.5 py-1.5 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-[#E5DDD2]"
                      >
                        <option value="">Assign Staff...</option>
                        {staffList.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.displayName} ({s.role})
                          </option>
                        ))}
                      </select>
                    ) : (
                      !['SERVED', 'CANCELLED'].includes(ord.status) &&
                      ord.assignedStaffId !== dbUser?.id && (
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => assignOrder(ord.id, dbUser?.id ?? null, true)}
                          className="px-3 py-1.5 text-xs bg-[#1E1B18] border border-[#342E28] text-[#E2B072] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Claim Order</span>
                        </button>
                      )
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.status === 'NEW' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => updateOrderStatus(ord.id, 'ACCEPTED')}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg hover:bg-[#D58B43] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept Order</span>
                      </button>
                    )}
                    {ord.status === 'ACCEPTED' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => updateOrderStatus(ord.id, 'PREPARING')}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg hover:bg-[#D58B43] cursor-pointer"
                      >
                        Start Preparing
                      </button>
                    )}
                    {ord.status === 'PREPARING' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => updateOrderStatus(ord.id, 'READY')}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#2E7D47] text-white rounded-lg hover:bg-[#25693B] cursor-pointer"
                      >
                        Mark Ready
                      </button>
                    )}
                    {ord.status === 'READY' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => updateOrderStatus(ord.id, 'SERVED')}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#1E6091] text-white rounded-lg hover:bg-[#184E77] cursor-pointer"
                      >
                        Mark Served
                      </button>
                    )}
                    {['NEW', 'ACCEPTED', 'PREPARING'].includes(ord.status) && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => setRejectModal({ order: ord, reason: '' })}
                        className="px-3 py-1.5 text-xs font-medium text-[#E58A7E] border border-[#4E2621] hover:bg-[#2B1715] rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleRejectSubmit}
            className="w-full max-w-md bg-[#161412] border border-[#2C2722] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl text-[#FAF7F2]">
                Reject Order {rejectModal.order.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="text-[#9C9186] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#9C9186]">
              Provide a brief reason for cancelling or rejecting this order (recorded in the audit trail).
            </p>
            <textarea
              rows={3}
              required
              value={rejectModal.reason}
              onChange={(e) => setRejectModal({ ...rejectModal, reason: e.target.value })}
              placeholder="e.g., Dish sold out, duplicate table order, guest requested cancellation..."
              className="w-full px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="px-4 py-2 text-xs border border-[#302B26] rounded-lg text-[#D8CFC2]"
              >
                Keep Order
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#B94638] text-white rounded-lg cursor-pointer"
              >
                Continue to Reject
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ==================== CUSTOMER MANAGEMENT DIRECTORY ====================

export const AdminCustomersPanel: React.FC = () => {
  const { apiFetch } = useApp();
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'orders' | 'spend'>('recent');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ customers: CustomerSummary[] }>('/api/admin/customers');
      setCustomers(res.customers || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (!q) return true;
      return `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q);
    });
    if (sortBy === 'orders') return [...list].sort((a, b) => b.totalOrders - a.totalOrders);
    if (sortBy === 'spend') return [...list].sort((a, b) => b.liveSpent - a.liveSpent);
    return list;
  }, [customers, search, sortBy]);

  const registeredCount = customers.filter((c) => c.registered).length;
  const repeatCount = customers.filter((c) => c.totalOrders >= 2).length;
  const totalReservations = customers.reduce((s, c) => s + c.reservationCount, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Customer Directory</h2>
        <p className="text-xs text-[#9C9186] mt-0.5">
          Real customer records aggregated from registered accounts, dine-in/takeaway orders, and reservations.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Customers', value: String(customers.length), sub: 'Unique guests & accounts' },
          { label: 'Registered Accounts', value: String(registeredCount), sub: 'Google Sign-In members' },
          { label: 'Repeat Guests', value: String(repeatCount), sub: '2+ completed orders' },
          { label: 'Total Reservations', value: String(totalReservations), sub: 'Booked tables' },
        ].map((card) => (
          <div key={card.label} className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl space-y-1">
            <p className="text-[11px] text-[#9C9186]">{card.label}</p>
            <p className="font-mono text-2xl font-semibold text-[#FAF7F2] tabular-nums">{card.value}</p>
            <p className="text-[11px] text-[#7D7369]">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'recent' | 'orders' | 'spend')}
          className="px-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
        >
          <option value="recent">Sort: Most Recent</option>
          <option value="orders">Sort: Most Orders</option>
          <option value="spend">Sort: Highest Verified Spend</option>
        </select>
      </div>

      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        {loading ? (
          <p className="text-xs text-[#9C9186]">Loading customer records...</p>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Users className="w-7 h-7 mx-auto text-[#C27832]" />
            <p className="text-sm text-[#E5DDD2]">No customers recorded yet.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="text-[#8C8277] border-b border-[#2A2622]">
              <tr>
                <th className="py-2 pr-4 font-medium">Customer</th>
                <th className="py-2 pr-4 font-medium">Contact</th>
                <th className="py-2 pr-4 font-medium text-right">Orders</th>
                <th className="py-2 pr-4 font-medium text-right">Verified Spend</th>
                <th className="py-2 pr-4 font-medium text-right">Demo Spend</th>
                <th className="py-2 pr-4 font-medium text-right">Reservations</th>
                <th className="py-2 pr-4 font-medium text-right">Loyalty</th>
                <th className="py-2 font-medium text-right">Last Visit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
              {filtered.map((c) => (
                <tr key={c.key}>
                  <td className="py-2.5 pr-4">
                    <p className="font-medium text-[#FAF7F2]">{c.name}</p>
                    <p className="text-[11px] text-[#8C8277]">
                      {c.registered ? `Registered · ${c.membershipTier}` : 'Walk-in / Guest'}
                    </p>
                  </td>
                  <td className="py-2.5 pr-4 text-[#A99F93] font-mono text-[11px]">
                    <div>{c.phone || '—'}</div>
                    {c.email && <div className="text-[#7D7369] font-sans">{c.email}</div>}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-right tabular-nums">{c.totalOrders}</td>
                  <td className="py-2.5 pr-4 font-mono text-right text-[#86D99C] tabular-nums">
                    {formatINR(c.liveSpent)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-right text-[#F5C16C] tabular-nums">
                    {formatINR(c.demoSpent)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-right tabular-nums">{c.reservationCount}</td>
                  <td className="py-2.5 pr-4 font-mono text-right text-[#E2B072] tabular-nums">
                    {c.loyaltyPoints} pts
                  </td>
                  <td className="py-2.5 text-right font-mono text-[11px] text-[#9C9186] tabular-nums">
                    {c.lastVisitAt ? formatIndianDateTime(c.lastVisitAt) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
