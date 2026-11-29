export type Language = 'en' | 'kn' | 'hi';

export interface TranslationDict {
  nav: {
    menu: string;
    story: string;
    gallery: string;
    reviews: string;
    contact: string;
    tableOrder: string;
    reserve: string;
    staffPortal: string;
  };
  hero: {
    headline: string;
    subheadline: string;
    exploreMenu: string;
    orderAtTable: string;
    reserveTable: string;
    getDirections: string;
    openNow: string;
    closedNow: string;
    costForTwo: string;
  };
  menu: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    allCategories: string;
    bestsellers: string;
    recommended: string;
    addToCart: string;
    unavailable: string;
    draftPriceNotice: string;
    verifiedMenuBadge: string;
    customize: string;
    aiSuggest: string;
  };
  tableOrder: {
    lockedNotice: string;
    callWaiter: string;
    water: string;
    extraPlates: string;
    cutlery: string;
    tissues: string;
    requestBill: string;
    reportProblem: string;
    yourCart: string;
    placeOrder: string;
    liveTracking: string;
    couponPlaceholder: string;
    apply: string;
  };
  common: {
    pureVeg: string;
    mins: string;
    rupee: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationDict> = {
  en: {
    nav: {
      menu: 'Menu',
      story: 'Our Story',
      gallery: 'Gallery',
      reviews: 'Reviews',
      contact: 'Contact',
      tableOrder: 'Table Order',
      reserve: 'Reserve',
      staffPortal: 'Operations Portal',
    },
    hero: {
      headline: 'Experience the Taste of Great Food at Venkatgiri',
      subheadline:
        'Discover delicious North Indian, South Indian and Chinese favourites, freshly prepared for memorable dining experiences in Gulbarga.',
      exploreMenu: 'Explore Our Menu',
      orderAtTable: 'Order at Your Table',
      reserveTable: 'Reserve a Table',
      getDirections: 'Get Directions',
      openNow: 'Open Now',
      closedNow: 'Currently Closed',
      costForTwo: 'Approx. ₹500 for two',
    },
    menu: {
      title: 'Explore Our Menu',
      subtitle: 'Freshly prepared vegetarian North Indian, South Indian, Chinese & Biryani specialities.',
      searchPlaceholder: 'Search dosas, paneer, biryani, noodles...',
      allCategories: 'All Dishes',
      bestsellers: 'Best Sellers',
      recommended: 'Recommended',
      addToCart: 'Add',
      unavailable: 'Currently Unavailable',
      draftPriceNotice:
        'Starting menu assembled from public listings — prices and availability await final outlet owner confirmation.',
      verifiedMenuBadge: 'Owner Verified Menu',
      customize: 'Customize',
      aiSuggest: 'AI Dish Pairings',
    },
    tableOrder: {
      lockedNotice: 'Verified QR Session — Orders are routed directly to our kitchen for this table.',
      callWaiter: 'Call Waiter',
      water: 'Drinking Water',
      extraPlates: 'Extra Plates',
      cutlery: 'Cutlery',
      tissues: 'Tissues',
      requestBill: 'Request Bill',
      reportProblem: 'Report Issue',
      yourCart: 'Your Table Order',
      placeOrder: 'Confirm & Send to Kitchen',
      liveTracking: 'Live Kitchen Tracking',
      couponPlaceholder: 'Promo code (e.g. WELCOME10)',
      apply: 'Apply',
    },
    common: {
      pureVeg: 'Pure Veg',
      mins: 'mins',
      rupee: '₹',
    },
  },
  kn: {
    nav: {
      menu: 'ಮೆನು',
      story: 'ನಮ್ಮ ಕಥೆ',
      gallery: 'ಗ್ಯಾಲರಿ',
      reviews: 'ವಿಮರ್ಶೆಗಳು',
      contact: 'ಸಂಪರ್ಕಿಸಿ',
      tableOrder: 'ಟೇಬಲ್ ಆರ್ಡರ್',
      reserve: 'ಟೇಬಲ್ ಕಾಯ್ದಿರಿಸಿ',
      staffPortal: 'ಆಡಳಿತ ಪೋರ್ಟಲ್',
    },
    hero: {
      headline: 'ವೆಂಕಟಗಿರಿಯಲ್ಲಿ ರುಚಿಕರವಾದ ಭೋಜನದ ಅನುಭವ ಪಡೆಯಿರಿ',
      subheadline:
        'ಕಲಬುರಗಿಯಲ್ಲಿ ತಾಜಾವಾಗಿ ತಯಾರಿಸಿದ ಉತ್ತರ ಭಾರತೀಯ, ದಕ್ಷಿಣ ಭಾರತೀಯ ಮತ್ತು ಚೈನೀಸ್ ಶುದ್ಧ ಸಸ್ಯಾಹಾರಿ ಖಾದ್ಯಗಳನ್ನು ಸವಿಯಿರಿ.',
      exploreMenu: 'ಮೆನು ನೋಡಿ',
      orderAtTable: 'ಟೇಬಲ್‌ನಿಂದ ಆರ್ಡರ್ ಮಾಡಿ',
      reserveTable: 'ಟೇಬಲ್ ಕಾಯ್ದಿರಿಸಿ',
      getDirections: 'ದಾರಿ ನೋಡಿ',
      openNow: 'ಈಗ ತೆರೆದಿದೆ',
      closedNow: 'ಈಗ ಮುಚ್ಚಿದೆ',
      costForTwo: 'ಇಬ್ಬರಿಗೆ ಅಂದಾಜು ₹500',
    },
    menu: {
      title: 'ನಮ್ಮ ಮೆನು',
      subtitle: 'ತಾಜಾವಾಗಿ ತಯಾರಿಸಿದ ಉತ್ತರ ಭಾರತೀಯ, ದಕ್ಷಿಣ ಭಾರತೀಯ, ಚೈನೀಸ್ ಮತ್ತು ಬಿರಿಯಾನಿ ಖಾದ್ಯಗಳು.',
      searchPlaceholder: 'ದೋಸೆ, ಪನೀರ್, ಬಿರಿಯಾನಿ ಹುಡುಕಿ...',
      allCategories: 'ಎಲ್ಲಾ ಖಾದ್ಯಗಳು',
      bestsellers: 'ಹೆಚ್ಚು ಇಷ್ಟಪಟ್ಟವು',
      recommended: 'ಶಿಫಾರಸು ಮಾಡಿದವು',
      addToCart: 'ಸೇರಿಸಿ',
      unavailable: 'ಲಭ್ಯವಿಲ್ಲ',
      draftPriceNotice: 'ಸಾರ್ವಜನಿಕ ಪಟ್ಟಿಯಿಂದ ಸಂಗ್ರಹಿಸಿದ ಆರಂಭಿಕ ಮೆನು — ದರಗಳು ಮಾಲೀಕರ ದೃಢೀಕರಣಕ್ಕೆ ಬಾಕಿ ಇವೆ.',
      verifiedMenuBadge: 'ಮಾಲೀಕರಿಂದ ದೃಢೀಕರಿಸಿದ ಮೆನು',
      customize: 'ಆಯ್ಕೆಗಳು',
      aiSuggest: 'AI ಖಾದ್ಯ ಸಲಹೆ',
    },
    tableOrder: {
      lockedNotice: 'ದೃಢೀಕರಿಸಿದ QR ಸೆಷನ್ — ನಿಮ್ಮ ಆರ್ಡರ್ ನೇರವಾಗಿ ಅಡುಗೆಮನೆಗೆ ತಲುಪುತ್ತದೆ.',
      callWaiter: 'ವೇಟರ್ ಕರೆಯಿರಿ',
      water: 'ಕುಡಿಯುವ ನೀರು',
      extraPlates: 'ಹೆಚ್ಚುವರಿ ತಟ್ಟೆಗಳು',
      cutlery: 'ಚಮಚಗಳು',
      tissues: 'ಟಿಶ್ಯೂಗಳು',
      requestBill: 'ಬಿಲ್ ಕೇಳಿ',
      reportProblem: 'ಸಮಸ್ಯೆ ತಿಳಿಸಿ',
      yourCart: 'ನಿಮ್ಮ ಟೇಬಲ್ ಆರ್ಡರ್',
      placeOrder: 'ಆರ್ಡರ್ ದೃಢೀಕರಿಸಿ',
      liveTracking: 'ನೇರ ಅಡುಗೆ ಟ್ರ್ಯಾಕಿಂಗ್',
      couponPlaceholder: 'ಕೂಪನ್ ಕೋಡ್ (WELCOME10)',
      apply: 'ಅನ್ವಯಿಸಿ',
    },
    common: {
      pureVeg: 'ಶುದ್ಧ ಸಸ್ಯಾಹಾರಿ',
      mins: 'ನಿಮಿಷ',
      rupee: '₹',
    },
  },
  hi: {
    nav: {
      menu: 'मेनू',
      story: 'हमारी कहानी',
      gallery: 'गैलरी',
      reviews: 'समीक्षाएं',
      contact: 'संपर्क करें',
      tableOrder: 'टेबल ऑर्डर',
      reserve: 'टेबल बुक करें',
      staffPortal: 'संचालन पोर्टल',
    },
    hero: {
      headline: 'वेंकटगिरि में बेहतरीन स्वाद का अनुभव करें',
      subheadline:
        'गुलबर्गा (कलबुर्गी) में ताज़ा तैयार उत्तर भारतीय, दक्षिण भारतीय और चाइनीज़ शुद्ध शाकाहारी व्यंजनों का आनंद लें।',
      exploreMenu: 'मेनू देखें',
      orderAtTable: 'टेबल से ऑर्डर करें',
      reserveTable: 'टेबल बुक करें',
      getDirections: 'दिशा-निर्देश',
      openNow: 'अभी खुला है',
      closedNow: 'अभी बंद है',
      costForTwo: 'दो लोगों के लिए लगभग ₹500',
    },
    menu: {
      title: 'हमारा मेनू',
      subtitle: 'ताज़ा तैयार उत्तर भारतीय, दक्षिण भारतीय, चाइनीज़ और बिरयानी व्यंजन।',
      searchPlaceholder: 'डोसा, पनीर, बिरयानी खोजें...',
      allCategories: 'सभी व्यंजन',
      bestsellers: 'बेस्ट सेलर',
      recommended: 'सुझाए गए',
      addToCart: 'जोड़ें',
      unavailable: 'उपलब्ध नहीं',
      draftPriceNotice: 'सार्वजनिक सूची से तैयार शुरुआती मेनू — कीमतें मालिक की पुष्टि के अधीन हैं।',
      verifiedMenuBadge: 'मालिक द्वारा सत्यापित मेनू',
      customize: 'कस्टमाइज़ करें',
      aiSuggest: 'AI व्यंजन सुझाव',
    },
    tableOrder: {
      lockedNotice: 'सत्यापित QR सत्र — आपके ऑर्डर सीधे इस टेबल के लिए रसोई में भेजे जाते हैं।',
      callWaiter: 'वेटर बुलाएं',
      water: 'पीने का पानी',
      extraPlates: 'अतिरिक्त प्लेट',
      cutlery: 'कटलरी',
      tissues: 'टिश्यू',
      requestBill: 'बिल मंगवाएं',
      reportProblem: 'समस्या बताएं',
      yourCart: 'आपका टेबल ऑर्डर',
      placeOrder: 'ऑर्डर कन्फर्म करें',
      liveTracking: 'लाइव किचन ट्रैकिंग',
      couponPlaceholder: 'कूपन कोड (WELCOME10)',
      apply: 'लागू करें',
    },
    common: {
      pureVeg: 'शुद्ध शाकाहारी',
      mins: 'मिनट',
      rupee: '₹',
    },
  },
};
