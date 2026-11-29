import React from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { useApp } from '../context/AppContext';

const IMG_INTERIOR = '/src/assets/images/interior_venkatgiri_dining_1795957266592.jpg';
const IMG_NORTH = '/src/assets/images/dish_north_indian_thali_1795957264067.jpg';

export const StoryPage: React.FC = () => {
  const { restaurant } = useApp();

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
      <div className="max-w-3xl space-y-4">
        <p className="text-xs font-medium text-[#9A5B1F]">Kalaburagi (Gulbarga), Karnataka</p>
        <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714]">
          Our Story & Culinary Philosophy
        </h1>
        <p className="text-base text-[#574E46] leading-relaxed">
          {restaurant?.storyContent ||
            'Venkatgiri Restaurant serves guests in Kalaburagi with freshly prepared North Indian curries, crisp South Indian tiffins, Indo-Chinese favourites, and aromatic biryanis.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 rounded-xl overflow-hidden border border-[#E5DDD0] bg-[#161412]">
          <img
            src={IMG_INTERIOR}
            alt="Dining hall hospitality atmosphere (illustrative photography)"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-5 rounded-xl overflow-hidden border border-[#E5DDD0] bg-[#161412]">
          <img
            src={IMG_NORTH}
            alt="Traditional vegetarian curries and clay-oven breads"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-6 border-t border-[#E5DDD0]">
        <div className="space-y-2">
          <p className="font-mono text-xs text-[#9A5B1F]">01</p>
          <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Multi-Cuisine Vegetarian Kitchen</h2>
          <p className="text-sm text-[#574E46] leading-relaxed">
            From early morning South Indian idlis and golden masala dosas to hearty North Indian paneer curries,
            tandoori breads, fragrant vegetable biryanis, and high-flame Indo-Chinese starters.
          </p>
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs text-[#9A5B1F]">02</p>
          <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Fresh Preparation & Clarity</h2>
          <p className="text-sm text-[#574E46] leading-relaxed">
            Every dish is prepared to order with customizable spice preferences and clear allergen awareness so families,
            students, and travellers in Gulbarga dine comfortably.
          </p>
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs text-[#9A5B1F]">03</p>
          <h2 className="font-serif text-2xl font-semibold text-[#1A1714]">Modern Table Hospitality</h2>
          <p className="text-sm text-[#574E46] leading-relaxed">
            Combining warm local service with instant QR table ordering, live kitchen tracking, and transparent GST
            billing designed for smooth group and family dining.
          </p>
        </div>
      </div>

      {/* Transparency notice: no fabricated founding dates, awards, or chef names */}
      <div className="p-5 bg-[#F4EDE1] border border-[#E2D4BE] rounded-xl flex items-start gap-3 text-sm text-[#5C4B38]">
        <Info className="w-4 h-4 text-[#9A5B1F] mt-1 shrink-0" />
        <div className="space-y-1">
          <p className="font-medium text-[#1A1714]">Verified Business Information Policy</p>
          <p className="text-xs leading-relaxed">
            In keeping with factual accuracy, founding dates, ownership history, chef profiles, and awards are published
            only after direct approval by Venkatgiri Restaurant management inside the Owner Verification panel.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          to="/menu"
          className="px-6 py-3 text-sm font-medium bg-[#1A1714] text-[#FAF7F2] rounded-lg hover:bg-[#9A5B1F] transition-colors"
        >
          Explore Our Menu
        </Link>
        <Link
          to="/reserve"
          className="px-6 py-3 text-sm font-medium border border-[#D4C8B8] text-[#1A1714] rounded-lg hover:border-[#1A1714] transition-colors"
        >
          Reserve a Table
        </Link>
      </div>
    </div>
  );
};
