import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, FlaskConical, Info, Minus, Plus, Search, ShoppingBag, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CartEntry, MenuItem } from '../types';
import { formatINR, getLocalizedText } from '../utils/format';
import {
  DemoFailureReason,
  DemoPaymentExecutionResult,
  DemoPaymentMethod,
  DemoPaymentModal,
  DemoPaymentReceipt,
} from '../components/DemoPaymentModal';

interface AiRecommendationResponse {
  recommendations: Array<{
    menuItemId: number;
    name: string;
    reason: string;
    pairingTag: string;
  }>;
  comboIdea?: {
    title: string;
    description: string;
    itemIds: number[];
  };
}

export const MenuPage: React.FC = () => {
  const { language, t, categories, menuItems, restaurant, openQrModal } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCat = searchParams.get('category') || 'all';

  const [selectedSlug, setSelectedSlug] = useState(initialCat);
  const [search, setSearch] = useState('');
  const [spiceFilter, setSpiceFilter] = useState<string>('ALL');
  const [specialFilter, setSpecialFilter] = useState<'ALL' | 'BESTSELLER' | 'RECOMMENDED'>('ALL');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<string>('');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [spicePref, setSpicePref] = useState<string>('MEDIUM');
  const [itemNotes, setItemNotes] = useState<string>('');

  // Takeaway cart state
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [placedOrderNum, setPlacedOrderNum] = useState<string | null>(null);
  const [demoPaidReceipt, setDemoPaidReceipt] = useState<DemoPaymentReceipt | null>(null);
  const [demoPayOpen, setDemoPayOpen] = useState(false);
  const [orderError, setOrderError] = useState('');

  // Gemini AI Recommendations
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AiRecommendationResponse | null>(null);
  const [aiError, setAiError] = useState('');

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      const cat = catMap.get(item.categoryId);
      if (selectedSlug !== 'all' && cat?.slug !== selectedSlug) return false;
      if (spiceFilter !== 'ALL' && item.spiceLevel !== spiceFilter) return false;
      if (specialFilter === 'BESTSELLER' && !item.isBestseller) return false;
      if (specialFilter === 'RECOMMENDED' && !item.isRecommended) return false;
      if (q) {
        const hay = `${item.name} ${item.nameKn} ${item.nameHi} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, catMap, selectedSlug, spiceFilter, specialFilter, search]);

  const handleSelectCategory = (slug: string) => {
    setSelectedSlug(slug);
    if (slug === 'all') {
      searchParams.delete('category');
    } else {
      searchParams.set('category', slug);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const quickAddItem = (item: MenuItem) => {
    if (!item.isAvailable) return;
    if (item.variantsJson.length > 0 || item.addonsJson.length > 0) {
      setCustomizingItem(item);
      setSelectedVariant(item.variantsJson[0]?.name || '');
      setSelectedAddons([]);
      setSpicePref(item.spiceLevel || 'MEDIUM');
      setItemNotes('');
      return;
    }
    addEntryToCart(item, '', 0, [], item.spiceLevel || 'MEDIUM', '');
  };

  const addEntryToCart = (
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
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { key, menuItem: item, quantity: 1, variant, variantDelta, addons, spicePreference, notes }];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((entry) => (entry.key === key ? { ...entry, quantity: entry.quantity + delta } : entry))
        .filter((entry) => entry.quantity > 0)
    );
  };

  const cartSubtotal = useMemo(
    () =>
      cart.reduce((sum, entry) => {
        const addonsTotal = entry.addons.reduce((a, b) => a + b.price, 0);
        const unit = Number(entry.menuItem.price) + entry.variantDelta + addonsTotal;
        return sum + unit * entry.quantity;
      }, 0),
    [cart]
  );

  const gstRate = Number(restaurant?.gstRatePercent || 5);
  const taxable = Math.max(0, cartSubtotal - couponDiscount);
  const gstAmount = (taxable * gstRate) / 100;
  const grandTotal = taxable + gstAmount;
  const totalCount = cart.reduce((s, c) => s + c.quantity, 0);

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
        return;
      }
      setCouponDiscount(data.discountAmount);
      setCouponMsg(`Applied ${data.code} (-${formatINR(data.discountAmount)})`);
    } catch {
      setCouponMsg('Could not validate coupon right now.');
    }
  };

  const placeTakeawayOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError('');
    if (!guestName.trim() || !guestPhone.trim()) {
      setOrderError('Please enter your name and phone number for takeaway pickup.');
      return;
    }
    setPlacingOrder(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderType: 'TAKEAWAY',
          guestName,
          guestPhone,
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
      if (!res.ok) {
        throw new Error(data.error || 'Order failed');
      }
      setPlacedOrderNum(data.order.orderNumber);
      setDemoPaidReceipt(null);
      setCart([]);
      setCouponDiscount(0);
      setCouponCode('');
    } catch (err: unknown) {
      setOrderError(err instanceof Error ? err.message : 'Unable to place order');
    } finally {
      setPlacingOrder(false);
    }
  };

  const openDemoTakeawayPayment = () => {
    setOrderError('');
    if (cart.length === 0) return;
    if (!guestName.trim() || !guestPhone.trim()) {
      setOrderError('Please enter your name and mobile number before launching Demo Payment Mode.');
      return;
    }
    setDemoPayOpen(true);
  };

  const executeDemoTakeawayPayment = async (params: {
    outcome: 'SUCCESS' | 'FAILURE';
    simulatedMethod: DemoPaymentMethod;
    failureReason: DemoFailureReason;
  }): Promise<DemoPaymentExecutionResult> => {
    const res = await fetch('/api/payments/demo/takeaway-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outcome: params.outcome,
        simulatedMethod: params.simulatedMethod,
        failureReason: params.failureReason,
        guestName: guestName.trim(),
        guestPhone: guestPhone.trim(),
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
      throw new Error(json.error || 'Demo takeaway payment failed.');
    }
    if (json.outcome === 'SUCCESS') {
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
      return { outcome: 'SUCCESS', receipt };
    }
    return {
      outcome: 'FAILURE',
      failureCode: json.failureCode,
      failureMessage: json.failureMessage,
      referenceId: json.payment?.gatewayPaymentId,
    };
  };

  const fetchAiRecommendations = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cartItemNames: cart.map((c) => c.menuItem.name),
          preference: spiceFilter !== 'ALL' ? `${spiceFilter} spice level` : 'Popular vegetarian favourites',
          language: language === 'kn' ? 'Kannada' : language === 'hi' ? 'Hindi' : 'English',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI service unavailable');
      setAiResult(data);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to fetch recommendations.');
    } finally {
      setAiLoading(false);
    }
  };

  const allApproved = restaurant?.verificationFlags.menuPrices;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#E5DDD0]">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#9A5B1F]">
            {allApproved ? t.menu.verifiedMenuBadge : 'Candidate Public Listing Menu'} · {menuItems.length} Vegetarian Items
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714]">{t.menu.title}</h1>
          <div className="inline-flex flex-wrap items-center gap-2 pt-1 text-xs text-[#78350F] bg-[#FFFBEB] border border-[#E8C574] rounded-lg px-3 py-1.5">
            <FlaskConical className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
            <span>
              <strong>Demo Payment Mode Active:</strong> Add dishes to test both <strong>Successful</strong> and{' '}
              <strong>Failed</strong> checkout with zero real transactions. Live Razorpay stays separate for later setup.
            </span>
          </div>
          <p className="text-sm sm:text-base text-[#574E46] max-w-2xl">{t.menu.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={fetchAiRecommendations}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#F2ECE1] border border-[#D9CBB6] text-[#1A1714] rounded-lg hover:border-[#B45309] transition-colors cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4 text-[#B45309]" />
            <span>{aiLoading ? 'Curating Pairings...' : t.menu.aiSuggest}</span>
          </button>
          <button
            type="button"
            onClick={openQrModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#1A1714] text-[#1A1714] rounded-lg hover:bg-[#1A1714] hover:text-[#FAF7F2] transition-colors cursor-pointer"
          >
            <span>Dine-In Table QR</span>
          </button>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] transition-colors cursor-pointer tabular-nums"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Takeaway Bag ({totalCount})</span>
          </button>
        </div>
      </div>

      {/* Transparency Notice for Unverified Candidate Menu */}
      {!allApproved && (
        <div className="mt-6 p-4 bg-[#F6EFE4] border border-[#E2D4BE] rounded-lg flex items-start gap-3 text-xs sm:text-sm text-[#5C4B38]">
          <Info className="w-4 h-4 text-[#9A5B1F] mt-0.5 shrink-0" />
          <p>{t.menu.draftPriceNotice}</p>
        </div>
      )}

      {/* AI Dish & Combo Suggestions Panel */}
      {(aiResult || aiError) && (
        <div className="mt-6 p-6 bg-[#161412] text-[#FAF7F2] rounded-xl border border-[#2D2823] space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#D99B52]">AI Culinary Suggestions (Gemini)</p>
              <h2 className="font-serif text-2xl font-semibold mt-0.5">Recommended Pairings for Your Meal</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setAiResult(null);
                setAiError('');
              }}
              className="p-1.5 text-[#A99F93] hover:text-white cursor-pointer"
              aria-label="Close AI suggestions"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {aiError && <p className="text-sm text-[#E39686]">{aiError}</p>}
          {aiResult && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {aiResult.recommendations.map((rec) => {
                const matched = menuItems.find((m) => m.id === rec.menuItemId);
                return (
                  <div key={rec.menuItemId} className="p-4 bg-[#201D1A] border border-[#322D28] rounded-lg flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#D99B52]">{rec.pairingTag}</p>
                      <h3 className="font-semibold text-sm text-white mt-1">{rec.name}</h3>
                      <p className="text-xs text-[#BFB5A8] mt-1 leading-relaxed">{rec.reason}</p>
                    </div>
                    {matched && matched.isAvailable && (
                      <button
                        type="button"
                        onClick={() => quickAddItem(matched)}
                        className="w-full py-1.5 px-3 text-xs font-medium bg-[#C27832] text-[#161412] rounded hover:bg-[#D48A42] transition-colors cursor-pointer tabular-nums"
                      >
                        Add · {formatINR(matched.price)}
                      </button>
                    )}
                  </div>
                );
              })}
              {aiResult.comboIdea && (
                <div className="p-4 bg-[#26201A] border border-[#6E4721] rounded-lg flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#E2B072]">Smart Combo Suggestion</p>
                    <h3 className="font-semibold text-sm text-white mt-1">{aiResult.comboIdea.title}</h3>
                    <p className="text-xs text-[#CFC5B8] mt-1 leading-relaxed">{aiResult.comboIdea.description}</p>
                  </div>
                  <p className="text-[11px] text-[#9A8F82]">AI estimate based on current menu availability</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="mt-8 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7D7267] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.menu.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#DED4C5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B45309]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-[#EFE8DC] rounded-lg">
              {(['ALL', 'BESTSELLER', 'RECOMMENDED'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSpecialFilter(mode)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    specialFilter === mode ? 'bg-white text-[#1A1714] shadow-sm' : 'text-[#5C5349] hover:text-[#1A1714]'
                  }`}
                >
                  {mode === 'ALL' ? 'All' : mode === 'BESTSELLER' ? t.menu.bestsellers : t.menu.recommended}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by spice level"
              value={spiceFilter}
              onChange={(e) => setSpiceFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#DED4C5] rounded-lg text-[#1A1714] focus:outline-none focus:ring-2 focus:ring-[#B45309]"
            >
              <option value="ALL">All Spice Levels</option>
              <option value="NONE">No Spice</option>
              <option value="MILD">Mild</option>
              <option value="MEDIUM">Medium</option>
              <option value="SPICY">Spicy</option>
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => handleSelectCategory('all')}
            className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedSlug === 'all'
                ? 'bg-[#1A1714] text-[#FAF7F2] border-[#1A1714]'
                : 'bg-white text-[#574E46] border-[#E2D8C8] hover:border-[#1A1714]'
            }`}
          >
            {t.menu.allCategories} ({menuItems.length})
          </button>
          {categories.map((cat) => {
            const count = menuItems.filter((i) => i.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectCategory(cat.slug)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSlug === cat.slug
                    ? 'bg-[#1A1714] text-[#FAF7F2] border-[#1A1714]'
                    : 'bg-white text-[#574E46] border-[#E2D8C8] hover:border-[#1A1714]'
                }`}
              >
                {getLocalizedText(language, cat.name, cat.nameKn, cat.nameHi)} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Grid */}
      {filteredItems.length === 0 ? (
        <div className="mt-12 text-center py-16 bg-white border border-[#E7DFD3] rounded-xl">
          <p className="font-serif text-2xl text-[#1A1714]">No matching dishes found</p>
          <p className="text-sm text-[#6F655B] mt-2">Try clearing your search or selecting another category.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSpiceFilter('ALL');
              setSpecialFilter('ALL');
              handleSelectCategory('all');
            }}
            className="mt-4 px-4 py-2 text-xs font-medium bg-[#1A1714] text-white rounded-lg cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const cat = catMap.get(item.categoryId);
            return (
              <article
                key={item.id}
                className={`bg-white border rounded-xl overflow-hidden flex flex-col justify-between transition-colors ${
                  item.isAvailable ? 'border-[#E6DDD0] hover:border-[#C27832]' : 'border-[#EAE4DA] opacity-65'
                }`}
              >
                {item.imageUrl && (
                  <div className="aspect-[16/9] overflow-hidden bg-[#EFE8DC]">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#7A6F64]">
                      <span className="flex items-center gap-1.5">
                        <span
                          aria-label="Vegetarian"
                          className="inline-flex items-center justify-center w-3.5 h-3.5 border border-[#1E7E34] rounded-[2px]"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E7E34]" />
                        </span>
                        <span>{cat ? getLocalizedText(language, cat.name, cat.nameKn, cat.nameHi) : ''}</span>
                        {item.isBestseller && <span>· Best Seller</span>}
                        {!item.isBestseller && item.isRecommended && <span>· Chef Pick</span>}
                      </span>
                      <span className="tabular-nums">{item.prepTimeMins} {t.common.mins}</span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-base text-[#1A1714] leading-snug">
                        {getLocalizedText(language, item.name, item.nameKn, item.nameHi)}
                      </h3>
                      <span className="font-mono text-base font-semibold text-[#1A1714] tabular-nums shrink-0">
                        {formatINR(item.price)}
                      </span>
                    </div>

                    <p className="text-xs text-[#645A50] leading-relaxed">{item.description}</p>
                  </div>

                  <div className="pt-3 border-t border-[#F0E9DE] flex items-center justify-between gap-3">
                    <div className="text-[11px] text-[#857A6E] truncate">
                      <span>{item.portionSize}</span>
                      <span> · {item.spiceLevel.toLowerCase()}</span>
                      {item.allergens && <span> · Contains {item.allergens}</span>}
                    </div>
                    {item.isAvailable ? (
                      <button
                        type="button"
                        onClick={() => quickAddItem(item)}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#B45309] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {item.variantsJson.length > 0 || item.addonsJson.length > 0 ? t.menu.customize : t.menu.addToCart}
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-[#A35243] whitespace-nowrap">{t.menu.unavailable}</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Customization Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#FAF7F2] border border-[#DFD5C6] rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5DDD0] pb-3">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">{customizingItem.name}</h3>
                <p className="font-mono text-sm text-[#9A5B1F] tabular-nums">{formatINR(customizingItem.price)}</p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                className="p-1.5 rounded hover:bg-[#EFE8DC] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {customizingItem.variantsJson.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#574E46]">Preparation / Portion</p>
                <div className="space-y-2">
                  {customizingItem.variantsJson.map((v) => (
                    <label
                      key={v.name}
                      className="flex items-center justify-between p-2.5 bg-white border border-[#E5DDD0] rounded-lg text-sm cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="variant"
                          checked={selectedVariant === v.name}
                          onChange={() => setSelectedVariant(v.name)}
                        />
                        <span>{v.name}</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums">
                        {v.priceDelta > 0 ? `+${formatINR(v.priceDelta)}` : 'Included'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {customizingItem.addonsJson.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#574E46]">Optional Add-ons</p>
                <div className="space-y-2">
                  {customizingItem.addonsJson.map((addon) => {
                    const checked = selectedAddons.includes(addon.name);
                    return (
                      <label
                        key={addon.name}
                        className="flex items-center justify-between p-2.5 bg-white border border-[#E5DDD0] rounded-lg text-sm cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedAddons((prev) =>
                                checked ? prev.filter((n) => n !== addon.name) : [...prev, addon.name]
                              )
                            }
                          />
                          <span>{addon.name}</span>
                        </span>
                        <span className="font-mono text-xs tabular-nums">+{formatINR(addon.price)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#574E46]">Spice Preference</p>
              <div className="grid grid-cols-3 gap-2">
                {['MILD', 'MEDIUM', 'SPICY'].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpicePref(sp)}
                    className={`py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      spicePref === sp
                        ? 'bg-[#1A1714] text-white border-[#1A1714]'
                        : 'bg-white text-[#574E46] border-[#DFD5C6]'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder="Kitchen note (e.g. less oil, no onion/garlic)"
              className="w-full px-3 py-2 text-sm bg-white border border-[#DFD5C6] rounded-lg"
            />

            <button
              type="button"
              onClick={() => {
                const variantObj = customizingItem.variantsJson.find((v) => v.name === selectedVariant);
                const addonObjs = customizingItem.addonsJson.filter((a) => selectedAddons.includes(a.name));
                addEntryToCart(
                  customizingItem,
                  selectedVariant,
                  variantObj?.priceDelta || 0,
                  addonObjs,
                  spicePref,
                  itemNotes
                );
                setCustomizingItem(null);
              }}
              className="w-full py-2.5 bg-[#B45309] text-white text-sm font-semibold rounded-lg hover:bg-[#92400E] cursor-pointer"
            >
              Add to Bag
            </button>
          </div>
        </div>
      )}

      {/* Slide-over Takeaway Bag Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#FAF7F2] h-full flex flex-col border-l border-[#DFD5C6]">
            <div className="p-5 border-b border-[#E5DDD0] flex items-center justify-between">
              <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Takeaway Order</h2>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  setPlacedOrderNum(null);
                  setDemoPaidReceipt(null);
                }}
                className="p-2 rounded-lg hover:bg-[#EFE8DC] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {placedOrderNum ? (
                <div className="p-6 bg-white border border-[#D4E2D0] rounded-xl text-center space-y-3">
                  <div className="w-10 h-10 mx-auto rounded-full bg-[#E8F3E6] text-[#1E7E34] flex items-center justify-center">
                    <Check className="w-5 h-5" />
                  </div>
                  {demoPaidReceipt && (
                    <span className="inline-block px-2.5 py-0.5 bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] rounded font-mono text-[10px] font-bold uppercase tracking-wider">
                      DEMO PAYMENT CONFIRMED · NO REAL MONEY CHARGED
                    </span>
                  )}
                  <h3 className="font-serif text-2xl font-semibold text-[#1A1714]">Order Sent to Kitchen</h3>
                  <p className="font-mono text-sm font-semibold text-[#9A5B1F]">{placedOrderNum}</p>
                  {demoPaidReceipt ? (
                    <div className="text-left p-3.5 bg-[#FAF7F2] border border-[#E5DDD0] rounded-lg space-y-1 text-xs text-[#574E46]">
                      <div className="flex justify-between">
                        <span>Demo Invoice</span>
                        <span className="font-mono font-semibold text-[#1A1714]">{demoPaidReceipt.invoiceNumber}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Demo Payment ID</span>
                        <span className="font-mono text-[#1A1714]">{demoPaidReceipt.gatewayPaymentId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Method</span>
                        <span className="font-mono text-[#1A1714]">{demoPaidReceipt.method}</span>
                      </div>
                      <div className="flex justify-between font-semibold text-[#1A1714] pt-1 border-t border-[#E5DDD0]">
                        <span>Simulated Total</span>
                        <span className="font-mono tabular-nums">{formatINR(demoPaidReceipt.amount)}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#574E46]">
                      Our kitchen has received your takeaway order. Payment is collected at the billing counter on pickup.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPlacedOrderNum(null);
                      setDemoPaidReceipt(null);
                      setCartOpen(false);
                    }}
                    className="mt-2 px-4 py-2 text-xs font-semibold bg-[#1A1714] text-white rounded-lg hover:bg-[#9A5B1F] transition-colors cursor-pointer"
                  >
                    Start Another Test Order
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <p className="font-serif text-xl text-[#1A1714]">Your takeaway bag is empty</p>
                  <p className="text-xs text-[#6F655B]">Select dishes from our menu or open a Table QR session for dine-in.</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((entry) => {
                      const unit =
                        Number(entry.menuItem.price) +
                        entry.variantDelta +
                        entry.addons.reduce((s, a) => s + a.price, 0);
                      return (
                        <div key={entry.key} className="p-3.5 bg-white border border-[#E5DDD0] rounded-lg flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-sm font-semibold text-[#1A1714]">{entry.menuItem.name}</p>
                            {(entry.variant || entry.addons.length > 0) && (
                              <p className="text-xs text-[#6F655B]">
                                {[entry.variant, ...entry.addons.map((a) => a.name)].filter(Boolean).join(' · ')}
                              </p>
                            )}
                            <p className="font-mono text-xs text-[#574E46] tabular-nums">
                              {formatINR(unit * entry.quantity)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 border border-[#DED4C5] rounded-lg px-1.5 py-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.key, -1)}
                              className="p-1 hover:bg-[#F2ECE1] rounded cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono text-xs font-semibold w-5 text-center tabular-nums">
                              {entry.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(entry.key, 1)}
                              className="p-1 hover:bg-[#F2ECE1] rounded cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Coupon */}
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

                  {/* Bill Breakdown */}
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
                      <span className="font-mono tabular-nums">{formatINR(gstAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-[#1A1714] pt-2 border-t border-[#EFE8DC]">
                      <span>Estimated Total</span>
                      <span className="font-mono tabular-nums">{formatINR(grandTotal)}</span>
                    </div>
                  </div>

                  {/* Guest Takeaway Details */}
                  <form onSubmit={placeTakeawayOrder} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DED4C5] rounded-lg"
                    />
                    <input
                      type="tel"
                      required
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="Mobile Number (+91)"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DED4C5] rounded-lg"
                    />
                    {orderError && <p className="text-xs text-[#B91C1C]">{orderError}</p>}

                    {/* Clearly Labelled Isolated DEMO PAYMENT MODE */}
                    <div className="p-3.5 bg-[#FEF9EC] border border-[#E8C574] rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#92400E]">
                        <span className="inline-flex items-center gap-1.5">
                          <FlaskConical className="w-3.5 h-3.5 text-[#B45309]" />
                          <span>Demo Payment Mode</span>
                        </span>
                        <span className="font-medium normal-case">No Real Money</span>
                      </div>
                      <button
                        type="button"
                        onClick={openDemoTakeawayPayment}
                        className="w-full py-2.5 bg-[#B45309] text-white text-sm font-semibold rounded-lg hover:bg-[#92400E] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <FlaskConical className="w-4 h-4" />
                        <span>Pay Online (Demo Mode) · {formatINR(grandTotal)}</span>
                      </button>
                      <p className="text-[11px] text-[#78350F]">
                        Test both successful and failed online checkout. Live Razorpay stays separate for later setup.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={placingOrder}
                      className="w-full py-2.5 bg-[#1A1714] text-white text-xs font-semibold rounded-lg hover:bg-[#3A332C] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {placingOrder
                        ? 'Sending to Kitchen...'
                        : `Place Order & Pay at Pickup Counter · ${formatINR(grandTotal)}`}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Isolated Demo Payment Mode Simulator Modal */}
      <DemoPaymentModal
        isOpen={demoPayOpen}
        onClose={() => setDemoPayOpen(false)}
        title="Takeaway · Demo Payment"
        subtitle={`${guestName || 'Takeaway Guest'} · ${guestPhone || 'Mobile'}`}
        amount={grandTotal}
        itemSummary={`${totalCount} takeaway item(s) · Order confirmed only on simulated success`}
        restaurantName={restaurant?.name || 'Venkatgiri Restaurant'}
        onExecute={executeDemoTakeawayPayment}
        onSuccessComplete={(receipt) => {
          setDemoPaidReceipt(receipt);
          setPlacedOrderNum(receipt.orderNumbers[0] || receipt.invoiceNumber);
          setCart([]);
          setCouponDiscount(0);
          setCouponCode('');
        }}
      />
    </div>
  );
};
