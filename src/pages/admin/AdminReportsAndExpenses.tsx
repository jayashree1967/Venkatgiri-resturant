import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDashboardFeedback } from '../../components/DashboardShell';
import { ExpenseRecord } from '../../types';
import { formatINR } from '../../utils/format';

interface ReportPayload {
  period: 'daily' | 'weekly' | 'monthly';
  summary: {
    orders: number;
    liveRevenue: number;
    demoRevenue: number;
    expenses: number;
    profit: number;
  };
  series: Array<{
    key: string;
    label: string;
    orders: number;
    liveRevenue: number;
    demoRevenue: number;
    expenses: number;
    profit: number;
  }>;
  paymentMethods: Array<{
    method: string;
    liveAmount: number;
    demoAmount: number;
    count: number;
  }>;
  categorySales: Array<{
    category: string;
    quantity: number;
    revenue: number;
  }>;
}

const EXPENSE_CATEGORIES = ['Supplies', 'Utilities', 'Staff Wages', 'Rent', 'Maintenance', 'Marketing', 'Other'];

export const AdminReportsPanel: React.FC = () => {
  const { apiFetch, dbUser } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [expensesList, setExpensesList] = useState<ExpenseRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // New expense form (Owner only)
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Supplies');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isOwner = dbUser?.role === 'OWNER';

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [repRes, expRes] = await Promise.all([
        apiFetch<ReportPayload>(`/api/admin/reports?period=${period}`),
        apiFetch<{ expenses: ExpenseRecord[] }>('/api/admin/expenses'),
      ]);
      setReport(repRes);
      setExpensesList(expRes.expenses || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, period]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/admin/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          amount: Number(amount),
          expenseDate,
          paymentMethod,
          notes,
        }),
      });
      setTitle('');
      setAmount('');
      setNotes('');
      notify('Operating expense recorded.', 'success');
      await loadAll();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to save expense.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExpense = async (exp: ExpenseRecord) => {
    const ok = await confirm({
      title: `Delete Expense "${exp.title}"?`,
      message: `This permanently removes ${formatINR(exp.amount)} from your operating expense ledger.`,
      confirmLabel: 'Delete Expense',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/expenses/${exp.id}`, { method: 'DELETE' });
      notify('Expense removed.', 'info');
      await loadAll();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to delete expense.', 'error');
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const header = ['Period', 'Orders', 'Verified Live Revenue (INR)', 'Demo Sandbox Volume (INR)', 'Expenses (INR)', 'Net Profit (INR)'];
    const rows = report.series.map((r) => [
      r.label,
      r.orders,
      r.liveRevenue.toFixed(2),
      r.demoRevenue.toFixed(2),
      r.expenses.toFixed(2),
      r.profit.toFixed(2),
    ]);
    const csv = [header, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `venkatgiri-sales-report-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${period} sales report CSV.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Sales Reports & Profit Analytics</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Real-time daily, weekly, and monthly revenue, operating expenses, and net profit — Demo Mode kept strictly separate.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 bg-[#171513] border border-[#2C2722] rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-medium rounded capitalize cursor-pointer ${
                  period === p ? 'bg-[#C27832] text-[#141210]' : 'text-[#A99F93] hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report}
            className="px-3.5 py-2 text-xs font-medium bg-[#1D1A17] border border-[#302B26] text-[#E5DDD2] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {loading || !report ? (
        <div className="p-8 text-xs text-[#9C9186]">Compiling financial report...</div>
      ) : (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Orders', value: String(report.summary.orders), tone: 'text-[#FAF7F2]', sub: `Selected ${period} window` },
              { label: 'Verified Live Revenue', value: formatINR(report.summary.liveRevenue), tone: 'text-[#86D99C]', sub: 'Real settled payments' },
              { label: 'Total Expenses', value: formatINR(report.summary.expenses), tone: 'text-[#F09A8A]', sub: 'Operating + stock purchases' },
              {
                label: 'Net Profit',
                value: formatINR(report.summary.profit),
                tone: report.summary.profit >= 0 ? 'text-[#E2B072]' : 'text-[#F09A8A]',
                sub: 'Live revenue minus expenses',
              },
              { label: 'Demo Sandbox Volume', value: formatINR(report.summary.demoRevenue), tone: 'text-[#F5C16C]', sub: 'Excluded from profit' },
            ].map((kpi) => (
              <div key={kpi.label} className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl space-y-1">
                <p className="text-[11px] text-[#9C9186]">{kpi.label}</p>
                <p className={`font-mono text-xl font-semibold tabular-nums ${kpi.tone}`}>{kpi.value}</p>
                <p className="text-[11px] text-[#7D7369]">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Chart */}
          <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl text-[#FAF7F2] capitalize">
                {period} Revenue vs. Expenses Trend
              </h3>
              <span className="text-xs text-[#9C9186]">INR (₹)</span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#282420" />
                  <XAxis dataKey="label" stroke="#8C8277" fontSize={11} />
                  <YAxis stroke="#8C8277" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#161412',
                      borderColor: '#3A342E',
                      color: '#FAF7F2',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="liveRevenue" name="Live Revenue (₹)" fill="#539E6B" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses (₹)" fill="#C95C4C" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="demoRevenue" name="Demo Sandbox (₹)" fill="#C27832" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Payment Split & Category Sales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
              <h3 className="font-serif text-xl text-[#FAF7F2]">Payment Method Breakdown</h3>
              {report.paymentMethods.length === 0 ? (
                <p className="text-xs text-[#8C8277]">No payment transactions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[#8C8277] border-b border-[#2A2622]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Method</th>
                        <th className="py-2 pr-3 font-medium text-right">Txns</th>
                        <th className="py-2 pr-3 font-medium text-right">Live (₹)</th>
                        <th className="py-2 font-medium text-right">Demo (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
                      {report.paymentMethods.map((m) => (
                        <tr key={m.method}>
                          <td className="py-2 pr-3 font-mono">{m.method}</td>
                          <td className="py-2 pr-3 font-mono text-right tabular-nums">{m.count}</td>
                          <td className="py-2 pr-3 font-mono text-right text-[#86D99C] tabular-nums">
                            {formatINR(m.liveAmount)}
                          </td>
                          <td className="py-2 font-mono text-right text-[#F5C16C] tabular-nums">
                            {formatINR(m.demoAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
              <h3 className="font-serif text-xl text-[#FAF7F2]">Sales by Menu Category</h3>
              {report.categorySales.length === 0 ? (
                <p className="text-xs text-[#8C8277]">No dishes ordered yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[#8C8277] border-b border-[#2A2622]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Category</th>
                        <th className="py-2 pr-3 font-medium text-right">Units Sold</th>
                        <th className="py-2 font-medium text-right">Order Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
                      {report.categorySales.map((c) => (
                        <tr key={c.category}>
                          <td className="py-2 pr-3 font-medium text-[#FAF7F2]">{c.category}</td>
                          <td className="py-2 pr-3 font-mono text-right tabular-nums">{c.quantity}</td>
                          <td className="py-2 font-mono text-right text-[#E2B072] tabular-nums">
                            {formatINR(c.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Operating Expense Ledger */}
          <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-xl text-[#FAF7F2]">Operating Expenses Ledger</h3>
                <p className="text-[11px] text-[#9C9186]">
                  Combined with inventory purchase costs to calculate accurate net profit.
                  {!isOwner && ' Only Restaurant Owner can record or delete expenses.'}
                </p>
              </div>
            </div>

            {isOwner && (
              <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Expense title (e.g. LPG Cylinders)"
                  className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount ₹"
                  className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#141210] rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Expense</span>
                </button>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                >
                  <option value="UPI">Paid via UPI</option>
                  <option value="CASH">Paid via Cash</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt number or notes"
                  className="sm:col-span-5 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </form>
            )}

            {expensesList.length === 0 ? (
              <p className="text-xs text-[#8C8277]">No operating expenses logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[#8C8277] border-b border-[#2A2622]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Date</th>
                      <th className="py-2 pr-4 font-medium">Expense</th>
                      <th className="py-2 pr-4 font-medium">Category</th>
                      <th className="py-2 pr-4 font-medium">Method</th>
                      <th className="py-2 pr-4 font-medium text-right">Amount</th>
                      {isOwner && <th className="py-2 font-medium text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
                    {expensesList.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-4 font-mono text-[11px] text-[#9C9186] tabular-nums">
                          {e.expenseDate}
                        </td>
                        <td className="py-2 pr-4">
                          <p className="font-medium text-[#FAF7F2]">{e.title}</p>
                          {e.notes && <p className="text-[11px] text-[#8C8277]">{e.notes}</p>}
                        </td>
                        <td className="py-2 pr-4 text-[#C8C0B4]">{e.category}</td>
                        <td className="py-2 pr-4 font-mono text-[11px] text-[#9C9186]">{e.paymentMethod}</td>
                        <td className="py-2 pr-4 font-mono text-right text-[#F09A8A] tabular-nums">
                          {formatINR(e.amount)}
                        </td>
                        {isOwner && (
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(e)}
                              className="p-1.5 text-[#D9887D] hover:bg-[#2B1715] rounded cursor-pointer"
                              title="Delete expense"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
