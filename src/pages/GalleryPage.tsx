import React, { useState } from 'react';
import { ExternalLink, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

const GALLERY_ITEMS = [
  {
    id: 'feast',
    title: 'Multi-Cuisine Vegetarian Banquet',
    category: 'Cuisine',
    src: '/src/assets/images/hero_venkatgiri_feast_1795957262749.jpg',
    caption: 'Illustrative culinary presentation representing North Indian, South Indian, and Biryani favourites.',
  },
  {
    id: 'dining',
    title: 'Family Dining Room Ambience',
    category: 'Dining Space',
    src: '/src/assets/images/interior_venkatgiri_dining_1795957266592.jpg',
    caption: 'Illustrative dining hall photography — ready to be replaced with verified outlet interior photos.',
  },
  {
    id: 'dosa',
    title: 'Crispy Masala Dosa & Sambar',
    category: 'Cuisine',
    src: '/src/assets/images/dish_south_indian_dosa_1795957262150.jpg',
    caption: 'Illustrative South Indian tiffin photography featuring golden dosa, coconut chutney, and sambar.',
  },
  {
    id: 'north',
    title: 'Kaju Kurma, Paneer & Garlic Butter Naan',
    category: 'Cuisine',
    src: '/src/assets/images/dish_north_indian_thali_1795957264067.jpg',
    caption: 'Illustrative North Indian main course photography served in traditional copper handis.',
  },
  {
    id: 'biryani',
    title: 'Veg Hyderabadi Dum Biryani',
    category: 'Cuisine',
    src: '/src/assets/images/dish_veg_hyderabadi_biryani_1795957265205.jpg',
    caption: 'Illustrative saffron basmati vegetable biryani served with spiced cucumber raita.',
  },
  {
    id: 'chinese',
    title: 'Gobi Manchurian & Chilli Paneer Dry',
    category: 'Cuisine',
    src: '/src/assets/images/dish_indo_chinese_starters_1795957266947.jpg',
    caption: 'Illustrative Indo-Chinese wok starters tossed with scallions and capsicum.',
  },
];

export const GalleryPage: React.FC = () => {
  const { restaurant } = useApp();
  const [filter, setFilter] = useState<'All' | 'Cuisine' | 'Dining Space'>('All');
  const [activePhoto, setActivePhoto] = useState<(typeof GALLERY_ITEMS)[number] | null>(null);

  const visible = filter === 'All' ? GALLERY_ITEMS : GALLERY_ITEMS.filter((g) => g.category === filter);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#E5DDD0]">
        <div>
          <p className="text-xs font-medium text-[#9A5B1F]">Visual Showcase</p>
          <h1 className="font-serif text-4xl sm:text-5xl font-semibold text-[#1A1714] mt-1">Gallery</h1>
          <p className="text-sm text-[#574E46] mt-2 max-w-2xl">
            Curated culinary and dining atmosphere photography representing Venkatgiri Restaurant’s multi-cuisine menu.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EFE8DC] rounded-lg self-start">
          {(['All', 'Cuisine', 'Dining Space'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === cat ? 'bg-white text-[#1A1714] shadow-sm' : 'text-[#574E46] hover:text-[#1A1714]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Licensing & Ownership Transparency Notice */}
      <div className="p-4 bg-[#F6EFE4] border border-[#E2D4BE] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5C4B38]">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#9A5B1F] mt-0.5 shrink-0" />
          <p>
            <strong>Photography Attribution:</strong> Images below are curated illustrative photography until the
            outlet owner uploads authorized venue exterior, interior, and dish photographs in the Owner Verification
            dashboard. Third-party images are never scraped or hotlinked.
          </p>
        </div>
        {restaurant?.publicListingSnapshot.magicpinUrl && (
          <a
            href={restaurant.publicListingSnapshot.magicpinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#9A5B1F] font-medium whitespace-nowrap hover:underline"
          >
            <span>Public Directory Photos</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visible.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActivePhoto(item)}
            className="group text-left bg-white border border-[#E6DDD0] rounded-xl overflow-hidden hover:border-[#C27832] transition-colors cursor-pointer"
          >
            <div className="aspect-[4/3] overflow-hidden bg-[#161412]">
              <img
                src={item.src}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#9A5B1F]">{item.category} · Illustrative Photo</p>
              <h3 className="font-serif text-xl font-semibold text-[#1A1714]">{item.title}</h3>
              <p className="text-xs text-[#6F655B] leading-relaxed">{item.caption}</p>
            </div>
          </button>
        ))}
      </div>

      {activePhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActivePhoto(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#161412] rounded-xl overflow-hidden border border-[#2F2A25]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-[#2A2520]">
              <span className="font-serif text-xl text-[#FAF7F2]">{activePhoto.title}</span>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="p-1.5 text-[#A99F93] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={activePhoto.src}
              alt={activePhoto.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[72vh] object-contain bg-black"
            />
            <p className="px-5 py-3 text-xs text-[#BFB5A8]">{activePhoto.caption}</p>
          </div>
        </div>
      )}
    </div>
  );
};
