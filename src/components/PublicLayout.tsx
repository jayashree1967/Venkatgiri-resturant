import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, FlaskConical, MapPin, Menu, Phone, QrCode, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Language } from '../i18n/translations';
import { formatTime12h, isOpenNowIST } from '../utils/format';
import { BrandMark } from './BrandMark';

interface QrDirectoryItem {
  tableId: number;
  tableNumber: string;
  label: string;
  section: string;
  capacity: number;
  status: string;
  token: string;
}

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language, setLanguage, t, restaurant, qrModalOpen, openQrModal, closeQrModal } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [qrTables, setQrTables] = useState<QrDirectoryItem[]>([]);
  const [manualToken, setManualToken] = useState('');
  const [paymentMode, setPaymentMode] = useState<{ demoModeEnabled: boolean; liveRazorpayConfigured: boolean }>({
    demoModeEnabled: true,
    liveRazorpayConfigured: false,
  });

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((d) => {
        if (d && typeof d.demoModeEnabled === 'boolean') {
          setPaymentMode({
            demoModeEnabled: d.demoModeEnabled,
            liveRazorpayConfigured: Boolean(d.liveRazorpayConfigured),
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (qrModalOpen && qrTables.length === 0) {
      fetch('/api/tables/qr-directory')
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.tables)) setQrTables(d.tables);
        })
        .catch(() => {});
    }
  }, [qrModalOpen, qrTables.length]);

  const navItems = [
    { label: t.nav.menu, to: '/menu' },
    { label: t.nav.story, to: '/story' },
    { label: t.nav.gallery, to: '/gallery' },
    { label: t.nav.reviews, to: '/reviews' },
    { label: t.nav.contact, to: '/contact' },
  ];

  const handleManualTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualToken.trim().replace(/^.*\/table\//, '');
    if (!cleaned) return;
    closeQrModal();
    navigate(`/table/${cleaned}`);
  };

  const openNow = restaurant
    ? isOpenNowIST(restaurant.openingTime, restaurant.closingTime)
    : true;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1A1714]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#E7DFD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309] rounded"
          >
            <BrandMark logoUrl={restaurant?.logoUrl} size={28} />
            <span className="font-serif text-2xl font-semibold tracking-tight text-[#1A1714] whitespace-nowrap">
              Venkatgiri
            </span>
          </Link>

          {/* Zone 2: 5 clean single-line navigation links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#574E46]"
          >
            {navItems.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors duration-150 border-b-2 ${
                    active
                      ? 'text-[#1A1714] border-[#B45309]'
                      : 'border-transparent hover:text-[#1A1714] hover:border-[#D6C9B8]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={openQrModal}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#9A5B1F] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>{t.nav.tableOrder}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#1A1714] hover:bg-[#EFE8DC]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E7DFD3] bg-[#FAF7F2] px-4 py-4 space-y-2">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="block py-2.5 px-3 text-base font-medium text-[#1A1714] hover:bg-[#EFE8DC] rounded-lg"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/reserve"
              className="block py-2.5 px-3 text-base font-medium text-[#1A1714] hover:bg-[#EFE8DC] rounded-lg"
            >
              {t.nav.reserve}
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openQrModal();
              }}
              className="w-full mt-2 py-3 px-4 bg-[#1A1714] text-[#FAF7F2] text-sm font-medium rounded-lg flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4" />
              <span>{t.nav.tableOrder}</span>
            </button>
          </div>
        )}
      </header>

      {/* Clearly Labelled Demo Payment Mode Strip (Non-Sticky, Only Shown While Live Razorpay Is Unconfigured) */}
      {paymentMode.demoModeEnabled && !paymentMode.liveRazorpayConfigured && (
        <div className="bg-[#231910] text-[#FDE68A] border-b border-[#4D3419] text-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              <span>
                <strong className="uppercase tracking-wider text-[#FBBF24]">Demo Payment Mode:</strong> Simulate both
                successful &amp; failed payments with zero real charges. Live Razorpay remains isolated for later setup.
              </span>
            </div>
            <Link
              to="/menu"
              className="font-semibold text-[#FBBF24] hover:text-white underline underline-offset-2 whitespace-nowrap"
            >
              Test Demo Checkout →
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1">{children}</main>

      {/* Editorial Footer */}
      <footer className="bg-[#161412] text-[#E5DDD2] border-t border-[#2A2622]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <BrandMark logoUrl={restaurant?.logoUrl} size={32} light />
              <span className="font-serif text-2xl font-semibold text-[#FAF7F2]">
                {restaurant?.name || 'Venkatgiri Restaurant'}
              </span>
            </div>
            <p className="text-sm text-[#A99F93] leading-relaxed">
              {restaurant?.cuisineSummary || 'North Indian · South Indian · Chinese · Biryani'}
            </p>
            <div className="flex items-center gap-3 pt-2">
              {(['en', 'kn', 'hi'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    language === lang
                      ? 'bg-[#C27832] text-[#161412] border-[#C27832]'
                      : 'border-[#332E29] text-[#C5BCB0] hover:border-[#C27832]'
                  }`}
                >
                  {lang === 'en' ? 'English' : lang === 'kn' ? 'ಕನ್ನಡ' : 'हिन्दी'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="font-serif text-lg text-[#FAF7F2]">Location & Hours</h4>
            <p className="text-sm text-[#A99F93] flex items-start gap-2 leading-relaxed">
              <MapPin className="w-4 h-4 mt-0.5 text-[#C27832] shrink-0" />
              <span>
                {restaurant?.address || 'Jewargi Road, 1-1851/3/5, near Banjara Circle, Uday Nagar'},{' '}
                {restaurant?.city || 'Kalaburagi'}, {restaurant?.state || 'Karnataka'}{' '}
                {restaurant?.postalCode || '585102'}
              </span>
            </p>
            <p className="text-sm text-[#A99F93] flex items-center gap-2 tabular-nums">
              <Phone className="w-4 h-4 text-[#C27832] shrink-0" />
              <a
                href={`tel:${(restaurant?.phone || '+919902109444').replace(/\s+/g, '')}`}
                className="hover:text-[#FAF7F2] transition-colors"
              >
                {restaurant?.phone || '+91 99021 09444'}
              </a>
            </p>
            <p className="text-xs text-[#8A8075] tabular-nums">
              Daily {formatTime12h(restaurant?.openingTime)} – {formatTime12h(restaurant?.closingTime)} ·{' '}
              <span className={openNow ? 'text-[#86B87A]' : 'text-[#D48A78]'}>
                {openNow ? t.hero.openNow : t.hero.closedNow}
              </span>
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="font-serif text-lg text-[#FAF7F2]">Dining & Services</h4>
            <ul className="space-y-2 text-sm text-[#A99F93]">
              <li>
                <Link to="/menu" className="hover:text-[#FAF7F2] transition-colors">
                  Explore Digital Menu
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openQrModal}
                  className="hover:text-[#FAF7F2] transition-colors cursor-pointer"
                >
                  Order at Your Table (QR)
                </button>
              </li>
              <li>
                <Link to="/reserve" className="hover:text-[#FAF7F2] transition-colors">
                  Reserve a Table
                </Link>
              </li>
              <li>
                <Link to="/admin" className="text-[#D99B52] hover:text-[#FAF7F2] transition-colors">
                  Owner & Admin Console
                </Link>
              </li>
              <li>
                <Link to="/staff" className="text-[#D99B52] hover:text-[#FAF7F2] transition-colors">
                  Staff Dashboard (Kitchen · Floor · Stock)
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="font-serif text-lg text-[#FAF7F2]">Public Directories</h4>
            <p className="text-xs text-[#8A8075] leading-relaxed">
              Independent third-party listings for reference (no official affiliation claimed).
            </p>
            <ul className="space-y-2 text-sm text-[#A99F93]">
              <li>
                <a
                  href={restaurant?.publicListingSnapshot.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#FAF7F2]"
                >
                  <span>Google Maps Listing</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
              <li>
                <a
                  href={restaurant?.publicListingSnapshot.zomatoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#FAF7F2]"
                >
                  <span>Zomato Listing</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
              <li>
                <a
                  href={restaurant?.publicListingSnapshot.magicpinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#FAF7F2]"
                >
                  <span>Magicpin Listing</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
              <li>
                <a
                  href={restaurant?.publicListingSnapshot.tripadvisorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#FAF7F2]"
                >
                  <span>Tripadvisor Reviews</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#26221E]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#8A8075]">
            <p>© {new Date().getFullYear()} Venkatgiri Restaurant, Kalaburagi (Gulbarga), Karnataka.</p>
            <p>
              Business profile status:{' '}
              {restaurant?.verificationFlags.address && restaurant?.verificationFlags.menuPrices
                ? 'Owner Verified'
                : 'Candidate Listing — Pending Owner Verification'}
            </p>
          </div>
        </div>
      </footer>

      {/* Interactive Table QR Launcher Modal */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
        >
          <div className="bg-[#FAF7F2] border border-[#DFD5C6] rounded-xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#E7DFD3] pb-4">
              <div>
                <h2 id="qr-modal-title" className="font-serif text-2xl font-semibold text-[#1A1714]">
                  Order at Your Table
                </h2>
                <p className="text-sm text-[#574E46] mt-1">
                  Scan your physical table QR code or select your seated table below to open a locked ordering session.
                </p>
              </div>
              <button
                type="button"
                onClick={closeQrModal}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[#574E46] hover:bg-[#EFE8DC] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleManualTokenSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Paste scanned QR link or secure table token..."
                className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-[#D8CEBE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B45309]"
              />
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium bg-[#B45309] text-white rounded-lg hover:bg-[#92400E] transition-colors whitespace-nowrap cursor-pointer"
              >
                Open Session
              </button>
            </form>

            <div>
              <p className="text-xs font-medium text-[#6F655B] mb-3">
                Active Dining Tables (Secure Tokenized QR Sessions)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {qrTables.map((tbl) => (
                  <button
                    key={tbl.tableId}
                    type="button"
                    onClick={() => {
                      closeQrModal();
                      navigate(`/table/${tbl.token}`);
                    }}
                    className="text-left p-3.5 bg-white border border-[#E5DDD0] rounded-lg hover:border-[#B45309] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-[#1A1714]">{tbl.label}</span>
                      <span className="font-mono text-xs text-[#8A7F73]">{tbl.tableNumber}</span>
                    </div>
                    <p className="text-xs text-[#6F655B] mt-1">
                      {tbl.section} · {tbl.capacity} seats
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
