import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Calendar, Clock, MapPin, Navigation, Phone, QrCode, Star, Utensils } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR, formatTime12h, getLocalizedText, isOpenNowIST } from '../utils/format';

const HERO_IMG = '/src/assets/images/hero_venkatgiri_feast_1795957262749.jpg';
const IMG_DOSA = '/src/assets/images/dish_south_indian_dosa_1795957262150.jpg';
const IMG_NORTH = '/src/assets/images/dish_north_indian_thali_1795957264067.jpg';
const IMG_BIRYANI = '/src/assets/images/dish_veg_hyderabadi_biryani_1795957265205.jpg';
const IMG_CHINESE = '/src/assets/images/dish_indo_chinese_starters_1795957266947.jpg';
const IMG_INTERIOR = '/src/assets/images/interior_venkatgiri_dining_1795957266592.jpg';

const FEATURED_CUISINES = [
  {
    title: 'South Indian Tiffins & Dosas',
    subtitle: 'Crisp Masala Dosa · Onion Dosa · Butter Dosa · Set Dosa',
    slug: 'breakfast',
    image: IMG_DOSA,
    note: 'Freshly griddled from morning onwards',
  },
  {
    title: 'North Indian Curries & Tandoor',
    subtitle: 'Kaju Kurma · Paneer Pasanda · Dal Makhani · Butter Naan',
    slug: 'main-course',
    image: IMG_NORTH,
    note: 'Slow-simmered gravies and clay-oven breads',
  },
  {
    title: 'Aromatic Biryanis & Pulao',
    subtitle: 'Veg Hyderabadi Biryani · Soya Bean Biryani · Dal Khichdi',
    slug: 'rice-biryani',
    image: IMG_BIRYANI,
    note: 'Long-grain basmati layered with whole spices',
  },
  {
    title: 'Indo-Chinese Wok & Starters',
    subtitle: 'Gobi Manchurian · Chilli Paneer Dry · Schezwan Noodles',
    slug: 'starters',
    image: IMG_CHINESE,
    note: 'High-flame tossed starters and crisp platters',
  },
];

const GALLERY_STRIP = [
  { img: IMG_DOSA, title: 'Masala Dosa & Sambar', category: 'South Indian' },
  { img: IMG_NORTH, title: 'Kaju Kurma & Butter Naan', category: 'North Indian' },
  { img: IMG_BIRYANI, title: 'Veg Hyderabadi Biryani', category: 'Biryani' },
  { img: IMG_CHINESE, title: 'Gobi Manchurian & Chilli Paneer', category: 'Indo-Chinese' },
  { img: IMG_INTERIOR, title: 'Family Dining Hall', category: 'Atmosphere' },
];

export const HomePage: React.FC = () => {
  const { t, language, restaurant, menuItems, openQrModal } = useApp();
  const openNow = restaurant ? isOpenNowIST(restaurant.openingTime, restaurant.closingTime) : true;
  const signatureDishes = menuItems.filter((m) => m.isBestseller || m.isRecommended).slice(0, 6);

  return (
    <div>
      {/* 1. Full-Screen Cinematic Hero */}
      <section className="relative min-h-[84vh] flex items-end bg-[#161412] overflow-hidden">
        <motion.img
          src={HERO_IMG}
          alt="Lavish vegetarian North Indian, South Indian, and Biryani feast at Venkatgiri Restaurant"
          referrerPolicy="no-referrer"
          initial={{ scale: 1.07 }}
          animate={{ scale: 1.0 }}
          transition={{ duration: 14, ease: 'easeOut' }}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161412] via-[#161412]/65 to-[#161412]/25" />

        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-28 pb-14 lg:pb-20">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl space-y-6"
          >
            <p className="text-sm font-medium tracking-wide text-[#E2B072]">
              Jewargi Road, near Banjara Circle · Kalaburagi (Gulbarga), Karnataka
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#FAF7F2] leading-[1.08]">
              {t.hero.headline}
            </h1>
            <p className="text-base sm:text-lg text-[#D8CFC2] leading-relaxed max-w-2xl">
              {t.hero.subheadline}
            </p>

            {/* Primary CTA Cluster */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/menu"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#C27832] text-[#161412] rounded-lg hover:bg-[#D48A42] transition-colors whitespace-nowrap"
              >
                <Utensils className="w-4 h-4" />
                <span>{t.hero.exploreMenu}</span>
              </Link>
              <button
                type="button"
                onClick={openQrModal}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium bg-[#FAF7F2] text-[#1A1714] rounded-lg hover:bg-[#EFE8DC] transition-colors whitespace-nowrap cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>{t.hero.orderAtTable}</span>
              </button>
              <Link
                to="/reserve"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#FAF7F2] border border-[#FAF7F2]/35 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                <Calendar className="w-4 h-4" />
                <span>{t.hero.reserveTable}</span>
              </Link>
              <a
                href={
                  restaurant?.publicListingSnapshot.googleMapsUrl ||
                  'https://www.google.com/maps/search/?api=1&query=Venkatgiri+Restaurant+Jewargi+Road+Kalaburagi'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-[#E2B072] hover:text-[#FAF7F2] transition-colors whitespace-nowrap"
              >
                <Navigation className="w-4 h-4" />
                <span>{t.hero.getDirections}</span>
              </a>
            </div>
          </motion.div>

          {/* Clean Full-Width Info Strip below Hero Split (No pills, tabular numbers) */}
          <div className="mt-12 pt-6 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm text-[#D8CFC2]">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#D99B52] mt-0.5 shrink-0" />
              <div>
                <p className="text-[#FAF7F2] font-medium">Banjara Circle, Uday Nagar</p>
                <p className="text-xs text-[#A99F93] mt-0.5">Jewargi Road, Kalaburagi 585102</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Star className="w-4 h-4 text-[#D99B52] mt-0.5 shrink-0" />
              <div>
                <p className="text-[#FAF7F2] font-medium tabular-nums">
                  {restaurant?.publicListingSnapshot.googleRating || 3.9} / 5 Rating
                </p>
                <p className="text-xs text-[#A99F93] mt-0.5 tabular-nums">
                  {(restaurant?.publicListingSnapshot.googleReviewCount || 3222).toLocaleString('en-IN')} public Google reviews
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#D99B52] mt-0.5 shrink-0" />
              <div>
                <p className={`font-medium ${openNow ? 'text-[#8EC582]' : 'text-[#E39686]'}`}>
                  {openNow ? t.hero.openNow : t.hero.closedNow}
                </p>
                <p className="text-xs text-[#A99F93] mt-0.5 tabular-nums">
                  {formatTime12h(restaurant?.openingTime)} – {formatTime12h(restaurant?.closingTime)} IST
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Phone className="w-4 h-4 text-[#D99B52] mt-0.5 shrink-0" />
              <div>
                <a
                  href={`tel:${(restaurant?.phone || '+919902109444').replace(/\s+/g, '')}`}
                  className="text-[#FAF7F2] font-medium hover:text-[#E2B072] tabular-nums"
                >
                  {restaurant?.phone || '+91 99021 09444'}
                </a>
                <p className="text-xs text-[#A99F93] mt-0.5">{t.hero.costForTwo}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Culinary Specialties Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-10 border-b border-[#E5DDD0]">
          <div>
            <p className="text-xs font-medium text-[#9A5B1F] mb-2">Four Culinary Traditions Under One Roof</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1A1714]">
              Freshly Prepared Vegetarian Kitchen
            </h2>
          </div>
          <Link
            to="/menu"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#9A5B1F] hover:text-[#1A1714] transition-colors whitespace-nowrap"
          >
            <span>View Full Menu ({menuItems.length} items)</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {FEATURED_CUISINES.map((cuisine) => (
            <Link
              key={cuisine.slug}
              to={`/menu?category=${cuisine.slug}`}
              className="group block bg-white border border-[#E7DFD3] rounded-xl overflow-hidden hover:border-[#C27832] transition-all duration-200"
            >
              <div className="aspect-[4/3] overflow-hidden bg-[#EFE8DC]">
                <img
                  src={cuisine.image}
                  alt={cuisine.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <div className="p-5 space-y-2">
                <h3 className="font-serif text-xl font-semibold text-[#1A1714] group-hover:text-[#9A5B1F] transition-colors">
                  {cuisine.title}
                </h3>
                <p className="text-xs text-[#6F655B] leading-relaxed">{cuisine.subtitle}</p>
                <p className="text-xs text-[#9A5B1F] pt-1">{cuisine.note}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Signature Dishes Preview + Animated Scrolling Food Gallery */}
      <section className="bg-[#F2ECE1] border-y border-[#E5DDD0] py-20 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#9A5B1F] mb-2">Guest Favourites in Kalaburagi</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1A1714]">
              Popular Picks from Our Kitchen
            </h2>
          </div>
          <p className="text-xs text-[#6F655B] max-w-sm">
            {restaurant?.verificationFlags.menuPrices
              ? 'Prices verified by Venkatgiri Restaurant management.'
              : 'Indicative menu from public listings — final outlet prices confirmed by owner.'}
          </p>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-14">
          {signatureDishes.map((item) => (
            <div
              key={item.id}
              className="bg-[#FAF7F2] border border-[#E3DACB] rounded-xl p-5 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-semibold text-base text-[#1A1714]">
                    {getLocalizedText(language, item.name, item.nameKn, item.nameHi)}
                  </h3>
                  <span className="font-mono text-sm font-semibold text-[#1A1714] tabular-nums shrink-0">
                    {formatINR(item.price)}
                  </span>
                </div>
                <p className="text-xs text-[#6F655B] mt-1.5 leading-relaxed">{item.description}</p>
              </div>
              <div className="flex items-center justify-between text-xs text-[#7D7267] pt-3 border-t border-[#EBE4D8]">
                <span>
                  Pure Veg · {item.spiceLevel.toLowerCase()} · {item.prepTimeMins} {t.common.mins}
                </span>
                <Link to="/menu" className="text-[#9A5B1F] font-medium hover:underline">
                  Order
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Smooth Scrolling Culinary Strip */}
        <div className="relative w-full overflow-hidden">
          <div className="flex gap-5 w-max animate-slow-marquee px-4">
            {[...GALLERY_STRIP, ...GALLERY_STRIP].map((slide, idx) => (
              <div
                key={`${slide.title}-${idx}`}
                className="w-72 sm:w-80 shrink-0 rounded-xl overflow-hidden bg-[#161412] border border-[#2A2622]"
              >
                <div className="aspect-[16/10] overflow-hidden">
                  <img
                    src={slide.img}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="px-4 py-3 flex items-center justify-between text-xs">
                  <span className="text-[#FAF7F2] font-medium">{slide.title}</span>
                  <span className="text-[#C27832]">{slide.category}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Dining Space & Table QR Ordering Experience */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-[#E5DDD0] bg-[#161412] min-h-[320px]">
            <img
              src={IMG_INTERIOR}
              alt="Venkatgiri Restaurant contemporary dining room atmosphere (illustrative photography)"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-[#9A5B1F]">Table-Side Digital Hospitality</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1A1714] leading-tight">
              Scan at Your Table. Track Every Dish Live from Our Kitchen.
            </h2>
            <p className="text-sm sm:text-base text-[#574E46] leading-relaxed">
              Every table at Venkatgiri is equipped with a unique, tamper-proof QR code. Browse our menu in English,
              Kannada, or Hindi, customize spice levels and add-ons, add dishes anytime during your meal, request water
              or a waiter with one tap, and settle your itemized GST bill seamlessly.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#E5DDD0]">
              <div>
                <p className="font-mono text-lg font-semibold text-[#1A1714] tabular-nums">01</p>
                <p className="text-sm font-medium text-[#1A1714] mt-1">Scan Table QR</p>
                <p className="text-xs text-[#6F655B] mt-0.5">No app install or login needed</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-[#1A1714] tabular-nums">02</p>
                <p className="text-sm font-medium text-[#1A1714] mt-1">Direct to Kitchen</p>
                <p className="text-xs text-[#6F655B] mt-0.5">Live prep timer and status updates</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-[#1A1714] tabular-nums">03</p>
                <p className="text-sm font-medium text-[#1A1714] mt-1">One-Tap Service</p>
                <p className="text-xs text-[#6F655B] mt-0.5">Call waiter, water, or digital bill</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={openQrModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#9A5B1F] transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Try Table QR Ordering</span>
              </button>
              <Link
                to="/story"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-[#D4C8B8] text-[#1A1714] rounded-lg hover:border-[#1A1714] transition-colors"
              >
                <span>Read Our Story</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
