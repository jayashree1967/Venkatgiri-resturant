import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ChefHat, Clock, RefreshCw, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OrderRecord } from '../../types';
import { elapsedMinutes, formatINR, formatIndianDateTime } from '../../utils/format';

interface AnalyticsPayload {
  verifiedMetrics: {
    todaySales: number;
    totalVerifiedRevenue: number;
    totalExpenses?: number;
    todayExpenses?: number;
    netProfit?: number;
    todayProfit?: number;
    orderGrossValue: number;
    totalOrders: number;
    todayOrdersCount: number;
    activeTablesCount: number;
    totalTablesCount: number;
    pendingOrdersCount: number;
    completedOrdersCount: number;
    averageOrderValue: number;
    avgSatisfaction: number | null;
    platformReviewsCount: number;
    wastageIncidents: number;
  };
  demoMetrics?: {
    demoPaidCount: number;
    demoPaidVolume: number;
    demoFailedCount: number;
  };
  popularDishes: Array<{ name: string; quantity: number; revenue: number }>;
  hourlyTrend: Array<{ hour: string; orders: number; revenue: number }>;
  lowStockAlerts: Array<{ id: number; name: string; currentStock: number; reorderLevel: number; unit: string }>;
  delayedOrders: Array<{ id: number; orderNumber: string; status: string; elapsedMins: number }>;
  auditLogs: Array<{
    id: number;
    userEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }>;
}

interface AiInsightsPayload {
  label: string;
  generatedAt: string;
  insights: {
    demandForecast: string;
    peakHourPrediction: string;
    inventoryAdvice: string;
    upsellStrategy: string;
    actionItems: string[];
  };
}

export const AdminOverviewPanel: React.FC = () => {
  const { apiFetch, subscribeWs } = useApp();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiData, setAiData] = useState<AiInsightsPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await apiFetch<AnalyticsPayload>('/api/admin/analytics');
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadAnalytics();
    return subscribeWs((msg) => {
      if (
        msg.event.startsWith('order:') ||
        msg.event === 'table:updated' ||
        msg.event.startsWith('payment:')
      ) {
        loadAnalytics();
      }
    });
  }, [loadAnalytics, subscribeWs]);

  const generateForecast = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await apiFetch<AiInsightsPayload>('/api/admin/ai-insights', { method: 'POST' });
      setAiData(res);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI forecast.');
    } finally {
      setAiLoading(false);
    }
  };

  if (loading || !data) {
    return <div className="p-8 text-sm text-[#A99F93]">Loading verified operational data...</div>;
  }

  const m = data.verifiedMetrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Verified Operational Overview</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Live database figures only — zero hardcoded or simulated revenue.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadAnalytics}
            className="px-3.5 py-2 text-xs font-medium bg-[#1F1C19] border border-[#322D28] text-[#E5DDD2] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={generateForecast}
            disabled={aiLoading}
            className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{aiLoading ? 'Forecasting...' : 'Generate AI Forecast'}</span>
          </button>
        </div>
      </div>

      {data.demoMetrics && (data.demoMetrics.demoPaidCount > 0 || data.demoMetrics.demoFailedCount > 0) && (
        <div className="px-4 py-3 bg-[#241B10] border border-[#6E4917] rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-semibold text-[#F5C16C] uppercase tracking-wider">
            Demo Payment Sandbox Activity (Excluded from Live Revenue)
          </span>
          <span className="text-[#E5D5BE] font-mono tabular-nums">
            {data.demoMetrics.demoPaidCount} demo paid ({formatINR(data.demoMetrics.demoPaidVolume)}) ·{' '}
            {data.demoMetrics.demoFailedCount} simulated failure(s)
          </span>
        </div>
      )}

      {/* Verified KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Total Orders',
            value: String(m.totalOrders),
            sub: `${m.todayOrdersCount} today · AOV ${formatINR(m.averageOrderValue)}`,
            tone: 'text-[#FAF7F2]',
          },
          {
            label: 'Verified Revenue',
            value: formatINR(m.totalVerifiedRevenue),
            sub: `Today ${formatINR(m.todaySales)}`,
            tone: 'text-[#86D99C]',
          },
          {
            label: 'Total Expenses',
            value: formatINR(m.totalExpenses ?? 0),
            sub: `Today ${formatINR(m.todayExpenses ?? 0)}`,
            tone: 'text-[#F09A8A]',
          },
          {
            label: 'Net Profit',
            value: formatINR(m.netProfit ?? m.totalVerifiedRevenue),
            sub: `Today ${formatINR(m.todayProfit ?? m.todaySales)}`,
            tone: (m.netProfit ?? 0) >= 0 ? 'text-[#E2B072]' : 'text-[#F09A8A]',
          },
          {
            label: 'Pending Orders',
            value: String(m.pendingOrdersCount),
            sub: `${m.completedOrdersCount} served`,
            tone: 'text-[#FAF7F2]',
          },
          {
            label: 'Active Tables',
            value: `${m.activeTablesCount} / ${m.totalTablesCount}`,
            sub: m.avgSatisfaction ? `${m.avgSatisfaction}★ (${m.platformReviewsCount} rev)` : 'Live floor occupancy',
            tone: 'text-[#FAF7F2]',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl space-y-1">
            <p className="text-[11px] text-[#9C9186]">{kpi.label}</p>
            <p className={`font-mono text-xl font-semibold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
            <p className="text-[11px] text-[#7D7369] tabular-nums">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Real Alerts Row (Delayed Orders + Low Stock) */}
      {(data.delayedOrders.length > 0 || data.lowStockAlerts.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.delayedOrders.length > 0 && (
            <div className="p-4 bg-[#241614] border border-[#5A2D26] rounded-xl space-y-2">
              <p className="text-xs font-semibold text-[#F09A8A] flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>Delayed Order Alerts ({data.delayedOrders.length})</span>
              </p>
              {data.delayedOrders.map((d) => (
                <p key={d.id} className="text-xs text-[#E5DDD2] font-mono tabular-nums">
                  {d.orderNumber} · {d.status} · {d.elapsedMins} mins elapsed
                </p>
              ))}
            </div>
          )}
          {data.lowStockAlerts.length > 0 && (
            <div className="p-4 bg-[#241D14] border border-[#5E4521] rounded-xl space-y-2">
              <p className="text-xs font-semibold text-[#E8B36B] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>Low Inventory Alerts ({data.lowStockAlerts.length})</span>
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-[#E5DDD2] font-mono tabular-nums">
                {data.lowStockAlerts.map((item) => (
                  <span key={item.id}>
                    {item.name}: {item.currentStock} / {item.reorderLevel} {item.unit}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Strictly Separated AI Operational Forecast Block */}
      {(aiData || aiError) && (
        <div className="p-5 bg-[#1B1714] border border-[#6B4721] rounded-xl space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono text-[#E2B072]">
                AI FORECAST & ESTIMATES · SEPARATE FROM VERIFIED ACCOUNTING DATA
              </p>
              <h3 className="font-serif text-2xl text-[#FAF7F2] mt-0.5">Gemini Operational Intelligence</h3>
            </div>
            {aiData && (
              <span className="text-[11px] text-[#9C9186] tabular-nums">
                Generated {formatIndianDateTime(aiData.generatedAt)}
              </span>
            )}
          </div>
          {aiError && <p className="text-xs text-[#F09A8A]">{aiError}</p>}
          {aiData && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#D8CFC2]">
              <div className="p-3.5 bg-[#141210] border border-[#2D2722] rounded-lg space-y-1">
                <p className="font-semibold text-[#E2B072]">Demand Forecast</p>
                <p className="leading-relaxed">{aiData.insights.demandForecast}</p>
              </div>
              <div className="p-3.5 bg-[#141210] border border-[#2D2722] rounded-lg space-y-1">
                <p className="font-semibold text-[#E2B072]">Peak-Hour Staffing</p>
                <p className="leading-relaxed">{aiData.insights.peakHourPrediction}</p>
              </div>
              <div className="p-3.5 bg-[#141210] border border-[#2D2722] rounded-lg space-y-1">
                <p className="font-semibold text-[#E2B072]">Inventory & Wastage Advice</p>
                <p className="leading-relaxed">{aiData.insights.inventoryAdvice}</p>
              </div>
              <div className="p-3.5 bg-[#141210] border border-[#2D2722] rounded-lg space-y-1">
                <p className="font-semibold text-[#E2B072]">Upsell & Combo Strategy</p>
                <p className="leading-relaxed">{aiData.insights.upsellStrategy}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Charts + Popular Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl text-[#FAF7F2]">Today&apos;s Hourly Order Volume & Value</h3>
            <span className="text-xs text-[#9C9186]">07:00 – 22:00 IST</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hourlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#282420" />
                <XAxis dataKey="hour" stroke="#8C8277" fontSize={11} />
                <YAxis stroke="#8C8277" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#161412',
                    borderColor: '#3A342E',
                    color: '#FAF7F2',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="revenue" name="Order Value (₹)" fill="#C27832" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <h3 className="font-serif text-xl text-[#FAF7F2]">Top Ordered Dishes</h3>
          {data.popularDishes.length === 0 ? (
            <p className="text-xs text-[#8C8277]">No dishes ordered yet. Place a table order to populate live rankings.</p>
          ) : (
            <div className="divide-y divide-[#25211D] text-xs">
              {data.popularDishes.map((d) => (
                <div key={d.name} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#E5DDD2] truncate">{d.name}</span>
                  <span className="font-mono text-[#D99B52] tabular-nums shrink-0">
                    {d.quantity}× · {formatINR(d.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Security & Operations Audit Log */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Operations Audit Trail</h3>
        {data.auditLogs.length === 0 ? (
          <p className="text-xs text-[#8C8277]">No audit actions logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#8C8277] border-b border-[#2A2622]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Actor</th>
                  <th className="py-2 pr-4 font-medium">Action</th>
                  <th className="py-2 font-medium">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#231F1B] text-[#D8CFC2]">
                {data.auditLogs.slice(0, 12).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono text-[11px] text-[#9C9186] tabular-nums">
                      {formatIndianDateTime(log.createdAt)}
                    </td>
                    <td className="py-2 pr-4">{log.userEmail}</td>
                    <td className="py-2 pr-4 font-mono text-[#E2B072]">{log.action}</td>
                    <td className="py-2 font-mono text-[#A99F93]">
                      {log.entityType}#{log.entityId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// ==================== KITCHEN DISPLAY SYSTEM (KDS) ====================

const STATIONS = ['ALL', 'SOUTH_INDIAN', 'TANDOOR_NORTH', 'CHINESE_WOK', 'BEVERAGES'];

export const AdminKdsPanel: React.FC = () => {
  const { apiFetch, subscribeWs } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [station, setStation] = useState('ALL');
  const [showCompleted, setShowCompleted] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [stockNotice, setStockNotice] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>('/api/admin/orders');
      setOrders(res.orders || []);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadOrders();
    return subscribeWs((msg) => {
      if (msg.event === 'order:created' || msg.event === 'order:updated') {
        loadOrders();
      }
    });
  }, [loadOrders, subscribeWs]);

  const advanceStatus = async (orderId: number, status: string) => {
    setBusyId(orderId);
    setStockNotice('');
    try {
      const res = await apiFetch<{
        order: OrderRecord;
        lowStockAlerts?: Array<{ name: string; currentStock: number; unit: string }>;
      }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (res.lowStockAlerts && res.lowStockAlerts.length > 0) {
        setStockNotice(
          `Auto-deducted recipe stock — Low stock triggered: ${res.lowStockAlerts
            .map((a) => `${a.name} (${a.currentStock} ${a.unit})`)
            .join(', ')}`
        );
      }
      await loadOrders();
    } catch (err) {
      console.error(err);
    } finally {
      setBusyId(null);
    }
  };

  const visibleOrders = orders.filter((o) => {
    if (!showCompleted && (o.status === 'SERVED' || o.status === 'CANCELLED')) return false;
    if (station !== 'ALL') {
      return o.items.some((i) => i.kitchenStation === station);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Kitchen Display System (KDS)</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Real-time order routing across kitchen stations. Marking Ready/Served automatically deducts recipe stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-[#1D1A17] border border-[#2C2722] rounded-lg overflow-x-auto">
            {STATIONS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStation(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  station === st ? 'bg-[#C27832] text-[#161412]' : 'text-[#BFB5A8] hover:text-white'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="px-3 py-2 text-xs font-medium bg-[#1D1A17] border border-[#2C2722] text-[#E5DDD2] rounded-lg cursor-pointer"
          >
            {showCompleted ? 'Hide Served' : 'Show Served'}
          </button>
        </div>
      </div>

      {stockNotice && (
        <div className="p-3.5 bg-[#2A2013] border border-[#6E4A1E] rounded-lg text-xs text-[#F0C27A]">
          {stockNotice}
        </div>
      )}

      {visibleOrders.length === 0 ? (
        <div className="p-14 bg-[#171513] border border-[#2A2622] rounded-xl text-center space-y-2">
          <ChefHat className="w-8 h-8 mx-auto text-[#C27832]" />
          <p className="font-serif text-2xl text-[#FAF7F2]">Kitchen Queue Clear</p>
          <p className="text-xs text-[#9C9186]">
            New orders placed via Table QR codes or Takeaway appear here immediately over WebSockets.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleOrders.map((ord) => {
            const mins = elapsedMinutes(ord.createdAt);
            const delayed = mins > ord.estimatedPrepMins + 5 && ord.status !== 'SERVED';
            return (
              <div
                key={ord.id}
                className={`p-5 bg-[#171513] border rounded-xl flex flex-col justify-between gap-4 ${
                  delayed ? 'border-[#A63A2E]' : 'border-[#2E2924]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#27231F]">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#FAF7F2]">{ord.orderNumber}</p>
                      <p className="text-xs text-[#D99B52] mt-0.5">
                        {ord.tableLabel} {ord.tableSection ? `· ${ord.tableSection}` : ''} · {ord.guestName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-xs font-semibold text-[#FAF7F2]">{ord.status}</p>
                      <p
                        className={`font-mono text-[11px] tabular-nums ${
                          delayed ? 'text-[#F0887A]' : 'text-[#9C9186]'
                        }`}
                      >
                        {mins}m / {ord.estimatedPrepMins}m
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {ord.items
                      .filter((i) => station === 'ALL' || i.kitchenStation === station)
                      .map((line) => (
                        <div key={line.id} className="text-sm text-[#EDE6DC] flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#E2B072] mr-2">{line.quantity}×</span>
                            <span>{line.itemName}</span>
                            {line.variant && <span className="text-xs text-[#9C9186]"> ({line.variant})</span>}
                            {line.spicePreference && (
                              <span className="text-[11px] text-[#9C9186]"> · {line.spicePreference}</span>
                            )}
                            {line.notes && <p className="text-xs text-[#E8B36B] mt-0.5">Note: {line.notes}</p>}
                          </div>
                          <span className="text-[10px] font-mono text-[#7D7369] shrink-0">
                            {line.kitchenStation.split('_')[0]}
                          </span>
                        </div>
                      ))}
                  </div>

                  {ord.specialInstructions && (
                    <p className="p-2.5 bg-[#221D18] rounded text-xs text-[#E8B36B]">
                      Guest instruction: {ord.specialInstructions}
                    </p>
                  )}
                </div>

                {/* Action Controls */}
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#27231F]">
                  {ord.status === 'NEW' && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => advanceStatus(ord.id, 'ACCEPTED')}
                      className="col-span-2 py-2.5 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] cursor-pointer"
                    >
                      Accept Order
                    </button>
                  )}
                  {ord.status === 'ACCEPTED' && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => advanceStatus(ord.id, 'PREPARING')}
                      className="col-span-2 py-2.5 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] cursor-pointer"
                    >
                      Start Preparing
                    </button>
                  )}
                  {ord.status === 'PREPARING' && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => advanceStatus(ord.id, 'READY')}
                      className="col-span-2 py-2.5 text-xs font-semibold bg-[#2E7D47] text-white rounded-lg hover:bg-[#25693B] cursor-pointer"
                    >
                      Mark Ready (Auto-Deduct Stock)
                    </button>
                  )}
                  {ord.status === 'READY' && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => advanceStatus(ord.id, 'SERVED')}
                      className="col-span-2 py-2.5 text-xs font-semibold bg-[#1E6091] text-white rounded-lg hover:bg-[#184E77] cursor-pointer"
                    >
                      Mark Served to Table
                    </button>
                  )}
                  {['NEW', 'ACCEPTED', 'PREPARING'].includes(ord.status) && (
                    <button
                      type="button"
                      disabled={busyId === ord.id}
                      onClick={() => advanceStatus(ord.id, 'CANCELLED')}
                      className="col-span-2 py-1.5 text-[11px] font-medium text-[#D9887D] hover:bg-[#2A1A18] rounded cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
