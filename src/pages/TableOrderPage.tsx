import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Check,
  ChefHat,
  Clock,
  CreditCard,
  Droplets,
  FlaskConical,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Language } from '../i18n/translations';
import { CartEntry, MenuItem, OrderRecord, ServiceRequestRecord } from '../types';
import { formatINR, formatIndianTime, getLocalizedText } from '../utils/format';
import { BrandMark } from '../components/BrandMark';
import {
  DemoFailureReason,
  DemoPaymentExecutionResult,
  DemoPaymentMethod,
  DemoPaymentModal,
  DemoPaymentReceipt,
} from '../components/DemoPaymentModal';

interface SessionPayload {
  table: {
    id: number;
    tableNumber: string;
    label: string;
    section: string;
    capacity: number;
    status: string;
  };
  session: {
    id: number;
    guestName: string;
    guestPhone: string;
    guestCount: number;
    status: string;
    startedAt: string;
  };
  orders: OrderRecord[];
  serviceRequests: ServiceRequestRecord[];
  restaurant: {
    name: string;
    gstRatePercent: string;
    serviceChargePercent: string;
    defaultPrepTimeMins: number;
    phone: string;
  };
}

const ORDER_STEPS = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'];

export const TableOrderPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const { language, setLanguage, t, categories, menuItems, subscribeWs } = useApp();

  const [sessionData, setSessionData] = useState<SessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalidError, setInvalidError] = useState('');
  const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'service'>('menu');

  // Menu browse states
  const [selectedCatId, setSelectedCatId] = useState<number | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [spicePref, setSpicePref] = useState('MEDIUM');
  const [itemNotes, setItemNotes] = useState('');

  // Cart & checkout states
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderNotice, setOrderNotice] = useState('');

  // Service, Demo Payment Mode & Live Razorpay states
  const [serviceBusy, setServiceBusy] = useState<string | null>(null);
  const [serviceFeedback, setServiceFeedback] = useState('');
  const [problemNote, setProblemNote] = useState('');
  const [razorpayNotice, setRazorpayNotice] = useState('');
  const [liveRazorpayConfigured, setLiveRazorpayConfigured] = useState(false);
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);
  const [demoPayOpen, setDemoPayOpen] = useState(false);
  const [demoPayMode, setDemoPayMode] = useState<'session' | 'cart'>('session');
  const [lastDemoReceipt, setLastDemoReceipt] = useState<DemoPaymentReceipt | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPicks, setAiPicks] = useState<Array<{ menuItemId: number; name: string; reason: string; pairingTag: string }>>([]);

  const loadSession = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) {
        setInvalidError(json.error || 'Invalid or revoked table QR code.');
        setSessionData(null);
      } else {
        setSessionData(json);
        setInvalidError('');
      }
    } catch {
      setInvalidError('Unable to verify table session. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSession();
    fetch('/api/payments/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg) {
          setLiveRazorpayConfigured(Boolean(cfg.liveRazorpayConfigured));
          setDemoModeEnabled(Boolean(cfg.demoModeEnabled));
        }
      })
      .catch(() => undefined);
  }, [loadSession]);

  // Real-time WebSocket updates for this table's orders and service requests
  useEffect(() => {
    return subscribeWs((msg) => {
      if (
        msg.event === 'order:created' ||
        msg.event === 'order:updated' ||
        msg.event === 'service_request:updated' ||
        msg.event === 'table:updated'
      ) {
        loadSession();
      }
    });
  }, [subscribeWs, loadSession]);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCatId !== 'ALL' && item.categoryId !== selectedCatId) return false;
      if (q) {
        const hay = `${item.name} ${item.nameKn} ${item.nameHi} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, selectedCatId, search]);

  const addEntry = (
    item: MenuItem,
    variant: string,
    variantDelta: number,
    addons: Array<{ name: string; price: number }>,
    spicePreference: string,
    notes: string
  ) => {
    const key = `${item.id}|${variant}|${addons.map((a) => a.name).sort().join(',')}|${spicePreference}|${notes}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { key, menuItem: item, quantity: 1, variant, variantDelta, addons, spicePreference, notes }];
    });
  };

  const handleAddClick = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (item.variantsJson.length > 0 || item.addonsJson.length > 0) {
      setCustomizingItem(item);
      setSelectedVariant(item.variantsJson[0]?.name || '');
      setSelectedAddons([]);
      setSpicePref(item.spiceLevel || 'MEDIUM');
      setItemNotes('');
      return;
    }
    addEntry(item, '', 0, [], item.spiceLevel || 'MEDIUM', '');
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const cartSubtotal = useMemo(
    () =>
      cart.reduce((sum, entry) => {
        const unit =
          Number(entry.menuItem.price) +
          entry.variantDelta +
          entry.addons.reduce((s, a) => s + a.price, 0);
        return sum + unit * entry.quantity;
      }, 0),
    [cart]
  );

  const gstRate = Number(sessionData?.restaurant.gstRatePercent || 5);
  const serviceRate = Number(sessionData?.restaurant.serviceChargePercent || 0);
  const taxable = Math.max(0, cartSubtotal - couponDiscount);
  const gstAmt = (taxable * gstRate) / 100;
  const serviceAmt = (taxable * serviceRate) / 100;
  const cartTotal = taxable + gstAmt + serviceAmt;
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const applyCoupon = async () => {
    setCouponMsg('');
    if (!couponCode.trim()) return;
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode, subtotal: cartSubtotal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponDiscount(0);
        setCouponMsg(data.error || 'Invalid coupon');
      } else {
        setCouponDiscount(data.discountAmount);
        setCouponMsg(`Applied ${data.code} (-${formatINR(data.discountAmount)})`);
      }
    } catch {
      setCouponMsg('Could not check coupon.');
    }
  };

  const confirmTableOrder = async () => {
    if (!sessionData || !token || cart.length === 0) return;
    setSubmittingOrder(true);
    setOrderNotice('');
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrToken: token,
          sessionId: sessionData.session.id,
          guestName: guestName.trim() || sessionData.session.guestName || 'Table Guest',
          orderType: 'DINE_IN',
          specialInstructions,
          couponCode: couponDiscount > 0 ? couponCode : '',
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            quantity: c.quantity,
            variant: c.variant,
            addons: c.addons.map((a) => a.name),
            spicePreference: c.spicePreference,
            notes: c.notes,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to submit order');
      setCart([]);
      setCouponCode('');
      setCouponDiscount(0);
      setSpecialInstructions('');
      setCartOpen(false);
      setActiveTab('orders');
      setOrderNotice(`Order ${data.order.orderNumber} sent directly to our kitchen.`);
      await loadSession();
    } catch (err: unknown) {
      setOrderNotice(err instanceof Error ? err.message : 'Order failed.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const triggerServiceRequest = async (requestType: string, notes = '') => {
    if (!sessionData || !token) return;
    setServiceBusy(requestType);
    setServiceFeedback('');
    try {
      const res = await fetch('/api/service-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrToken: token,
          sessionId: sessionData.session.id,
          requestType,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not send request');
      setServiceFeedback(`Staff notified: ${requestType.replace(/_/g, ' ').toLowerCase()}.`);
      if (requestType === 'REPORT_PROBLEM') setProblemNote('');
      await loadSession();
    } catch (err: unknown) {
      setServiceFeedback(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setServiceBusy(null);
    }
  };

  const handlePayOnline = async () => {
    if (!sessionData) return;
    setRazorpayNotice('');
    try {
      const res = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionData.session.id }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRazorpayNotice(json.error || 'Online gateway unavailable.');
        return;
      }
      setRazorpayNotice(
        `Razorpay Order ${json.order.id} created. Complete payment via authorized checkout widget or settle with cashier.`
      );
    } catch {
      setRazorpayNotice('Unable to reach payment gateway.');
    }
  };

  const executeSessionDemoPayment = async (params: {
    outcome: 'SUCCESS' | 'FAILURE';
    simulatedMethod: DemoPaymentMethod;
    failureReason: DemoFailureReason;
  }): Promise<DemoPaymentExecutionResult> => {
    if (!sessionData || !token) {
      throw new Error('Active table session is required.');
    }
    const res = await fetch('/api/payments/demo/session-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        qrToken: token,
        sessionId: sessionData.session.id,
        outcome: params.outcome,
        simulatedMethod: params.simulatedMethod,
        failureReason: params.failureReason,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Demo payment simulation failed.');
    }
    if (json.outcome === 'FAILURE') {
      return {
        outcome: 'FAILURE',
        failureCode: json.failureCode,
        failureMessage: json.failureMessage,
        referenceId: json.payment?.gatewayPaymentId,
      };
    }
    const receipt: DemoPaymentReceipt = {
      invoiceNumber: json.payment.invoiceNumber,
      gatewayOrderId: json.payment.gatewayOrderId,
      gatewayPaymentId: json.payment.gatewayPaymentId,
      method: json.payment.method,
      amount: json.payment.amount,
      status: json.payment.status,
      paidAt: json.payment.paidAt,
      orderNumbers: Array.isArray(json.orders) ? json.orders.map((o: OrderRecord) => o.orderNumber) : [],
      subtotal: json.totals?.subtotal,
      gstAmount: json.totals?.gstAmount,
      discountAmount: json.totals?.discountAmount,
    };
    setLastDemoReceipt(receipt);
    return {
      outcome: 'SUCCESS',
      receipt,
    };
  };

  const executeCartDemoPayment = async (params: {
    outcome: 'SUCCESS' | 'FAILURE';
    simulatedMethod: DemoPaymentMethod;
    failureReason: DemoFailureReason;
  }): Promise<DemoPaymentExecutionResult> => {
    if (!sessionData || !token || cart.length === 0) {
      throw new Error('Your table cart is empty.');
    }
    const res = await fetch('/api/payments/demo/table-order-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        qrToken: token,
        sessionId: sessionData.session.id,
        outcome: params.outcome,
        simulatedMethod: params.simulatedMethod,
        failureReason: params.failureReason,
        guestName: guestName.trim() || `${sessionData.table.label} Guest`,
        specialInstructions,
        couponCode: couponDiscount > 0 ? couponCode : '',
        items: cart.map((c) => ({
          menuItemId: c.menuItem.id,
          quantity: c.quantity,
          variant: c.variant,
          addons: c.addons.map((a) => a.name),
          spicePreference: c.spicePreference,
          notes: c.notes,
        })),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || 'Demo order payment simulation failed.');
    }
    if (json.outcome === 'FAILURE') {
      return {
        outcome: 'FAILURE',
        failureCode: json.failureCode,
        failureMessage: json.failureMessage,
        referenceId: json.payment?.gatewayPaymentId,
      };
    }
    const receipt: DemoPaymentReceipt = {
      invoiceNumber: json.payment.invoiceNumber,
      gatewayOrderId: json.payment.gatewayOrderId,
      gatewayPaymentId: json.payment.gatewayPaymentId,
      method: json.payment.method,
      amount: json.payment.amount,
      status: json.payment.status,
      paidAt: json.payment.paidAt,
      orderNumbers: json.order?.orderNumber ? [json.order.orderNumber] : [],
      estimatedPrepMins: json.order?.estimatedPrepMins,
      subtotal: json.totals?.subtotal,
      gstAmount: json.totals?.gstAmount,
      discountAmount: json.totals?.discountAmount,
    };
    setLastDemoReceipt(receipt);
    setCart([]);
    setCouponDiscount(0);
    setCouponCode('');
    setSpecialInstructions('');
    setCartOpen(false);
    setActiveTab('orders');
    setOrderNotice(
      `Demo payment confirmed (${receipt.invoiceNumber}) — Order ${json.order.orderNumber} sent to kitchen!`
    );
    await loadSession();
    return { outcome: 'SUCCESS', receipt };
  };

  const loadAiPairings = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cartItemNames: cart.map((c) => c.menuItem.name),
          language: language === 'kn' ? 'Kannada' : language === 'hi' ? 'Hindi' : 'English',
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.recommendations)) {
        setAiPicks(data.recommendations);
      }
    } catch {
      // ignore
    } finally {
      setAiLoading(false);
    }
  };

  const sessionBillTotal = useMemo(() => {
    if (!sessionData) return 0;
    return sessionData.orders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((s, o) => s + Number(o.totalAmount), 0);
  }, [sessionData]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <BrandMark size={40} />
          <p className="font-serif text-2xl text-[#1A1714]">Verifying Table QR Session...</p>
        </div>
      </div>
    );
  }

  if (invalidError || !sessionData) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5DDD0] rounded-xl p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-[#B91C1C] mx-auto" />
          <h1 className="font-serif text-3xl font-semibold text-[#1A1714]">Invalid Table QR Code</h1>
          <p className="text-sm text-[#574E46]">
            {invalidError || 'This QR token is not linked to an active dining table.'}
          </p>
          <p className="text-xs text-[#857A6E]">
            For your security, tables cannot be switched by editing the URL. Please scan the printed QR card placed on
            your dining table.
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 text-sm font-medium bg-[#1A1714] text-white rounded-lg"
          >
            Return to Venkatgiri Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1A1714] pb-24">
      {/* Compact Sticky Table Header (<= 56px, respects 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 h-14 bg-[#161412] text-[#FAF7F2] border-b border-[#2C2722]">
        <div className="max-w-6xl mx-auto px-4 h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link to="/" className="shrink-0">
              <BrandMark size={24} light />
            </Link>
            <div className="truncate">
              <span className="font-serif text-lg font-semibold">{sessionData.table.label}</span>
              <span className="text-xs text-[#C27832] ml-2">{sessionData.table.section}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(['en', 'kn', 'hi'] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  language === lang ? 'bg-[#C27832] text-[#161412]' : 'text-[#BFB5A8] hover:text-white'
                }`}
              >
                {lang === 'en' ? 'EN' : lang === 'kn' ? 'ಕನ್ನಡ' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Responsive Canvas (Mobile-first expanding cleanly to 1152px desktop) */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Session Verification Strip & Navigation Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5DDD0]">
          <p className="text-xs text-[#645A50]">{t.tableOrder.lockedNotice}</p>
          <div className="flex items-center p-1 bg-[#EFE8DC] rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'menu' ? 'bg-white text-[#1A1714] shadow-sm' : 'text-[#574E46]'
              }`}
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                activeTab === 'orders' ? 'bg-white text-[#1A1714] shadow-sm' : 'text-[#574E46]'
              }`}
            >
              {t.tableOrder.liveTracking} ({sessionData.orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('service')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'service' ? 'bg-white text-[#1A1714] shadow-sm' : 'text-[#574E46]'
              }`}
            >
              Waiter & Bill
            </button>
          </div>
        </div>

        {orderNotice && (
          <div className="p-3.5 bg-[#EDF5EB] border border-[#C6DEC2] rounded-lg text-xs font-medium text-[#1E5629] flex flex-wrap items-center justify-between gap-2">
            <span>{orderNotice}</span>
            <div className="flex items-center gap-2">
              {demoModeEnabled && sessionBillTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setDemoPayOpen(true)}
                  className="px-3 py-1 bg-[#78350F] text-[#FEF3C7] text-[11px] font-semibold rounded-md hover:bg-[#92400E] cursor-pointer"
                >
                  Test Demo Payment →
                </button>
              )}
              <button type="button" onClick={() => setOrderNotice('')} className="p-1 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: MOBILE DIGITAL MENU */}
        {activeTab === 'menu' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7D7267] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.menu.searchPlaceholder}
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#DED4C5] rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={loadAiPairings}
                disabled={aiLoading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#9A5B1F] transition-colors cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E2B072]" />
                <span>{aiLoading ? 'Finding Pairings...' : t.menu.aiSuggest}</span>
              </button>
            </div>

            {aiPicks.length > 0 && (
              <div className="p-4 bg-[#161412] text-[#FAF7F2] rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[#E2B072]">AI Pairing Suggestions</p>
                  <button
                    type="button"
                    onClick={() => setAiPicks([])}
                    className="text-xs text-[#A99F93] hover:text-white cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {aiPicks.map((p) => {
                    const matched = menuItems.find((m) => m.id === p.menuItemId);
                    return (
                      <div key={p.menuItemId} className="p-3 bg-[#211E1B] border border-[#322D28] rounded-lg space-y-2">
                        <p className="text-xs font-semibold text-white">{p.name}</p>
                        <p className="text-[11px] text-[#BFB5A8]">{p.reason}</p>
                        {matched && matched.isAvailable && (
                          <button
                            type="button"
                            onClick={() => handleAddClick(matched)}
                            className="px-3 py-1 text-[11px] font-medium bg-[#C27832] text-[#161412] rounded cursor-pointer"
                          >
                            + Add ({formatINR(matched.price)})
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Category Scroller */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCatId('ALL')}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCatId === 'ALL'
                    ? 'bg-[#1A1714] text-white border-[#1A1714]'
                    : 'bg-white text-[#574E46] border-[#E2D8C8]'
                }`}
              >
                {t.menu.allCategories}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCatId(cat.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCatId === cat.id
                      ? 'bg-[#1A1714] text-white border-[#1A1714]'
                      : 'bg-white text-[#574E46] border-[#E2D8C8]'
                  }`}
                >
                  {getLocalizedText(language, cat.name, cat.nameKn, cat.nameHi)}
                </button>
              ))}
            </div>

            {/* Menu Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMenu.map((item) => {
                const inCartQty = cart
                  .filter((c) => c.menuItem.id === item.id)
                  .reduce((s, c) => s + c.quantity, 0);
                return (
                  <div
                    key={item.id}
                    className={`p-4 bg-white border rounded-xl flex flex-col justify-between gap-3 ${
                      item.isAvailable ? 'border-[#E6DDD0]' : 'border-[#EAE4DA] opacity-60'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2">
                          <span className="mt-1 inline-flex items-center justify-center w-3.5 h-3.5 border border-[#1E7E34] rounded-[2px] shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#1E7E34]" />
                          </span>
                          <h3 className="font-semibold text-sm text-[#1A1714]">
                            {getLocalizedText(language, item.name, item.nameKn, item.nameHi)}
                          </h3>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#1A1714] tabular-nums shrink-0">
                          {formatINR(item.price)}
                        </span>
                      </div>
                      <p className="text-xs text-[#6F655B] leading-relaxed">{item.description}</p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#F2ECE1]">
                      <span className="text-[11px] text-[#857A6E] tabular-nums">
                        {item.spiceLevel.toLowerCase()} · {item.prepTimeMins} {t.common.mins}
                      </span>
                      {item.isAvailable ? (
                        <button
                          type="button"
                          onClick={() => handleAddClick(item)}
                          className="min-h-[36px] px-4 text-xs font-semibold bg-[#1A1714] text-white rounded-lg hover:bg-[#B45309] transition-colors cursor-pointer tabular-nums"
                        >
                          {inCartQty > 0 ? `Add More (${inCartQty})` : t.menu.addToCart}
                        </button>
                      ) : (
                        <span className="text-xs text-[#A35243]">{t.menu.unavailable}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE ORDER TRACKING & SESSION BILL */}
        {activeTab === 'orders' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">{t.tableOrder.liveTracking}</h2>
                <button
                  type="button"
                  onClick={loadSession}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A5B1F] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {sessionData.orders.length === 0 ? (
                <div className="p-8 bg-white border border-[#E5DDD0] rounded-xl text-center space-y-3">
                  <ChefHat className="w-8 h-8 mx-auto text-[#C27832]" />
                  <p className="font-serif text-2xl text-[#1A1714]">No orders placed yet</p>
                  <p className="text-xs text-[#6F655B]">
                    Add items from the Menu tab to send your first round straight to our kitchen.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('menu')}
                    className="px-4 py-2 text-xs font-medium bg-[#1A1714] text-white rounded-lg cursor-pointer"
                  >
                    Browse Menu
                  </button>
                </div>
              ) : (
                sessionData.orders.map((ord) => {
                  const stepIdx = ORDER_STEPS.indexOf(ord.status);
                  return (
                    <div key={ord.id} className="p-5 bg-white border border-[#E5DDD0] rounded-xl space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-mono text-sm font-semibold text-[#1A1714]">{ord.orderNumber}</p>
                          <p className="text-xs text-[#7D7267] tabular-nums">
                            Placed {formatIndianTime(ord.createdAt)} · Est. {ord.estimatedPrepMins} mins
                          </p>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#9A5B1F] uppercase">{ord.status}</span>
                      </div>

                      {/* Step Progress Bar */}
                      {ord.status !== 'CANCELLED' && (
                        <div className="grid grid-cols-5 gap-1.5">
                          {ORDER_STEPS.map((st, idx) => (
                            <div key={st} className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  idx <= stepIdx ? 'bg-[#B45309]' : 'bg-[#EAE2D6]'
                                }`}
                              />
                              <p
                                className={`text-[10px] truncate ${
                                  idx <= stepIdx ? 'text-[#1A1714] font-medium' : 'text-[#9A8F82]'
                                }`}
                              >
                                {st}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="divide-y divide-[#F2ECE1] text-sm">
                        {ord.items.map((line) => (
                          <div key={line.id} className="py-2 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-mono text-xs font-semibold mr-2">{line.quantity}×</span>
                              <span className="text-[#1A1714]">{line.itemName}</span>
                              {line.variant && <span className="text-xs text-[#7D7267]"> ({line.variant})</span>}
                            </div>
                            <span className="font-mono text-xs tabular-nums">{formatINR(line.lineTotal)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-[#EFE8DC] flex items-center justify-between text-xs">
                        <span className="text-[#6F655B]">Order Total (incl. GST)</span>
                        <span className="font-mono font-semibold text-sm text-[#1A1714] tabular-nums">
                          {formatINR(ord.totalAmount)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Session Bill & Payment Panel */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-6 bg-white border border-[#E5DDD0] rounded-xl space-y-4">
                <div className="flex items-center justify-between border-b border-[#EFE8DC] pb-3">
                  <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">Table Session Bill</h3>
                  <Receipt className="w-5 h-5 text-[#9A5B1F]" />
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-[#574E46]">
                    <span>Orders in Session</span>
                    <span className="font-mono tabular-nums">{sessionData.orders.length}</span>
                  </div>
                  <div className="flex justify-between text-[#574E46]">
                    <span>Session Status</span>
                    <span className="font-medium text-[#1A1714]">{sessionData.session.status}</span>
                  </div>
                  <div className="flex justify-between text-base font-semibold text-[#1A1714] pt-3 border-t border-[#EFE8DC]">
                    <span>Payable Total</span>
                    <span className="font-mono tabular-nums">{formatINR(sessionBillTotal)}</span>
                  </div>
                </div>

                {demoModeEnabled && (
                <>
                {/* Isolated DEMO PAYMENT MODE Sandbox Block */}
                <div className="p-4 bg-[#FFFBEB] border border-[#F59E0B]/60 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
                      <FlaskConical className="w-3.5 h-3.5 text-[#D97706]" />
                      <span>Demo Payment Mode</span>
                    </span>
                    <span className="text-[10px] font-mono text-[#92400E]">No Real Money</span>
                  </div>
                  <p className="text-xs text-[#78350F] leading-relaxed">
                    Test successful &amp; failed online payments and receive a simulated GST confirmation receipt
                    without Razorpay credentials.
                  </p>
                  <button
                    type="button"
                    disabled={!demoModeEnabled || sessionBillTotal <= 0}
                    onClick={() => {
                      setDemoPayMode('session');
                      setDemoPayOpen(true);
                    }}
                    className="w-full py-2.5 px-4 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span>
                      {sessionBillTotal > 0
                        ? `Pay Table Bill in Demo Mode (${formatINR(sessionBillTotal)})`
                        : 'Add an Order to Test Demo Payment'}
                    </span>
                  </button>
                </div>

                </>
                )}

                {lastDemoReceipt && (
                  <div className="p-3.5 bg-[#EDF7F0] border border-[#B7DFC2] rounded-lg text-xs text-[#1E5629] space-y-1">
                    <p className="font-semibold">
                      Last Demo Payment Settled: {lastDemoReceipt.invoiceNumber}
                    </p>
                    <p className="font-mono text-[11px]">
                      {lastDemoReceipt.method} · {formatINR(lastDemoReceipt.amount)} · Ref {lastDemoReceipt.gatewayPaymentId}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-[#EFE8DC]">
                  <button
                    type="button"
                    disabled={sessionBillTotal <= 0 || serviceBusy === 'REQUEST_BILL'}
                    onClick={() => triggerServiceRequest('REQUEST_BILL')}
                    className="w-full py-3 bg-[#1A1714] text-white text-sm font-semibold rounded-lg hover:bg-[#9A5B1F] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {t.tableOrder.requestBill} (Counter UPI / Card / Cash)
                  </button>

                  {/* Strictly Separate Live Razorpay Section (For Future Production Integration) */}
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#7D7267]">
                      <span>Live Online Gateway (Razorpay)</span>
                      <span className="font-mono">
                        {liveRazorpayConfigured ? 'LIVE ACTIVE' : 'NOT CONFIGURED'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!liveRazorpayConfigured || sessionBillTotal <= 0}
                      onClick={handlePayOnline}
                      className="w-full py-2 border border-[#D4C8B8] text-[#574E46] text-xs font-medium rounded-lg hover:border-[#1A1714] hover:text-[#1A1714] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>
                        {liveRazorpayConfigured
                          ? 'Pay Live via Razorpay'
                          : 'Live Razorpay (Configure Keys Later)'}
                      </span>
                    </button>
                  </div>
                </div>

                {razorpayNotice && (
                  <p className="p-3 bg-[#F6EFE4] border border-[#E2D4BE] rounded-lg text-xs text-[#5C4B38] leading-relaxed">
                    {razorpayNotice}
                  </p>
                )}

                <div className="pt-3 border-t border-[#EFE8DC] text-xs text-[#6F655B]">
                  Finished your meal?{' '}
                  <Link to="/reviews" className="text-[#9A5B1F] font-medium hover:underline">
                    Leave verified feedback
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ONE-TAP WAITER & SERVICE REQUESTS */}
        {activeTab === 'service' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { type: 'CALL_WAITER', label: t.tableOrder.callWaiter, icon: Bell },
                  { type: 'WATER', label: t.tableOrder.water, icon: Droplets },
                  { type: 'EXTRA_PLATES', label: t.tableOrder.extraPlates, icon: Utensils },
                  { type: 'CUTLERY', label: t.tableOrder.cutlery, icon: Utensils },
                  { type: 'TISSUES', label: t.tableOrder.tissues, icon: Check },
                  { type: 'REQUEST_BILL', label: t.tableOrder.requestBill, icon: Receipt },
                ].map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.type}
                      type="button"
                      disabled={serviceBusy === btn.type}
                      onClick={() => triggerServiceRequest(btn.type)}
                      className="min-h-[84px] p-4 bg-white border border-[#E5DDD0] rounded-xl hover:border-[#B45309] flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
                    >
                      <Icon className="w-5 h-5 text-[#9A5B1F]" />
                      <span className="text-xs font-semibold text-[#1A1714]">{btn.label}</span>
                    </button>
                  );
                })}
              </div>

              {serviceFeedback && (
                <p className="p-3.5 bg-[#EDF5EB] border border-[#C6DEC2] rounded-lg text-xs font-medium text-[#1E5629]">
                  {serviceFeedback}
                </p>
              )}

              <div className="p-5 bg-white border border-[#E5DDD0] rounded-xl space-y-3">
                <h3 className="font-semibold text-sm text-[#1A1714]">{t.tableOrder.reportProblem}</h3>
                <textarea
                  rows={2}
                  value={problemNote}
                  onChange={(e) => setProblemNote(e.target.value)}
                  placeholder="Let our manager know immediately if anything needs attention..."
                  className="w-full px-3 py-2 text-sm bg-[#FAF7F2] border border-[#DED4C5] rounded-lg"
                />
                <button
                  type="button"
                  disabled={!problemNote.trim() || serviceBusy === 'REPORT_PROBLEM'}
                  onClick={() => triggerServiceRequest('REPORT_PROBLEM', problemNote)}
                  className="px-4 py-2 text-xs font-medium bg-[#1A1714] text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Notify Floor Manager
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 p-5 bg-white border border-[#E5DDD0] rounded-xl space-y-3">
              <h3 className="font-serif text-xl font-semibold text-[#1A1714]">Recent Table Requests</h3>
              {sessionData.serviceRequests.length === 0 ? (
                <p className="text-xs text-[#7D7267]">No service requests sent during this sitting.</p>
              ) : (
                <div className="divide-y divide-[#F2ECE1]">
                  {sessionData.serviceRequests.map((req) => (
                    <div key={req.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-medium text-[#1A1714]">{req.requestType.replace(/_/g, ' ')}</p>
                        <p className="text-[#857A6E] tabular-nums">{formatIndianTime(req.createdAt)}</p>
                      </div>
                      <span className="font-mono font-semibold text-[#9A5B1F]">{req.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Thumb-Zone Sticky Cart CTA (Only rendered when cart has items) */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-4 inset-x-4 z-30 max-w-2xl mx-auto">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full min-h-[52px] px-5 bg-[#B45309] text-white rounded-xl shadow-lg flex items-center justify-between cursor-pointer hover:bg-[#92400E] transition-colors"
          >
            <span className="flex items-center gap-2 text-sm font-semibold tabular-nums">
              <ShoppingBag className="w-4 h-4" />
              <span>
                {cartCount} {cartCount === 1 ? 'item' : 'items'} · {formatINR(cartTotal)}
              </span>
            </span>
            <span className="text-xs font-semibold">Review Order →</span>
          </button>
        </div>
      )}

      {/* Customization Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FAF7F2] border border-[#DFD5C6] rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-[#E5DDD0] pb-3">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">{customizingItem.name}</h3>
                <p className="font-mono text-sm text-[#9A5B1F] tabular-nums">{formatINR(customizingItem.price)}</p>
              </div>
              <button type="button" onClick={() => setCustomizingItem(null)} className="p-1.5 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {customizingItem.variantsJson.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#574E46]">Style / Option</p>
                {customizingItem.variantsJson.map((v) => (
                  <label key={v.name} className="flex items-center justify-between p-2.5 bg-white border border-[#E5DDD0] rounded-lg text-sm">
                    <span className="flex items-center gap-2">
                      <input type="radio" checked={selectedVariant === v.name} onChange={() => setSelectedVariant(v.name)} />
                      <span>{v.name}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums">
                      {v.priceDelta > 0 ? `+${formatINR(v.priceDelta)}` : 'Standard'}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {customizingItem.addonsJson.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#574E46]">Add-ons</p>
                {customizingItem.addonsJson.map((a) => {
                  const checked = selectedAddons.includes(a.name);
                  return (
                    <label key={a.name} className="flex items-center justify-between p-2.5 bg-white border border-[#E5DDD0] rounded-lg text-sm">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAddons((prev) => (checked ? prev.filter((x) => x !== a.name) : [...prev, a.name]))
                          }
                        />
                        <span>{a.name}</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums">+{formatINR(a.price)}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {['MILD', 'MEDIUM', 'SPICY'].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpicePref(sp)}
                  className={`py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    spicePref === sp ? 'bg-[#1A1714] text-white border-[#1A1714]' : 'bg-white border-[#DED4C5]'
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder="Special kitchen instruction (optional)"
              className="w-full px-3 py-2 text-sm bg-white border border-[#DED4C5] rounded-lg"
            />

            <button
              type="button"
              onClick={() => {
                const vObj = customizingItem.variantsJson.find((v) => v.name === selectedVariant);
                const aObjs = customizingItem.addonsJson.filter((a) => selectedAddons.includes(a.name));
                addEntry(customizingItem, selectedVariant, vObj?.priceDelta || 0, aObjs, spicePref, itemNotes);
                setCustomizingItem(null);
              }}
              className="w-full py-3 bg-[#B45309] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Add to Table Order
            </button>
          </div>
        </div>
      )}

      {/* Table Cart Review Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#FAF7F2] h-full flex flex-col border-l border-[#DFD5C6]">
            <div className="p-5 border-b border-[#E5DDD0] flex items-center justify-between">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">{t.tableOrder.yourCart}</h2>
                <p className="text-xs text-[#9A5B1F]">
                  {sessionData.table.label} · {sessionData.table.section}
                </p>
              </div>
              <button type="button" onClick={() => setCartOpen(false)} className="p-2 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.map((entry) => {
                const unit =
                  Number(entry.menuItem.price) +
                  entry.variantDelta +
                  entry.addons.reduce((s, a) => s + a.price, 0);
                return (
                  <div key={entry.key} className="p-3.5 bg-white border border-[#E5DDD0] rounded-lg flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#1A1714]">{entry.menuItem.name}</p>
                      {(entry.variant || entry.addons.length > 0) && (
                        <p className="text-xs text-[#6F655B]">
                          {[entry.variant, ...entry.addons.map((a) => a.name)].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <p className="font-mono text-xs text-[#574E46] tabular-nums mt-0.5">
                        {formatINR(unit * entry.quantity)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 border border-[#DED4C5] rounded-lg px-1.5 py-1">
                      <button type="button" onClick={() => updateQty(entry.key, -1)} className="p-1 cursor-pointer">
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono text-xs font-semibold w-5 text-center tabular-nums">
                        {entry.quantity}
                      </span>
                      <button type="button" onClick={() => updateQty(entry.key, 1)} className="p-1 cursor-pointer">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your name (optional for table serving)"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DED4C5] rounded-lg"
              />

              <textarea
                rows={2}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Order-level cooking instructions..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#DED4C5] rounded-lg"
              />

              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder={t.tableOrder.couponPlaceholder}
                    className="flex-1 px-3 py-2 text-xs bg-white border border-[#DED4C5] rounded-lg uppercase"
                  />
                  <button
                    type="button"
                    onClick={applyCoupon}
                    className="px-4 py-2 text-xs font-medium bg-[#1A1714] text-white rounded-lg cursor-pointer"
                  >
                    {t.tableOrder.apply}
                  </button>
                </div>
                {couponMsg && <p className="text-xs text-[#9A5B1F]">{couponMsg}</p>}
              </div>

              <div className="p-4 bg-white border border-[#E5DDD0] rounded-lg space-y-2 text-xs">
                <div className="flex justify-between text-[#574E46]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(cartSubtotal)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-[#1E7E34]">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatINR(couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#574E46]">
                  <span>GST ({gstRate}%)</span>
                  <span className="font-mono tabular-nums">{formatINR(gstAmt)}</span>
                </div>
                {serviceAmt > 0 && (
                  <div className="flex justify-between text-[#574E46]">
                    <span>Service Charge ({serviceRate}%)</span>
                    <span className="font-mono tabular-nums">{formatINR(serviceAmt)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-[#1A1714] pt-2 border-t border-[#EFE8DC]">
                  <span>Order Total</span>
                  <span className="font-mono tabular-nums">{formatINR(cartTotal)}</span>
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-[#E5DDD0] bg-white space-y-2.5">
              {demoModeEnabled && (
              <div className="p-3 bg-[#FFFBEB] border border-[#E8C574] rounded-xl space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
                  <span className="inline-flex items-center gap-1.5">
                    <FlaskConical className="w-3.5 h-3.5 text-[#B45309]" />
                    <span>Demo Payment Mode</span>
                  </span>
                  <span className="font-medium normal-case">No Real Money</span>
                </div>
                <button
                  type="button"
                  disabled={!demoModeEnabled || submittingOrder || cart.length === 0}
                  onClick={() => {
                    setDemoPayMode('cart');
                    setDemoPayOpen(true);
                  }}
                  className="w-full py-2.5 bg-[#B45309] text-white text-sm font-semibold rounded-lg hover:bg-[#92400E] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>Pay Now (Demo Mode) · {formatINR(cartTotal)}</span>
                </button>
                <p className="text-[11px] text-[#78350F]">
                  Simulate a successful or failed online payment. Order dispatches to kitchen only on success.
                </p>
              </div>
              )}
              <button
                type="button"
                disabled={submittingOrder || cart.length === 0}
                onClick={confirmTableOrder}
                className="w-full py-2.5 bg-[#1A1714] text-white text-xs font-semibold rounded-lg hover:bg-[#3A332C] transition-colors cursor-pointer disabled:opacity-50"
              >
                {submittingOrder ? 'Sending to Kitchen...' : `Send to Kitchen & Pay Later at Table · ${formatINR(cartTotal)}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Isolated Demo Payment Mode Simulator Modal */}
      <DemoPaymentModal
        isOpen={demoPayOpen && demoModeEnabled}
        onClose={() => {
          setDemoPayOpen(false);
          loadSession();
        }}
        title={demoPayMode === 'cart' ? 'Table Order · Demo Payment' : 'Table Bill Demo Checkout'}
        subtitle={`${sessionData.table.label} · ${sessionData.table.section}`}
        amount={demoPayMode === 'cart' ? cartTotal : sessionBillTotal}
        itemSummary={
          demoPayMode === 'cart'
            ? `${cartCount} item(s) · Order confirmed to kitchen only on simulated success`
            : `${sessionData.orders.filter((o) => o.status !== 'CANCELLED').length} order(s) in current sitting`
        }
        restaurantName={sessionData.restaurant.name}
        onExecute={demoPayMode === 'cart' ? executeCartDemoPayment : executeSessionDemoPayment}
      />
    </div>
  );
};
