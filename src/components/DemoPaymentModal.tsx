import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  Loader2,
  Printer,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { formatINR, formatIndianDateTime } from '../utils/format';

export type DemoPaymentMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET';
export type DemoFailureReason = 'BANK_DECLINED' | 'INSUFFICIENT_FUNDS' | 'UPI_TIMEOUT' | 'USER_CANCELLED';

export interface DemoPaymentReceipt {
  invoiceNumber: string;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  method: string;
  amount: string | number;
  status: string;
  paidAt: string;
  orderNumbers: string[];
  estimatedPrepMins?: number;
  subtotal?: number;
  gstAmount?: number;
  discountAmount?: number;
}

export interface DemoPaymentExecutionResult {
  outcome: 'SUCCESS' | 'FAILURE';
  failureCode?: string;
  failureMessage?: string;
  referenceId?: string;
  receipt?: DemoPaymentReceipt;
}

interface DemoPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  amount: number;
  itemSummary: string;
  restaurantName?: string;
  onExecute: (params: {
    outcome: 'SUCCESS' | 'FAILURE';
    simulatedMethod: DemoPaymentMethod;
    failureReason: DemoFailureReason;
  }) => Promise<DemoPaymentExecutionResult>;
  onSuccessComplete?: (receipt: DemoPaymentReceipt) => void;
}

const DEMO_METHODS: Array<{ id: DemoPaymentMethod; label: string; detail: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'UPI', label: 'Demo UPI', detail: 'venkatgiri@demoupi', icon: Smartphone },
  { id: 'CARD', label: 'Demo Card', detail: 'Test Visa •••• 4242', icon: CreditCard },
  { id: 'NETBANKING', label: 'Demo NetBanking', detail: 'Sandbox Bank', icon: Building2 },
  { id: 'WALLET', label: 'Demo Wallet', detail: 'Test Wallet Balance', icon: Wallet },
];

const FAILURE_OPTIONS: Array<{ id: DemoFailureReason; label: string }> = [
  { id: 'BANK_DECLINED', label: 'Bank Declined Authorization' },
  { id: 'INSUFFICIENT_FUNDS', label: 'Insufficient Account Balance' },
  { id: 'UPI_TIMEOUT', label: 'UPI Collect Timed Out' },
  { id: 'USER_CANCELLED', label: 'Cancelled by Customer' },
];

export const DemoPaymentModal: React.FC<DemoPaymentModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  amount,
  itemSummary,
  restaurantName = 'Venkatgiri Restaurant',
  onExecute,
  onSuccessComplete,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<DemoPaymentMethod>('UPI');
  const [failureReason, setFailureReason] = useState<DemoFailureReason>('BANK_DECLINED');
  const [step, setStep] = useState<'SELECT' | 'PROCESSING' | 'FAILED' | 'SUCCESS'>('SELECT');
  const [processingTarget, setProcessingTarget] = useState<'SUCCESS' | 'FAILURE'>('SUCCESS');
  const [errorResult, setErrorResult] = useState<{ code: string; message: string; referenceId?: string } | null>(null);
  const [receipt, setReceipt] = useState<DemoPaymentReceipt | null>(null);
  const [unexpectedError, setUnexpectedError] = useState('');

  if (!isOpen) return null;

  const resetAndClose = () => {
    setStep('SELECT');
    setErrorResult(null);
    setReceipt(null);
    setUnexpectedError('');
    onClose();
  };

  const runSimulation = async (outcome: 'SUCCESS' | 'FAILURE') => {
    setUnexpectedError('');
    setProcessingTarget(outcome);
    setStep('PROCESSING');
    try {
      // Brief deliberate delay so the tester experiences realistic gateway feedback
      const [result] = await Promise.all([
        onExecute({ outcome, simulatedMethod: selectedMethod, failureReason }),
        new Promise((resolve) => setTimeout(resolve, 650)),
      ]);

      if (result.outcome === 'SUCCESS' && result.receipt) {
        setReceipt(result.receipt);
        setStep('SUCCESS');
        if (onSuccessComplete) {
          onSuccessComplete(result.receipt);
        }
      } else {
        setErrorResult({
          code: result.failureCode || 'DEMO_PAYMENT_FAILED',
          message:
            result.failureMessage ||
            'Simulated payment failed. No real money was charged and your order/bill remains unpaid.',
          referenceId: result.referenceId,
        });
        setStep('FAILED');
      }
    } catch (err: unknown) {
      setUnexpectedError(err instanceof Error ? err.message : 'Unable to complete demo simulation.');
      setStep('SELECT');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-[#FAF7F2] text-[#1A1714] border border-[#D8CBB8] rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Unmistakable DEMO PAYMENT MODE Banner */}
        <div className="bg-[#78350F] text-[#FEF3C7] px-5 py-2.5 flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <FlaskConical className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span>Demo Payment Mode · Sandbox Only</span>
          </div>
          <span className="text-[11px] text-[#FDE68A] font-medium">No Real Money Charged</span>
        </div>

        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E5DDD0] flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">{title}</h2>
            <p className="text-xs text-[#6F655B] mt-0.5">{subtitle}</p>
          </div>
          {step !== 'PROCESSING' && (
            <button
              type="button"
              onClick={resetAndClose}
              className="p-1.5 rounded-lg text-[#574E46] hover:bg-[#EFE8DC] cursor-pointer no-print"
              aria-label="Close demo payment modal"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* STEP 1: SELECT METHOD & SIMULATE OUTCOME */}
          {step === 'SELECT' && (
            <>
              <div className="p-4 bg-white border border-[#E5DDD0] rounded-xl flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#7D7267]">{itemSummary}</p>
                  <p className="text-[11px] text-[#9A5B1F] mt-0.5">
                    Separate from Live Razorpay · Zero financial deduction
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-[#7D7267]">Simulated Total</p>
                  <p className="font-mono text-xl font-bold text-[#1A1714] tabular-nums">{formatINR(amount)}</p>
                </div>
              </div>

              {/* Simulated Payment Instrument */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#574E46] uppercase tracking-wider">
                  1. Choose Demo Payment Method
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {DEMO_METHODS.map((m) => {
                    const Icon = m.icon;
                    const active = selectedMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMethod(m.id)}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1A1714] text-[#FAF7F2] border-[#1A1714]'
                            : 'bg-white text-[#1A1714] border-[#DED4C5] hover:border-[#B45309]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 ${active ? 'text-[#E2B072]' : 'text-[#9A5B1F]'}`} />
                          <span className="text-xs font-semibold">{m.label}</span>
                        </div>
                        <p className={`text-[11px] mt-1 font-mono ${active ? 'text-[#BFB5A8]' : 'text-[#7D7267]'}`}>
                          {m.detail}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Failure Scenario Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#574E46] uppercase tracking-wider block">
                  2. Failure Reason (If Testing Failed Payment)
                </label>
                <select
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value as DemoFailureReason)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#DED4C5] rounded-lg text-[#1A1714]"
                >
                  {FAILURE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {unexpectedError && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C]">
                  {unexpectedError}
                </div>
              )}

              {/* Explicit Simulation Actions */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => runSimulation('SUCCESS')}
                  className="w-full py-3 px-4 bg-[#1E6B38] hover:bg-[#17552C] text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simulate Successful Payment ({formatINR(amount)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => runSimulation('FAILURE')}
                  className="w-full py-2.5 px-4 bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Simulate Failed Payment</span>
                </button>
              </div>

              <div className="flex items-start gap-2 pt-2 border-t border-[#EAE2D6] text-[11px] text-[#6F655B]">
                <ShieldCheck className="w-4 h-4 text-[#9A5B1F] shrink-0 mt-0.5" />
                <span>
                  Demo mode runs strictly against isolated sandbox routes so you can verify checkout, kitchen dispatch,
                  and GST receipts now. Live Razorpay stays separate until you add real credentials later.
                </span>
              </div>
            </>
          )}

          {/* STEP 2: PROCESSING */}
          {step === 'PROCESSING' && (
            <div className="py-10 text-center space-y-4">
              <Loader2 className="w-10 h-10 text-[#B45309] animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="font-serif text-2xl font-semibold text-[#1A1714]">
                  {processingTarget === 'SUCCESS'
                    ? 'Authorizing Demo Payment...'
                    : 'Simulating Payment Decline...'}
                </p>
                <p className="text-xs text-[#6F655B]">
                  Running isolated sandbox check via DEMO_{selectedMethod} · No real gateway contacted
                </p>
              </div>
            </div>
          )}

          {/* STEP 3A: SIMULATED FAILURE */}
          {step === 'FAILED' && errorResult && (
            <div className="space-y-5">
              <div className="p-5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-center space-y-2.5">
                <div className="w-11 h-11 rounded-full bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#991B1B]">
                  Simulated Payment Failed · {errorResult.code}
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">Payment Could Not Be Completed</h3>
                <p className="text-xs text-[#7F1D1D] leading-relaxed">{errorResult.message}</p>
                {errorResult.referenceId && (
                  <p className="font-mono text-[11px] text-[#991B1B] pt-1">
                    Demo Attempt Ref: {errorResult.referenceId}
                  </p>
                )}
              </div>

              <div className="p-3.5 bg-white border border-[#E5DDD0] rounded-lg text-xs text-[#574E46] space-y-1">
                <p className="font-semibold text-[#1A1714]">What happened in this test:</p>
                <p>• No real money was charged or deducted.</p>
                <p>• The order/bill was NOT marked paid, and the failed attempt was logged in Admin Billing.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrorResult(null);
                    setStep('SELECT');
                  }}
                  className="py-2.5 px-4 bg-[#1A1714] text-white text-xs font-semibold rounded-xl hover:bg-[#9A5B1F] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Demo Payment</span>
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="py-2.5 px-4 bg-white border border-[#D4C8B8] text-[#1A1714] text-xs font-semibold rounded-xl hover:border-[#1A1714] transition-colors cursor-pointer"
                >
                  Cancel / Pay Later
                </button>
              </div>
            </div>
          )}

          {/* STEP 3B: SIMULATED SUCCESS & ORDER CONFIRMATION RECEIPT */}
          {step === 'SUCCESS' && receipt && (
            <div className="space-y-4">
              <div className="p-4 bg-[#EDF7F0] border border-[#B7DFC2] rounded-xl text-center space-y-1.5">
                <CheckCircle2 className="w-9 h-9 text-[#1E6B38] mx-auto" />
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1E6B38]">
                  Demo Payment Confirmed · {receipt.status}
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">
                  Payment Simulated & Order Confirmed
                </h3>
                {receipt.estimatedPrepMins && (
                  <p className="text-xs text-[#2D5A3B]">
                    Dispatched to kitchen · Estimated preparation time ~{receipt.estimatedPrepMins} mins
                  </p>
                )}
              </div>

              {/* Printable Demo Receipt Card */}
              <div className="p-5 bg-white border border-dashed border-[#C7B8A3] rounded-xl space-y-3 text-xs">
                <div className="text-center border-b border-dashed border-[#DFD5C6] pb-3 space-y-1">
                  <p className="inline-block px-2.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] rounded font-mono text-[10px] font-bold uppercase tracking-wider">
                    DEMO TRANSACTION — NO REAL MONEY CHARGED
                  </p>
                  <p className="font-serif text-xl font-bold text-[#1A1714] pt-1">{restaurantName}</p>
                  <p className="font-mono text-[11px] font-semibold text-[#9A5B1F]">{receipt.invoiceNumber}</p>
                </div>

                <div className="space-y-1.5 text-[#574E46]">
                  {receipt.orderNumbers.length > 0 && (
                    <div className="flex justify-between">
                      <span>Order Number(s)</span>
                      <span className="font-mono font-semibold text-[#1A1714]">{receipt.orderNumbers.join(', ')}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Demo Payment ID</span>
                    <span className="font-mono text-[#1A1714]">{receipt.gatewayPaymentId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Simulated Method</span>
                    <span className="font-mono text-[#1A1714]">{receipt.method}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Timestamp</span>
                    <span className="font-mono tabular-nums text-[#1A1714]">{formatIndianDateTime(receipt.paidAt)}</span>
                  </div>
                  {receipt.subtotal !== undefined && (
                    <div className="flex justify-between pt-2 border-t border-[#EFE8DC]">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatINR(receipt.subtotal)}</span>
                    </div>
                  )}
                  {receipt.discountAmount !== undefined && receipt.discountAmount > 0 && (
                    <div className="flex justify-between text-[#1E6B38]">
                      <span>Coupon Discount</span>
                      <span className="font-mono tabular-nums">-{formatINR(receipt.discountAmount)}</span>
                    </div>
                  )}
                  {receipt.gstAmount !== undefined && (
                    <div className="flex justify-between">
                      <span>GST</span>
                      <span className="font-mono tabular-nums">{formatINR(receipt.gstAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-[#1A1714] pt-2 border-t border-[#DFD5C6]">
                    <span>Demo Amount Paid</span>
                    <span className="font-mono tabular-nums">{formatINR(receipt.amount)}</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2.5 px-4 bg-white border border-[#D4C8B8] text-[#1A1714] text-xs font-semibold rounded-xl hover:border-[#1A1714] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Demo Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="flex-1 py-2.5 px-4 bg-[#1A1714] text-white text-xs font-semibold rounded-xl hover:bg-[#9A5B1F] transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
