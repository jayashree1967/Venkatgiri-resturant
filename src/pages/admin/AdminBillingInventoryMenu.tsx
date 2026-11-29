import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FlaskConical,
  FolderPlus,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useDashboardFeedback } from '../../components/DashboardShell';
import {
  DemoFailureReason,
  DemoPaymentExecutionResult,
  DemoPaymentMethod,
  DemoPaymentModal,
  DemoPaymentReceipt,
} from '../../components/DemoPaymentModal';
import { IngredientRecord, MenuItem, OrderRecord } from '../../types';
import { formatINR, formatIndianDateTime } from '../../utils/format';

// ==================== BILLING, PAYMENTS & GST INVOICES ====================

interface OpenBill {
  session: { id: number; guestName: string; status: string; startedAt: string };
  table: { id: number; label: string; section: string };
  orders: OrderRecord[];
  totals: {
    subtotal: number;
    gstAmount: number;
    serviceCharge: number;
    discountAmount: number;
    totalAmount: number;
  };
}

interface PaymentRecord {
  id: number;
  invoiceNumber: string;
  orderId: number | null;
  sessionId: number | null;
  method: string;
  amount: string;
  status: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewaySignature?: string;
  paidAt: string;
}

function isDemoPayment(p: PaymentRecord): boolean {
  return (
    p.status === 'DEMO_PAID' ||
    p.status === 'DEMO_FAILED' ||
    p.method.startsWith('DEMO_') ||
    p.invoiceNumber.startsWith('DEMO-')
  );
}

export const AdminBillingPanel: React.FC = () => {
  const { apiFetch, restaurant, subscribeWs } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [openBills, setOpenBills] = useState<OpenBill[]>([]);
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [demoModeEnabled, setDemoModeEnabled] = useState(true);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'LIVE' | 'DEMO'>('ALL');
  const [selectedMethod, setSelectedMethod] = useState<Record<number, string>>({});
  const [splitCash, setSplitCash] = useState<Record<number, string>>({});
  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [receiptData, setReceiptData] = useState<{ bill?: OpenBill; payment: PaymentRecord } | null>(null);
  const [demoSimBill, setDemoSimBill] = useState<OpenBill | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const loadBilling = useCallback(async () => {
    try {
      const res = await apiFetch<{
        openBills: OpenBill[];
        payments: PaymentRecord[];
        razorpayConfigured: boolean;
        demoModeEnabled?: boolean;
      }>('/api/admin/billing');
      setOpenBills(res.openBills || []);
      setPaymentsList(res.payments || []);
      setRazorpayConfigured(Boolean(res.razorpayConfigured));
      setDemoModeEnabled(res.demoModeEnabled !== false);
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadBilling();
    return subscribeWs((msg) => {
      if (
        msg.event.startsWith('order:') ||
        msg.event.startsWith('table:') ||
        msg.event.startsWith('payment:')
      ) {
        loadBilling();
      }
    });
  }, [loadBilling, subscribeWs]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'LIVE') return paymentsList.filter((p) => !isDemoPayment(p));
    if (paymentFilter === 'DEMO') return paymentsList.filter((p) => isDemoPayment(p));
    return paymentsList;
  }, [paymentsList, paymentFilter]);

  const settleBill = async (bill: OpenBill) => {
    setErrorMsg('');
    const method = selectedMethod[bill.session.id] || 'UPI';
    const total = bill.totals.totalAmount;
    const cashPart = Number(splitCash[bill.session.id] || 0);
    const splitDetails =
      method === 'SPLIT'
        ? [
            { method: 'CASH', amount: cashPart },
            { method: 'UPI', amount: Number(Math.max(0, total - cashPart).toFixed(2)) },
          ]
        : [];

    setSettlingId(bill.session.id);
    try {
      const res = await apiFetch<{ payment: PaymentRecord }>('/api/admin/payments/settle', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: bill.session.id,
          method,
          splitDetails,
          closeTableStatus: 'CLEANING',
        }),
      });
      setReceiptData({ bill, payment: res.payment });
      notify(`Invoice ${res.payment.invoiceNumber} settled.`, 'success');
      await loadBilling();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Settlement failed.';
      setErrorMsg(msg);
      notify(msg, 'error');
    } finally {
      setSettlingId(null);
    }
  };

  const refundPayment = async (p: PaymentRecord) => {
    const ok = await confirm({
      title: `Refund Invoice ${p.invoiceNumber}?`,
      message: `Mark ${formatINR(p.amount)} as REFUNDED and remove it from verified live revenue.`,
      confirmLabel: 'Confirm Refund',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/payments/${p.id}/refund`, { method: 'POST' });
      notify(`Payment ${p.invoiceNumber} marked REFUNDED.`, 'warning');
      await loadBilling();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to refund payment.', 'error');
    }
  };

  const executeAdminDemoPayment = async (params: {
    outcome: 'SUCCESS' | 'FAILURE';
    simulatedMethod: DemoPaymentMethod;
    failureReason: DemoFailureReason;
  }): Promise<DemoPaymentExecutionResult> => {
    if (!demoSimBill) {
      throw new Error('No open table bill selected.');
    }
    const json = await apiFetch<{
      outcome: 'SUCCESS' | 'FAILURE';
      failureCode?: string;
      failureMessage?: string;
      payment: PaymentRecord;
      orderNumbers?: string[];
      totals?: { subtotal: number; gstAmount: number; discountAmount: number; totalAmount: number };
    }>('/api/admin/payments/demo-simulate', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: demoSimBill.session.id,
        outcome: params.outcome,
        simulatedMethod: params.simulatedMethod,
        failureReason: params.failureReason,
      }),
    });

    await loadBilling();

    if (json.outcome === 'FAILURE') {
      notify(`Demo payment failure logged (${json.failureCode || 'DECLINED'}). Table bill remains open.`, 'warning');
      return {
        outcome: 'FAILURE',
        failureCode: json.failureCode,
        failureMessage: json.failureMessage,
        referenceId: json.payment?.gatewayPaymentId,
      };
    }

    const receipt: DemoPaymentReceipt = {
      invoiceNumber: json.payment.invoiceNumber,
      gatewayOrderId: json.payment.gatewayOrderId || '',
      gatewayPaymentId: json.payment.gatewayPaymentId || '',
      method: json.payment.method,
      amount: json.payment.amount,
      status: json.payment.status,
      paidAt: json.payment.paidAt,
      orderNumbers: json.orderNumbers || demoSimBill.orders.map((o) => o.orderNumber),
      subtotal: json.totals?.subtotal ?? demoSimBill.totals.subtotal,
      gstAmount: json.totals?.gstAmount ?? demoSimBill.totals.gstAmount,
      discountAmount: json.totals?.discountAmount ?? demoSimBill.totals.discountAmount,
    };
    notify(`Demo invoice ${receipt.invoiceNumber} settled (isolated from live revenue).`, 'success');
    return { outcome: 'SUCCESS', receipt };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Billing, GST Invoices & Payments</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Settle Cash, UPI, Card, or Split table bills and generate printable GST receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-[#33240F] border border-[#8C5B19] text-[#F5C16C] font-medium">
            Demo Payment Mode: {demoModeEnabled ? 'Active (Isolated Sandbox)' : 'Off'}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[#1D1A17] border border-[#302B26] text-[#BFB5A8]">
            Live Razorpay: {razorpayConfigured ? 'Configured' : 'Not Configured (Ready for Future Setup)'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-[#2B1816] border border-[#6E2D26] rounded-lg text-xs text-[#F09A8A] no-print">
          {errorMsg}
        </div>
      )}

      {/* Open Table Bills */}
      <div className="space-y-4 no-print">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Active Table Sessions ({openBills.length})</h3>
        {openBills.length === 0 ? (
          <div className="p-8 bg-[#171513] border border-[#2A2622] rounded-xl text-xs text-[#9C9186]">
            No active dining sessions awaiting settlement.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {openBills.map((bill) => {
              const method = selectedMethod[bill.session.id] || 'UPI';
              return (
                <div key={bill.session.id} className="p-5 bg-[#171513] border border-[#2C2722] rounded-xl space-y-4">
                  <div className="flex items-start justify-between border-b border-[#25211D] pb-3">
                    <div>
                      <h4 className="font-semibold text-base text-[#FAF7F2]">
                        {bill.table.label} · {bill.table.section}
                      </h4>
                      <p className="text-xs text-[#9C9186]">
                        {bill.session.guestName} · {bill.orders.length} order(s) · {bill.session.status}
                      </p>
                    </div>
                    <span className="font-mono text-lg font-semibold text-[#E2B072] tabular-nums">
                      {formatINR(bill.totals.totalAmount)}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-[#D8CFC2]">
                    {bill.orders.flatMap((o) => o.items).map((line) => (
                      <div key={line.id} className="flex justify-between">
                        <span>
                          {line.quantity}× {line.itemName}
                        </span>
                        <span className="font-mono tabular-nums">{formatINR(line.lineTotal)}</span>
                      </div>
                    ))}
                    <div className="pt-2 mt-2 border-t border-[#25211D] text-[#9C9186] space-y-1">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span className="font-mono tabular-nums">{formatINR(bill.totals.subtotal)}</span>
                      </div>
                      {bill.totals.discountAmount > 0 && (
                        <div className="flex justify-between text-[#8EC582]">
                          <span>Discount</span>
                          <span className="font-mono tabular-nums">-{formatINR(bill.totals.discountAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span>GST ({restaurant?.gstRatePercent || 5}%)</span>
                        <span className="font-mono tabular-nums">{formatINR(bill.totals.gstAmount)}</span>
                      </div>
                    </div>
                  </div>

                  {bill.totals.totalAmount > 0 && (
                    <div className="space-y-3 pt-2 border-t border-[#25211D]">
                      <div className="grid grid-cols-4 gap-1.5">
                        {['UPI', 'CASH', 'CARD', 'SPLIT'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSelectedMethod((prev) => ({ ...prev, [bill.session.id]: m }))}
                            className={`py-1.5 text-xs font-medium rounded border cursor-pointer ${
                              method === m
                                ? 'bg-[#C27832] text-[#161412] border-[#C27832]'
                                : 'bg-[#100F0E] text-[#BFB5A8] border-[#302B26]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>

                      {method === 'SPLIT' && (
                        <div className="flex items-center gap-2 text-xs">
                          <label className="text-[#9C9186]">Cash ₹:</label>
                          <input
                            type="number"
                            value={splitCash[bill.session.id] || ''}
                            onChange={(e) =>
                              setSplitCash((prev) => ({ ...prev, [bill.session.id]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-24 px-2 py-1 bg-[#100F0E] border border-[#302B26] rounded text-white font-mono"
                          />
                          <span className="text-[#9C9186] font-mono tabular-nums">
                            UPI Balance:{' '}
                            {formatINR(Math.max(0, bill.totals.totalAmount - Number(splitCash[bill.session.id] || 0)))}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={settlingId === bill.session.id}
                        onClick={() => settleBill(bill)}
                        className="w-full py-2.5 bg-[#2E7D47] text-white text-xs font-semibold rounded-lg hover:bg-[#25693B] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>
                          {settlingId === bill.session.id
                            ? 'Generating Invoice...'
                            : `Settle ${formatINR(bill.totals.totalAmount)} via ${method} & Close Table`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDemoSimBill(bill)}
                        className="w-full py-2 bg-[#2B1F11] border border-[#8C5B19] text-[#F5C16C] hover:bg-[#3A2915] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>Simulate in Demo Payment Mode (Success / Fail)</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Isolated Admin Demo Payment Simulator Modal */}
      {demoSimBill && (
        <DemoPaymentModal
          isOpen={Boolean(demoSimBill)}
          onClose={() => {
            setDemoSimBill(null);
            loadBilling();
          }}
          title="Admin Billing · Demo Payment Simulator"
          subtitle={`${demoSimBill.table.label} (${demoSimBill.table.section}) · ${demoSimBill.session.guestName}`}
          amount={demoSimBill.totals.totalAmount}
          itemSummary={`${demoSimBill.orders.length} order(s) · Isolated sandbox (excluded from live revenue)`}
          restaurantName={restaurant?.name || 'Venkatgiri Restaurant'}
          onExecute={executeAdminDemoPayment}
        />
      )}

      {/* Payment History Table */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl text-[#FAF7F2]">Settled Invoices & Payment History</h3>
            <p className="text-[11px] text-[#8C8277]">
              Demo sandbox tests are tagged separately and excluded from live verified revenue.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#100F0E] border border-[#2A2622] rounded-lg self-start sm:self-auto">
            {(['ALL', 'LIVE', 'DEMO'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPaymentFilter(tab)}
                className={`px-3 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  paymentFilter === tab ? 'bg-[#C27832] text-[#161412]' : 'text-[#A99F93] hover:text-white'
                }`}
              >
                {tab === 'ALL' ? `All (${paymentsList.length})` : tab === 'LIVE' ? 'Live Only' : 'Demo Only'}
              </button>
            ))}
          </div>
        </div>
        {filteredPayments.length === 0 ? (
          <p className="text-xs text-[#8C8277]">No payment records in this view yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#8C8277] border-b border-[#2A2622]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Invoice / Reference</th>
                  <th className="py-2 pr-4 font-medium">Mode</th>
                  <th className="py-2 pr-4 font-medium">Date & Time</th>
                  <th className="py-2 pr-4 font-medium">Method</th>
                  <th className="py-2 pr-4 font-medium text-right">Amount</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
                {filteredPayments.map((p) => {
                  const demo = isDemoPayment(p);
                  return (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4">
                        <p className="font-mono text-[#E2B072]">{p.invoiceNumber}</p>
                        {p.gatewayPaymentId && (
                          <p className="font-mono text-[10px] text-[#8C8277]">{p.gatewayPaymentId}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        {demo ? (
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#33240F] text-[#F5C16C] border border-[#8C5B19]">
                            DEMO MODE
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#132A1C] text-[#86D99C] border border-[#245A37]">
                            LIVE
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#9C9186] tabular-nums">
                        {formatIndianDateTime(p.paidAt)}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px]">{p.method}</td>
                      <td className="py-2.5 pr-4 font-mono text-right tabular-nums">{formatINR(p.amount)}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px]">
                        <span
                          className={
                            p.status === 'DEMO_FAILED' || p.status === 'FAILED'
                              ? 'text-[#F09A8A]'
                              : p.status === 'DEMO_PAID'
                              ? 'text-[#F5C16C]'
                              : p.status === 'REFUNDED'
                              ? 'text-[#A99F93]'
                              : 'text-[#86D99C]'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-3">
                        {(p.status === 'VERIFIED' || p.status === 'DEMO_PAID') && (
                          <button
                            type="button"
                            onClick={() => setReceiptData({ payment: p })}
                            className="inline-flex items-center gap-1 text-[11px] text-[#E2B072] hover:underline cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Receipt</span>
                          </button>
                        )}
                        {p.status === 'VERIFIED' && !demo && (
                          <button
                            type="button"
                            onClick={() => refundPayment(p)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#E39686] hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Refund</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Printable GST Digital Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white text-[#1A1714] rounded-xl p-6 space-y-4">
            <div className="text-center border-b border-dashed border-[#CFC5B8] pb-3">
              {isDemoPayment(receiptData.payment) && (
                <p className="inline-block mb-2 px-2.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] rounded font-mono text-[10px] font-bold uppercase tracking-wider">
                  DEMO PAYMENT RECEIPT — NO REAL MONEY CHARGED
                </p>
              )}
              <h3 className="font-serif text-2xl font-bold">{restaurant?.name || 'Venkatgiri Restaurant'}</h3>
              <p className="text-xs text-[#574E46]">{restaurant?.address}, {restaurant?.city}</p>
              {restaurant?.gstNumber && <p className="text-xs font-mono mt-0.5">GSTIN: {restaurant.gstNumber}</p>}
              <p className="font-mono text-xs font-semibold mt-2">
                {isDemoPayment(receiptData.payment) ? 'DEMO RECEIPT' : 'TAX INVOICE'} · {receiptData.payment.invoiceNumber}
              </p>
            </div>

            <div className="text-xs space-y-1">
              {receiptData.bill && (
                <p>Table: {receiptData.bill.table.label} ({receiptData.bill.table.section})</p>
              )}
              <p>Date: {formatIndianDateTime(receiptData.payment.paidAt)}</p>
              <p>Payment Mode: {receiptData.payment.method}</p>
              {receiptData.payment.gatewayPaymentId && (
                <p className="font-mono text-[11px] text-[#574E46]">Ref: {receiptData.payment.gatewayPaymentId}</p>
              )}
            </div>

            {receiptData.bill && (
              <div className="border-y border-dashed border-[#CFC5B8] py-3 space-y-1.5 text-xs">
                {receiptData.bill.orders.flatMap((o) => o.items).map((l) => (
                  <div key={l.id} className="flex justify-between">
                    <span>{l.quantity}× {l.itemName}</span>
                    <span className="font-mono tabular-nums">{formatINR(l.lineTotal)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1 text-xs">
              {receiptData.bill && (
                <>
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatINR(receiptData.bill.totals.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST</span>
                    <span className="font-mono tabular-nums">{formatINR(receiptData.bill.totals.gstAmount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-base font-bold pt-2 border-t border-[#E5DDD0]">
                <span>{isDemoPayment(receiptData.payment) ? 'Demo Total Paid' : 'Total Paid'}</span>
                <span className="font-mono tabular-nums">{formatINR(receiptData.payment.amount)}</span>
              </div>
            </div>

            <div className="flex gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 bg-[#1A1714] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="px-4 py-2 text-xs font-medium border border-[#D4C8B8] rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== SMART INVENTORY & RECIPE STOCK ====================

export const AdminInventoryPanel: React.FC = () => {
  const { apiFetch, dbUser } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [ingredientsList, setIngredientsList] = useState<IngredientRecord[]>([]);
  const [transactions, setTransactions] = useState<
    Array<{
      id: number;
      ingredientName: string;
      unit: string;
      type: string;
      quantityDelta: string;
      notes: string;
      createdAt: string;
    }>
  >([]);
  const [valuation, setValuation] = useState(0);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [txIngredientId, setTxIngredientId] = useState<number>(0);
  const [txType, setTxType] = useState<'PURCHASE' | 'WASTAGE' | 'ADJUSTMENT'>('PURCHASE');
  const [txQty, setTxQty] = useState('');
  const [txNotes, setTxNotes] = useState('');

  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('kg');
  const [newStock, setNewStock] = useState('10');
  const [newReorder, setNewReorder] = useState('3');
  const [newCost, setNewCost] = useState('100');
  const [newSupplier, setNewSupplier] = useState('');

  const [editingIng, setEditingIng] = useState<IngredientRecord | null>(null);

  const canWriteIngredients =
    dbUser?.role === 'OWNER' || dbUser?.role === 'MANAGER' || dbUser?.role === 'INVENTORY_STAFF';
  const canDeleteIngredients = dbUser?.role === 'OWNER' || dbUser?.role === 'MANAGER';

  const loadInventory = useCallback(async () => {
    try {
      const res = await apiFetch<{
        ingredients: IngredientRecord[];
        transactions: typeof transactions;
        totalValuation: number;
      }>('/api/admin/inventory');
      setIngredientsList(res.ingredients || []);
      setTransactions(res.transactions || []);
      setValuation(res.totalValuation || 0);
      if (res.ingredients?.length > 0 && txIngredientId === 0) {
        setTxIngredientId(res.ingredients[0].id);
      }
    } catch (err) {
      console.error(err);
    }
  }, [apiFetch, txIngredientId]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredientsList.filter((i) => {
      const isLow = Number(i.currentStock) <= Number(i.reorderLevel);
      if (lowStockOnly && !isLow) return false;
      if (q && !`${i.name} ${i.supplierName} ${i.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [ingredientsList, search, lowStockOnly]);

  const submitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txIngredientId || !txQty) return;
    try {
      await apiFetch('/api/admin/inventory/transaction', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId: txIngredientId,
          type: txType,
          quantity: Number(txQty),
          notes: txNotes,
        }),
      });
      setTxQty('');
      setTxNotes('');
      notify(`Stock ${txType.toLowerCase()} recorded.`, 'success');
      await loadInventory();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to record stock transaction.', 'error');
    }
  };

  const addIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await apiFetch('/api/admin/inventory/ingredients', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          unit: newUnit,
          currentStock: Number(newStock),
          reorderLevel: Number(newReorder),
          unitCost: Number(newCost),
          supplierName: newSupplier,
        }),
      });
      setNewName('');
      setNewSupplier('');
      notify('New ingredient added to inventory.', 'success');
      await loadInventory();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to add ingredient.', 'error');
    }
  };

  const saveEditIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIng) return;
    try {
      await apiFetch(`/api/admin/inventory/ingredients/${editingIng.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingIng.name,
          unit: editingIng.unit,
          reorderLevel: Number(editingIng.reorderLevel),
          unitCost: Number(editingIng.unitCost),
          supplierName: editingIng.supplierName,
          expiryDate: editingIng.expiryDate,
        }),
      });
      setEditingIng(null);
      notify('Ingredient updated.', 'success');
      await loadInventory();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update ingredient.', 'error');
    }
  };

  const deleteIngredient = async (ing: IngredientRecord) => {
    const ok = await confirm({
      title: `Delete "${ing.name}"?`,
      message: 'This removes the ingredient and its movement history from inventory.',
      confirmLabel: 'Delete Ingredient',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/inventory/ingredients/${ing.id}`, { method: 'DELETE' });
      notify(`Deleted ${ing.name}.`, 'info');
      await loadInventory();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to delete ingredient.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Inventory & Smart Stock Control</h2>
          <p className="text-xs text-[#9C9186] mt-0.5">
            Automatically deducts linked recipe ingredients when kitchen orders reach Ready/Served.
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-[#9C9186]">Total Stock Valuation</p>
          <p className="font-mono text-xl font-semibold text-[#E2B072] tabular-nums">{formatINR(valuation)}</p>
        </div>
      </div>

      {/* Record Stock Transaction + Add Ingredient */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={submitTransaction} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
          <h3 className="font-serif text-xl text-[#FAF7F2]">Record Purchase / Wastage / Adjustment</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={txIngredientId}
              onChange={(e) => setTxIngredientId(Number(e.target.value))}
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            >
              {ingredientsList.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.unit})
                </option>
              ))}
            </select>
            <select
              value={txType}
              onChange={(e) => setTxType(e.target.value as 'PURCHASE' | 'WASTAGE' | 'ADJUSTMENT')}
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            >
              <option value="PURCHASE">Purchase (+ Stock)</option>
              <option value="WASTAGE">Wastage (- Stock)</option>
              <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <input
              type="number"
              step="0.1"
              required
              value={txQty}
              onChange={(e) => setTxQty(e.target.value)}
              placeholder="Quantity"
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
            />
            <input
              type="text"
              value={txNotes}
              onChange={(e) => setTxNotes(e.target.value)}
              placeholder="Reason / Supplier invoice #"
              className="col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg cursor-pointer"
          >
            Update Stock Ledger
          </button>
        </form>

        {canWriteIngredients && (
          <form onSubmit={addIngredient} className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
            <h3 className="font-serif text-xl text-[#FAF7F2]">Add New Ingredient</h3>
            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ingredient Name"
                className="col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
              />
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Unit (kg/L)"
                className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
              />
            </div>
            <div className="grid grid-cols-4 gap-2">
              <input
                type="number"
                step="0.1"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                placeholder="Stock"
                className="px-2.5 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
              />
              <input
                type="number"
                step="0.1"
                value={newReorder}
                onChange={(e) => setNewReorder(e.target.value)}
                placeholder="Reorder"
                className="px-2.5 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
              />
              <input
                type="number"
                value={newCost}
                onChange={(e) => setNewCost(e.target.value)}
                placeholder="Cost ₹"
                className="px-2.5 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
              />
              <input
                type="text"
                value={newSupplier}
                onChange={(e) => setNewSupplier(e.target.value)}
                placeholder="Supplier"
                className="px-2.5 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[#FAF7F2] text-[#161412] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Ingredient</span>
            </button>
          </form>
        )}
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ingredients or suppliers..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#171513] border border-[#2C2722] rounded-lg text-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
            lowStockOnly
              ? 'bg-[#331B18] border-[#7D352C] text-[#F09A8A]'
              : 'bg-[#171513] border-[#2C2722] text-[#BFB5A8]'
          }`}
        >
          {lowStockOnly ? 'Showing Low Stock Only' : 'Filter: Low Stock Only'}
        </button>
      </div>

      {/* Ingredients Table */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[#8C8277] border-b border-[#2A2622]">
            <tr>
              <th className="py-2 pr-4 font-medium">Ingredient</th>
              <th className="py-2 pr-4 font-medium">Supplier</th>
              <th className="py-2 pr-4 font-medium text-right">Stock</th>
              <th className="py-2 pr-4 font-medium text-right">Reorder At</th>
              <th className="py-2 pr-4 font-medium text-right">Unit Cost</th>
              <th className="py-2 pr-4 font-medium">Expiry</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              {canWriteIngredients && <th className="py-2 font-medium text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
            {filteredIngredients.map((ing) => {
              const low = Number(ing.currentStock) <= Number(ing.reorderLevel);
              return (
                <tr key={ing.id}>
                  <td className="py-2.5 pr-4 font-medium text-[#FAF7F2]">{ing.name}</td>
                  <td className="py-2.5 pr-4 text-[#9C9186]">{ing.supplierName || '—'}</td>
                  <td className="py-2.5 pr-4 font-mono text-right tabular-nums">
                    {Number(ing.currentStock).toFixed(2)} {ing.unit}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-right text-[#9C9186] tabular-nums">
                    {Number(ing.reorderLevel).toFixed(2)} {ing.unit}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-right tabular-nums">{formatINR(ing.unitCost)}</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-[#9C9186]">{ing.expiryDate || '—'}</td>
                  <td className="py-2.5 pr-4">
                    {low ? (
                      <span className="inline-flex items-center gap-1 text-[#F09A8A] font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Low Stock</span>
                      </span>
                    ) : (
                      <span className="text-[#8EC582]">Nominal</span>
                    )}
                  </td>
                  {canWriteIngredients && (
                    <td className="py-2.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setEditingIng({ ...ing })}
                        className="p-1 text-[#E2B072] hover:bg-[#24201C] rounded cursor-pointer"
                        title="Edit ingredient"
                      >
                        <Pencil className="w-3.5 h-3.5 inline" />
                      </button>
                      {canDeleteIngredients && (
                        <button
                          type="button"
                          onClick={() => deleteIngredient(ing)}
                          className="p-1 text-[#D9887D] hover:bg-[#2B1715] rounded cursor-pointer"
                          title="Delete ingredient"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent Auto-Deduction & Purchase Ledger */}
      <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-3">
        <h3 className="font-serif text-xl text-[#FAF7F2]">Stock Movement Ledger</h3>
        {transactions.length === 0 ? (
          <p className="text-xs text-[#8C8277]">No stock movements logged yet.</p>
        ) : (
          <div className="divide-y divide-[#231F1B] text-xs">
            {transactions.slice(0, 15).map((tx) => (
              <div key={tx.id} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-[#E2B072] mr-2">{tx.type}</span>
                  <span className="text-[#FAF7F2] font-medium">{tx.ingredientName}</span>
                  <span className="text-[#9C9186] ml-2">{tx.notes}</span>
                </div>
                <span className="font-mono tabular-nums text-[#E5DDD2] shrink-0">
                  {Number(tx.quantityDelta) > 0 ? '+' : ''}
                  {Number(tx.quantityDelta).toFixed(2)} {tx.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Ingredient Modal */}
      {editingIng && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={saveEditIngredient}
            className="w-full max-w-md bg-[#161412] border border-[#2C2722] rounded-xl p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl text-[#FAF7F2]">Edit Ingredient</h3>
              <button type="button" onClick={() => setEditingIng(null)} className="text-[#9C9186] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2 space-y-1">
                <span className="text-[#9C9186]">Name</span>
                <input
                  type="text"
                  required
                  value={editingIng.name}
                  onChange={(e) => setEditingIng({ ...editingIng, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Unit</span>
                <input
                  type="text"
                  value={editingIng.unit}
                  onChange={(e) => setEditingIng({ ...editingIng, unit: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Reorder Threshold</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingIng.reorderLevel}
                  onChange={(e) => setEditingIng({ ...editingIng, reorderLevel: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Unit Cost (₹)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editingIng.unitCost}
                  onChange={(e) => setEditingIng({ ...editingIng, unitCost: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Expiry Date</span>
                <input
                  type="text"
                  value={editingIng.expiryDate || ''}
                  onChange={(e) => setEditingIng({ ...editingIng, expiryDate: e.target.value })}
                  placeholder="YYYY-MM-DD"
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-[#9C9186]">Supplier Name</span>
                <input
                  type="text"
                  value={editingIng.supplierName || ''}
                  onChange={(e) => setEditingIng({ ...editingIng, supplierName: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingIng(null)}
                className="px-4 py-2 border border-[#302B26] rounded-lg text-[#D8CFC2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#C27832] text-[#141210] font-semibold rounded-lg cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ==================== MENU MANAGER & OWNER APPROVAL ====================

export const AdminMenuPanel: React.FC = () => {
  const { categories, menuItems, apiFetch, refreshBootstrap, dbUser } = useApp();
  const { notify, confirm } = useDashboardFeedback();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<number | 'ALL'>('ALL');
  const [editingPrice, setEditingPrice] = useState<Record<number, string>>({});
  const [approvingAll, setApprovingAll] = useState(false);

  // Add item state
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 1);
  const [price, setPrice] = useState('150');
  const [description, setDescription] = useState('');

  // Category manager state
  const [showCatMgr, setShowCatMgr] = useState(false);
  const [catName, setCatName] = useState('');
  const [catStation, setCatStation] = useState('TANDOOR_NORTH');

  // Edit dish modal
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (catFilter !== 'ALL' && item.categoryId !== catFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, catFilter, search]);

  const patchItem = async (id: number, body: Record<string, unknown>, msg?: string) => {
    try {
      await apiFetch(`/api/admin/menu/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await refreshBootstrap();
      if (msg) notify(msg, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to update dish.', 'error');
    }
  };

  const deleteItem = async (item: MenuItem) => {
    const ok = await confirm({
      title: `Delete "${item.name}"?`,
      message: 'This removes the dish from the live digital menu. Past order history remains intact.',
      confirmLabel: 'Delete Dish',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/menu/items/${item.id}`, { method: 'DELETE' });
      await refreshBootstrap();
      notify(`Deleted "${item.name}".`, 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to delete dish.', 'error');
    }
  };

  const saveEditedItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    await patchItem(
      editingItem.id,
      {
        name: editingItem.name,
        categoryId: editingItem.categoryId,
        price: Number(editingItem.price),
        description: editingItem.description,
        spiceLevel: editingItem.spiceLevel,
        prepTimeMins: Number(editingItem.prepTimeMins),
        kitchenStation: editingItem.kitchenStation,
        portionSize: editingItem.portionSize,
      },
      `Saved changes to "${editingItem.name}".`
    );
    setEditingItem(null);
  };

  const approveAll = async () => {
    setApprovingAll(true);
    try {
      await apiFetch('/api/admin/menu/approve-all', { method: 'POST' });
      await refreshBootstrap();
      notify('All menu items approved by Owner.', 'success');
    } finally {
      setApprovingAll(false);
    }
  };

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await apiFetch('/api/admin/menu/items', {
        method: 'POST',
        body: JSON.stringify({
          name,
          categoryId,
          price: Number(price),
          description,
        }),
      });
      setName('');
      setDescription('');
      await refreshBootstrap();
      notify(`Added "${name}" to the menu.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to create menu item.', 'error');
    }
  };

  const createCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await apiFetch('/api/admin/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName, kitchenStation: catStation }),
      });
      setCatName('');
      await refreshBootstrap();
      notify(`Category "${catName}" created.`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to create category.', 'error');
    }
  };

  const deleteCategory = async (id: number, label: string) => {
    const ok = await confirm({
      title: `Delete Category "${label}"?`,
      message: 'Categories can only be deleted when no menu dishes are assigned to them.',
      confirmLabel: 'Delete Category',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/menu/categories/${id}`, { method: 'DELETE' });
      await refreshBootstrap();
      notify(`Deleted category "${label}".`, 'info');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to delete category.', 'error');
    }
  };

  const approvedCount = menuItems.filter((m) => m.isOwnerApproved).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#FAF7F2]">Menu & Category Management</h2>
          <p className="text-xs text-[#9C9186] mt-0.5 tabular-nums">
            {approvedCount} of {menuItems.length} dishes owner-approved · {categories.length} categories
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCatMgr((v) => !v)}
            className="px-3.5 py-2 text-xs font-medium bg-[#1D1A17] border border-[#302B26] text-[#E5DDD2] rounded-lg hover:border-[#C27832] flex items-center gap-1.5 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>{showCatMgr ? 'Hide Categories' : 'Manage Categories'}</span>
          </button>
          {dbUser?.role === 'OWNER' && (
            <button
              type="button"
              disabled={approvingAll}
              onClick={approveAll}
              className="px-4 py-2 text-xs font-semibold bg-[#2E7D47] text-white rounded-lg hover:bg-[#25693B] flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{approvingAll ? 'Approving...' : 'Owner Approve Entire Menu'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Manager */}
      {showCatMgr && (
        <div className="p-5 bg-[#171513] border border-[#2A2622] rounded-xl space-y-4">
          <h3 className="font-serif text-xl text-[#FAF7F2]">Menu Categories</h3>
          <form onSubmit={createCategory} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Category Name (e.g. Jain Specials)"
              className="sm:col-span-2 px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            />
            <select
              value={catStation}
              onChange={(e) => setCatStation(e.target.value)}
              className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
            >
              <option value="SOUTH_INDIAN">South Indian Station</option>
              <option value="TANDOOR_NORTH">Tandoor / North Indian</option>
              <option value="CHINESE_WOK">Chinese Wok</option>
              <option value="BEVERAGES">Beverages & Desserts</option>
            </select>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg cursor-pointer"
            >
              + Add Category
            </button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {categories.map((c) => {
              const count = menuItems.filter((m) => m.categoryId === c.id).length;
              return (
                <div
                  key={c.id}
                  className="px-3 py-2 bg-[#12100E] border border-[#26221E] rounded-lg flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-[#FAF7F2] font-medium">{c.name}</p>
                    <p className="text-[11px] text-[#8C8277]">
                      {c.kitchenStation.replace('_', ' ')} · {count} dish(es)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteCategory(c.id, c.name)}
                    className="p-1.5 text-[#D9887D] hover:bg-[#2B1715] rounded cursor-pointer"
                    title="Delete empty category"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Dish Form */}
      <form onSubmit={createItem} className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New Dish Name"
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
        />
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(Number(e.target.value))}
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Price ₹"
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description"
          className="px-3 py-2 text-xs bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
        />
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold bg-[#C27832] text-[#161412] rounded-lg cursor-pointer"
        >
          + Add Dish
        </button>
      </form>

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8C8277] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter dishes..."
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

      {/* Menu Table */}
      <div className="p-4 bg-[#171513] border border-[#2A2622] rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[#8C8277] border-b border-[#2A2622]">
            <tr>
              <th className="py-2 pr-4 font-medium">Dish</th>
              <th className="py-2 pr-4 font-medium">Price (₹)</th>
              <th className="py-2 pr-4 font-medium">Availability</th>
              <th className="py-2 pr-4 font-medium">Owner Approval</th>
              <th className="py-2 pr-4 font-medium">Highlight</th>
              <th className="py-2 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#231F1B] text-[#E5DDD2]">
            {filtered.map((item) => (
              <tr key={item.id}>
                <td className="py-2.5 pr-4">
                  <p className="font-medium text-[#FAF7F2]">{item.name}</p>
                  <p className="text-[11px] text-[#8C8277] truncate max-w-xs">{item.description}</p>
                </td>
                <td className="py-2.5 pr-4">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={editingPrice[item.id] ?? Number(item.price)}
                      onChange={(e) => setEditingPrice((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      className="w-20 px-2 py-1 bg-[#100F0E] border border-[#302B26] rounded font-mono text-white"
                    />
                    {editingPrice[item.id] !== undefined && (
                      <button
                        type="button"
                        onClick={async () => {
                          await patchItem(item.id, { price: Number(editingPrice[item.id]) }, 'Price updated.');
                          setEditingPrice((prev) => {
                            const copy = { ...prev };
                            delete copy[item.id];
                            return copy;
                          });
                        }}
                        className="p-1 bg-[#C27832] text-[#161412] rounded cursor-pointer"
                        title="Save price"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
                <td className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() => patchItem(item.id, { isAvailable: !item.isAvailable }, 'Availability updated.')}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      item.isAvailable ? 'bg-[#1D3222] text-[#8EC582]' : 'bg-[#311B19] text-[#F09A8A]'
                    }`}
                  >
                    {item.isAvailable ? 'Available' : 'Sold Out'}
                  </button>
                </td>
                <td className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() =>
                      patchItem(item.id, { isOwnerApproved: !item.isOwnerApproved }, 'Approval updated.')
                    }
                    className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      item.isOwnerApproved ? 'bg-[#1E2E24] text-[#8EC582]' : 'bg-[#2C2419] text-[#E2B072]'
                    }`}
                  >
                    {item.isOwnerApproved ? 'Approved' : 'Draft / Pending'}
                  </button>
                </td>
                <td className="py-2.5 pr-4">
                  <button
                    type="button"
                    onClick={() => patchItem(item.id, { isBestseller: !item.isBestseller })}
                    className="text-[11px] text-[#BFB5A8] hover:text-[#E2B072] cursor-pointer"
                  >
                    {item.isBestseller ? '★ Best Seller' : 'Mark Best Seller'}
                  </button>
                </td>
                <td className="py-2.5 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem({ ...item })}
                    className="p-1 text-[#E2B072] hover:bg-[#24201C] rounded cursor-pointer"
                    title="Edit dish details"
                  >
                    <Pencil className="w-3.5 h-3.5 inline" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteItem(item)}
                    className="p-1 text-[#D9887D] hover:bg-[#2B1715] rounded cursor-pointer"
                    title="Delete dish"
                  >
                    <Trash2 className="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit Dish Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={saveEditedItem}
            className="w-full max-w-lg bg-[#161412] border border-[#2C2722] rounded-xl p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl text-[#FAF7F2]">Edit Menu Item</h3>
              <button type="button" onClick={() => setEditingItem(null)} className="text-[#9C9186] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2 space-y-1">
                <span className="text-[#9C9186]">Dish Name</span>
                <input
                  type="text"
                  required
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Category</span>
                <select
                  value={editingItem.categoryId}
                  onChange={(e) => setEditingItem({ ...editingItem, categoryId: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Price (₹)</span>
                <input
                  type="number"
                  required
                  value={editingItem.price}
                  onChange={(e) => setEditingItem({ ...editingItem, price: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Spice Level</span>
                <select
                  value={editingItem.spiceLevel}
                  onChange={(e) => setEditingItem({ ...editingItem, spiceLevel: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                >
                  <option value="MILD">Mild</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="SPICY">Spicy</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Kitchen Station</span>
                <select
                  value={editingItem.kitchenStation}
                  onChange={(e) => setEditingItem({ ...editingItem, kitchenStation: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                >
                  <option value="SOUTH_INDIAN">South Indian</option>
                  <option value="TANDOOR_NORTH">Tandoor / North</option>
                  <option value="CHINESE_WOK">Chinese Wok</option>
                  <option value="BEVERAGES">Beverages</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Prep Time (mins)</span>
                <input
                  type="number"
                  value={editingItem.prepTimeMins}
                  onChange={(e) => setEditingItem({ ...editingItem, prepTimeMins: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9C9186]">Portion Size</span>
                <input
                  type="text"
                  value={editingItem.portionSize}
                  onChange={(e) => setEditingItem({ ...editingItem, portionSize: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-[#9C9186]">Description</span>
                <textarea
                  rows={2}
                  value={editingItem.description}
                  onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                  className="w-full px-3 py-2 bg-[#100F0E] border border-[#302B26] rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 border border-[#302B26] rounded-lg text-[#D8CFC2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#C27832] text-[#141210] font-semibold rounded-lg cursor-pointer"
              >
                Save Dish
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
