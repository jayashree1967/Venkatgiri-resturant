import crypto from 'crypto';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  coupons,
  diningTables,
  ingredients,
  menuCategories,
  menuItems,
  qrCodes,
  recipes,
  restaurants,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;
let seeded = false;

export function ensureSeeded(): Promise<void> {
  if (seeded) return Promise.resolve();
  if (!seedPromise) {
    seedPromise = runSeed()
      .then(() => {
        seeded = true;
      })
      .catch((err) => {
        seedPromise = null;
        throw err;
      });
  }
  return seedPromise;
}

interface SeedMenuItem {
  categorySlug: string;
  name: string;
  nameKn: string;
  nameHi: string;
  description: string;
  price: string;
  spiceLevel: 'NONE' | 'MILD' | 'MEDIUM' | 'SPICY';
  prepTimeMins: number;
  isRecommended?: boolean;
  isBestseller?: boolean;
  allergens?: string;
  portionSize?: string;
  imageUrl?: string;
  variants?: Array<{ name: string; priceDelta: number }>;
  addons?: Array<{ name: string; price: number }>;
}

const IMG_DOSA = '/src/assets/images/dish_south_indian_dosa_1795957262150.jpg';
const IMG_NORTH = '/src/assets/images/dish_north_indian_thali_1795957264067.jpg';
const IMG_BIRYANI = '/src/assets/images/dish_veg_hyderabadi_biryani_1795957265205.jpg';
const IMG_CHINESE = '/src/assets/images/dish_indo_chinese_starters_1795957266947.jpg';

const CATEGORIES = [
  {
    name: 'Breakfast',
    nameKn: 'ಬೆಳಗಿನ ತಿಂಡಿ',
    nameHi: 'नाश्ता',
    slug: 'breakfast',
    sortOrder: 1,
    kitchenStation: 'SOUTH_INDIAN',
  },
  {
    name: 'Soups & Salads',
    nameKn: 'ಸೂಪ್ ಮತ್ತು ಸಲಾಡ್',
    nameHi: 'सूप और सलाद',
    slug: 'soups-salads',
    sortOrder: 2,
    kitchenStation: 'CHINESE_WOK',
  },
  {
    name: 'Starters',
    nameKn: 'ಸ್ಟಾರ್ಟರ್ಸ್',
    nameHi: 'स्टार्टर्स',
    slug: 'starters',
    sortOrder: 3,
    kitchenStation: 'CHINESE_WOK',
  },
  {
    name: 'Main Course',
    nameKn: 'ಮುಖ್ಯ ಭೋಜನ',
    nameHi: 'मेन कोर्स',
    slug: 'main-course',
    sortOrder: 4,
    kitchenStation: 'TANDOOR_NORTH',
  },
  {
    name: 'Rice & Biryani',
    nameKn: 'ಅನ್ನ ಮತ್ತು ಬಿರಿಯಾನಿ',
    nameHi: 'चावल और बिरयानी',
    slug: 'rice-biryani',
    sortOrder: 5,
    kitchenStation: 'TANDOOR_NORTH',
  },
  {
    name: 'Breads',
    nameKn: 'ರೊಟ್ಟಿ ಮತ್ತು ನಾನ್',
    nameHi: 'रोटी और नान',
    slug: 'breads',
    sortOrder: 6,
    kitchenStation: 'TANDOOR_NORTH',
  },
  {
    name: 'Chinese',
    nameKn: 'ಚೈನೀಸ್',
    nameHi: 'चाइनीज',
    slug: 'chinese',
    sortOrder: 7,
    kitchenStation: 'CHINESE_WOK',
  },
  {
    name: 'Combos',
    nameKn: 'ಕಾಂಬೋ ಊಟ',
    nameHi: 'कॉम्बो मील',
    slug: 'combos',
    sortOrder: 8,
    kitchenStation: 'TANDOOR_NORTH',
  },
  {
    name: 'Beverages',
    nameKn: 'ಪಾನೀಯಗಳು',
    nameHi: 'पेय पदार्थ',
    slug: 'beverages',
    sortOrder: 9,
    kitchenStation: 'BEVERAGES',
  },
];

const MENU_ITEMS: SeedMenuItem[] = [
  // BREAKFAST (15)
  { categorySlug: 'breakfast', name: 'Idli', nameKn: 'ಇಡ್ಲಿ', nameHi: 'इडली', description: 'Steamed rice and lentil cakes served with fresh coconut chutney and sambar.', price: '50.00', spiceLevel: 'MILD', prepTimeMins: 8, portionSize: '2 pcs', isBestseller: true, addons: [{ name: 'Extra Sambar', price: 15 }, { name: 'Ghee Topping', price: 20 }] },
  { categorySlug: 'breakfast', name: 'Vada', nameKn: 'ವಡಾ', nameHi: 'वड़ा', description: 'Crispy golden urad dal fritters tempered with curry leaves and peppercorns.', price: '55.00', spiceLevel: 'MILD', prepTimeMins: 10, portionSize: '2 pcs', addons: [{ name: 'Extra Chutney', price: 10 }] },
  { categorySlug: 'breakfast', name: 'Upma', nameKn: 'ಉಪ್ಪಿಟ್ಟು', nameHi: 'उपमा', description: 'Warm roasted semolina cooked with mustard seeds, green chillies, and fresh herbs.', price: '55.00', spiceLevel: 'MILD', prepTimeMins: 10, allergens: 'Gluten' },
  { categorySlug: 'breakfast', name: 'Poori Bhaji', nameKn: 'ಪೂರಿ ಭಾಜಿ', nameHi: 'पूरी भाजी', description: 'Puffed whole-wheat pooris paired with lightly spiced potato bhaji.', price: '75.00', spiceLevel: 'MILD', prepTimeMins: 12, portionSize: '3 pcs', allergens: 'Gluten', isRecommended: true },
  { categorySlug: 'breakfast', name: 'Sheera', nameKn: 'ಶೀರಾ', nameHi: 'शीरा', description: 'Traditional warm semolina sweet finished with cardamom and roasted cashews.', price: '55.00', spiceLevel: 'NONE', prepTimeMins: 8, allergens: 'Gluten, Dairy, Nuts' },
  { categorySlug: 'breakfast', name: 'Plain Dosa', nameKn: 'ಸಾದಾ ದೋಸೆ', nameHi: 'प्लेन डोसा', description: 'Crisp fermented rice and lentil crepe served with chutneys and sambar.', price: '65.00', spiceLevel: 'MILD', prepTimeMins: 10, imageUrl: IMG_DOSA },
  { categorySlug: 'breakfast', name: 'Masala Dosa', nameKn: 'ಮಸಾಲ ದೋಸೆ', nameHi: 'मसाला डोसा', description: 'Golden crisp dosa filled with classic spiced potato-onion masala, served with sambar and coconut chutney.', price: '85.00', spiceLevel: 'MEDIUM', prepTimeMins: 12, isBestseller: true, isRecommended: true, imageUrl: IMG_DOSA, variants: [{ name: 'Regular', priceDelta: 0 }, { name: 'Ghee Roast', priceDelta: 25 }], addons: [{ name: 'Extra Butter', price: 20 }, { name: 'Cheese', price: 30 }] },
  { categorySlug: 'breakfast', name: 'Set Dosa', nameKn: 'ಸೆಟ್ ದೋಸೆ', nameHi: 'सेट डोसा', description: 'Soft, spongy trio of homestyle dosas served with sagu and coconut chutney.', price: '80.00', spiceLevel: 'MILD', prepTimeMins: 12, portionSize: '3 pcs' },
  { categorySlug: 'breakfast', name: 'Paper Dosa', nameKn: 'ಪೇಪರ್ ದೋಸೆ', nameHi: 'पेपर डोसा', description: 'Extra-thin, crackling golden crepe crafted for crisp texture.', price: '95.00', spiceLevel: 'MILD', prepTimeMins: 14, imageUrl: IMG_DOSA },
  { categorySlug: 'breakfast', name: 'Rava Dosa', nameKn: 'ರವಾ ದೋಸೆ', nameHi: 'रवा डोसा', description: 'Lacy semolina and rice batter dosa seasoned with cumin, ginger, and coriander.', price: '90.00', spiceLevel: 'MEDIUM', prepTimeMins: 14, allergens: 'Gluten' },
  { categorySlug: 'breakfast', name: 'Onion Dosa', nameKn: 'ಈರುಳ್ಳಿ ದೋಸೆ', nameHi: 'प्याज डोसा', description: 'Crisp dosa generously topped with finely chopped onions and green chillies.', price: '90.00', spiceLevel: 'MEDIUM', prepTimeMins: 12, isBestseller: true },
  { categorySlug: 'breakfast', name: 'Butter Dosa', nameKn: 'ಬೆಣ್ಣೆ ದೋಸೆ', nameHi: 'बटर डोसा', description: 'Rich golden dosa roasted with fresh white butter for indulgent flavour.', price: '100.00', spiceLevel: 'MILD', prepTimeMins: 12, allergens: 'Dairy', isRecommended: true },
  { categorySlug: 'breakfast', name: 'Veg Special Dosa', nameKn: 'ವೆಜ್ ಸ್ಪೆಷಲ್ ದೋಸೆ', nameHi: 'वेज स्पेशल डोसा', description: 'House-style crisp dosa layered with spiced mixed vegetables and chutney podi.', price: '115.00', spiceLevel: 'MEDIUM', prepTimeMins: 14 },
  { categorySlug: 'breakfast', name: 'Paneer Dosa', nameKn: 'ಪನೀರ್ ದೋಸೆ', nameHi: 'पनीर डोसा', description: 'Golden dosa stuffed with grated spiced cottage cheese and herbs.', price: '125.00', spiceLevel: 'MEDIUM', prepTimeMins: 14, allergens: 'Dairy' },
  { categorySlug: 'breakfast', name: 'Uttapam', nameKn: 'ಉತ್ತಪ್ಪಂ', nameHi: 'उत्तपम', description: 'Thick savoury South Indian pancake topped with onions, tomatoes, and coriander.', price: '85.00', spiceLevel: 'MILD', prepTimeMins: 12 },

  // SOUPS & SALADS (8)
  { categorySlug: 'soups-salads', name: 'Tomato Soup', nameKn: 'ಟೊಮೇಟೊ ಸೂಪ್', nameHi: 'टमाटर सूप', description: 'Velvety simmered vine-tomato soup finished with crushed pepper and croutons.', price: '95.00', spiceLevel: 'MILD', prepTimeMins: 10, allergens: 'Dairy, Gluten' },
  { categorySlug: 'soups-salads', name: 'Sweet Corn Soup', nameKn: 'ಸ್ವೀಟ್ ಕಾರ್ನ್ ಸೂಪ್', nameHi: 'स्वीट कॉर्न सूप', description: 'Comforting Indo-Chinese broth with tender sweet corn kernels and diced vegetables.', price: '105.00', spiceLevel: 'MILD', prepTimeMins: 10 },
  { categorySlug: 'soups-salads', name: 'Veg Manchow Soup', nameKn: 'ವೆಜ್ ಮಂಚೌ ಸೂಪ್', nameHi: 'वेज मंचाउ सूप', description: 'Garlicky soy-spiced vegetable soup crowned with crisp fried noodles.', price: '115.00', spiceLevel: 'MEDIUM', prepTimeMins: 12, isBestseller: true, allergens: 'Soy, Gluten' },
  { categorySlug: 'soups-salads', name: 'Veg Soup', nameKn: 'ವೆಜ್ ಸೂಪ್', nameHi: 'वेज सूप', description: 'Light clear vegetable broth with seasonal garden vegetables.', price: '95.00', spiceLevel: 'MILD', prepTimeMins: 10 },
  { categorySlug: 'soups-salads', name: 'Veg Garlic Soup', nameKn: 'ವೆಜ್ ಬೆಳ್ಳುಳ್ಳಿ ಸೂಪ್', nameHi: 'वेज गार्लिक सूप', description: 'Aromatic roasted garlic and vegetable broth with gentle pepper heat.', price: '110.00', spiceLevel: 'MEDIUM', prepTimeMins: 10 },
  { categorySlug: 'soups-salads', name: 'Hot and Sour Soup', nameKn: 'ಹಾಟ್ ಅಂಡ್ ಸೌರ್ ಸೂಪ್', nameHi: 'हॉट एंड सॉर सूप', description: 'Tangy, peppery dark broth with julienned cabbage, carrots, and bamboo shoots.', price: '115.00', spiceLevel: 'SPICY', prepTimeMins: 12, isRecommended: true, allergens: 'Soy' },
  { categorySlug: 'soups-salads', name: 'Mushroom Soup', nameKn: 'ಮಶ್ರೂಮ್ ಸೂಪ್', nameHi: 'मशरूम सूप', description: 'Creamy button mushroom soup delicately seasoned with herbs and black pepper.', price: '120.00', spiceLevel: 'MILD', prepTimeMins: 12, allergens: 'Dairy' },
  { categorySlug: 'soups-salads', name: 'Green Salad', nameKn: 'ಗ್ರೀನ್ ಸಲಾಡ್', nameHi: 'ग्रीन सलाद', description: 'Freshly sliced cucumber, tomato, onion, carrot, and lemon wedges.', price: '75.00', spiceLevel: 'NONE', prepTimeMins: 6 },

  // STARTERS (14)
  { categorySlug: 'starters', name: 'Gobi 65', nameKn: 'ಗೋಬಿ 65', nameHi: 'गोबी 65', description: 'Crisp spiced cauliflower florets tossed with curry leaves and green chillies.', price: '145.00', spiceLevel: 'SPICY', prepTimeMins: 15, isBestseller: true, imageUrl: IMG_CHINESE },
  { categorySlug: 'starters', name: 'Paneer 65', nameKn: 'ಪನೀರ್ 65', nameHi: 'पनीर 65', description: 'Golden fried cottage cheese cubes tempered in bold South Indian 65 spices.', price: '185.00', spiceLevel: 'SPICY', prepTimeMins: 15, allergens: 'Dairy', isRecommended: true },
  { categorySlug: 'starters', name: 'Aloo 65', nameKn: 'ಆಲೂ 65', nameHi: 'आलू 65', description: 'Crisp diced potatoes tossed in aromatic red chilli and curry leaf seasoning.', price: '135.00', spiceLevel: 'SPICY', prepTimeMins: 14 },
  { categorySlug: 'starters', name: 'Mushroom 65', nameKn: 'ಮಶ್ರೂಮ್ 65', nameHi: 'मशरूम 65', description: 'Crisp button mushrooms glazed in spicy 65 masala with garlic and curry leaves.', price: '175.00', spiceLevel: 'SPICY', prepTimeMins: 15 },
  { categorySlug: 'starters', name: 'Baby Corn 65', nameKn: 'ಬೇಬಿ ಕಾರ್ನ್ 65', nameHi: 'बेबी कॉर्न 65', description: 'Crunchy golden baby corn tossed with fiery spices and tempered herbs.', price: '165.00', spiceLevel: 'SPICY', prepTimeMins: 15 },
  { categorySlug: 'starters', name: 'Gobi Manchurian', nameKn: 'ಗೋಬಿ ಮಂಚೂರಿಯನ್', nameHi: 'गोबी मंचूरियन', description: 'Crispy cauliflower florets tossed in savoury ginger-garlic soy Manchurian glaze.', price: '145.00', spiceLevel: 'MEDIUM', prepTimeMins: 15, isBestseller: true, isRecommended: true, imageUrl: IMG_CHINESE, variants: [{ name: 'Dry', priceDelta: 0 }, { name: 'Gravy', priceDelta: 15 }], allergens: 'Soy, Gluten' },
  { categorySlug: 'starters', name: 'Paneer Manchurian', nameKn: 'ಪನೀರ್ ಮಂಚೂರಿಯನ್', nameHi: 'पनीर मंचूरियन', description: 'Soft fried paneer cubes glazed in aromatic Indo-Chinese Manchurian sauce.', price: '185.00', spiceLevel: 'MEDIUM', prepTimeMins: 16, allergens: 'Dairy, Soy, Gluten' },
  { categorySlug: 'starters', name: 'Mushroom Manchurian', nameKn: 'ಮಶ್ರೂಮ್ ಮಂಚೂರಿಯನ್', nameHi: 'मशरूम मंचूरियन', description: 'Crisp mushrooms tossed with scallions, garlic, and tangy Manchurian sauce.', price: '175.00', spiceLevel: 'MEDIUM', prepTimeMins: 15, allergens: 'Soy, Gluten' },
  { categorySlug: 'starters', name: 'Veg Manchurian', nameKn: 'ವೆಜ್ ಮಂಚೂರಿಯನ್', nameHi: 'वेज मंचूरियन', description: 'Hand-rolled minced vegetable dumplings simmered in savoury Manchurian sauce.', price: '150.00', spiceLevel: 'MEDIUM', prepTimeMins: 16, allergens: 'Soy, Gluten' },
  { categorySlug: 'starters', name: 'Paneer Tikka', nameKn: 'ಪನೀರ್ ಟಿಕ್ಕಾ', nameHi: 'पनीर टिक्का', description: 'Tandoor-charred cottage cheese and bell peppers marinated in spiced hung curd.', price: '215.00', spiceLevel: 'MEDIUM', prepTimeMins: 20, isRecommended: true, allergens: 'Dairy', imageUrl: IMG_NORTH },
  { categorySlug: 'starters', name: 'Chilli Paneer Dry', nameKn: 'ಚಿಲ್ಲಿ ಪನೀರ್ ಡ್ರೈ', nameHi: 'चिली पनीर ड्राई', description: 'Wok-tossed cottage cheese with green chillies, capsicum, onions, and dark soy.', price: '195.00', spiceLevel: 'SPICY', prepTimeMins: 16, isBestseller: true, imageUrl: IMG_CHINESE, allergens: 'Dairy, Soy' },
  { categorySlug: 'starters', name: 'Veg Crispy', nameKn: 'ವೆಜ್ ಕ್ರಿಸ್ಪಿ', nameHi: 'वेज क्रिस्पी', description: 'Crisp fried assorted vegetables tossed in a sweet-spicy garlic chilli glaze.', price: '165.00', spiceLevel: 'MEDIUM', prepTimeMins: 15, allergens: 'Soy, Gluten' },
  { categorySlug: 'starters', name: 'Hara Bhara Kabab', nameKn: 'ಹರಾ ಭರಾ ಕಬಾಬ್', nameHi: 'हरा भरा कबाब', description: 'Pan-seared spinach, green pea, and potato patties crowned with roasted cashew.', price: '165.00', spiceLevel: 'MILD', prepTimeMins: 16, allergens: 'Nuts' },
  { categorySlug: 'starters', name: 'Soya Bean Manchurian', nameKn: 'ಸೋಯಾ ಬೀನ್ ಮಂಚೂರಿಯನ್', nameHi: 'सोया बीन मंचूरियन', description: 'Protein-rich soya nuggets tossed in zesty ginger-garlic Manchurian glaze.', price: '150.00', spiceLevel: 'MEDIUM', prepTimeMins: 15, allergens: 'Soy' },

  // MAIN COURSE (17)
  { categorySlug: 'main-course', name: 'Kaju Kurma', nameKn: 'ಕಾಜು ಕುರ್ಮಾ', nameHi: 'काजू कोरमा', description: 'Whole roasted cashews simmered in a velvety, delicately spiced cream-cashew gravy.', price: '225.00', spiceLevel: 'MILD', prepTimeMins: 18, isBestseller: true, isRecommended: true, imageUrl: IMG_NORTH, allergens: 'Nuts, Dairy' },
  { categorySlug: 'main-course', name: 'Paneer Kurma', nameKn: 'ಪನೀರ್ ಕುರ್ಮಾ', nameHi: 'पनीर कोरमा', description: 'Tender paneer cubes cooked in aromatic almond-cashew royal gravy.', price: '210.00', spiceLevel: 'MILD', prepTimeMins: 18, allergens: 'Dairy, Nuts' },
  { categorySlug: 'main-course', name: 'Paneer Kheema', nameKn: 'ಪನೀರ್ ಕೀಮಾ', nameHi: 'पनीर कीमा', description: 'Crumbled fresh cottage cheese sautéed with onion-tomato masala and green peas.', price: '205.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Paneer Chettinad', nameKn: 'ಪನೀರ್ ಚೆಟ್ಟಿನಾಡ್', nameHi: 'पनीर चेट्टीनाड', description: 'Paneer simmered in roasted peppercorn, fennel, and South Indian Chettinad spices.', price: '215.00', spiceLevel: 'SPICY', prepTimeMins: 18, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Paneer Mughlai', nameKn: 'ಪನೀರ್ ಮೊಘಲೈ', nameHi: 'पनीर मुगलई', description: 'Rich Mughlai-style cottage cheese curry enriched with saffron, cream, and warm spices.', price: '220.00', spiceLevel: 'MILD', prepTimeMins: 18, allergens: 'Dairy, Nuts' },
  { categorySlug: 'main-course', name: 'Paneer Pasanda', nameKn: 'ಪನೀರ್ ಪಸಂದ', nameHi: 'पनीर पसंदा', description: 'Stuffed paneer triangles bathed in a silky, spiced onion-tomato-cashew gravy.', price: '230.00', spiceLevel: 'MILD', prepTimeMins: 20, allergens: 'Dairy, Nuts', isRecommended: true },
  { categorySlug: 'main-course', name: 'Mushroom Curry', nameKn: 'ಮಶ್ರೂಮ್ ಕರಿ', nameHi: 'मशरूम करी', description: 'Fresh button mushrooms cooked in a hearty homestyle onion-tomato masala.', price: '185.00', spiceLevel: 'MEDIUM', prepTimeMins: 16 },
  { categorySlug: 'main-course', name: 'Kaju Mushroom Masala', nameKn: 'ಕಾಜು ಮಶ್ರೂಮ್ ಮಸಾಲ', nameHi: 'काजू मशरूम मसाला', description: 'Golden cashews and tender mushrooms simmered in rich spiced gravy.', price: '225.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Nuts, Dairy' },
  { categorySlug: 'main-course', name: 'Veg Kofta', nameKn: 'ವೆಜ್ ಕೋಫ್ತಾ', nameHi: 'वेज कोफ्ता', description: 'Crisp vegetable dumplings served in a smooth, aromatic tomato-onion curry.', price: '190.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Navratan Kofta', nameKn: 'ನವರತ್ನ ಕೋಫ್ತಾ', nameHi: 'नवरत्न कोफ्ता', description: 'Nine-jewel stuffed dumplings in a mildly sweet, creamy royal korma sauce.', price: '215.00', spiceLevel: 'MILD', prepTimeMins: 20, allergens: 'Dairy, Nuts' },
  { categorySlug: 'main-course', name: 'Veg Kolhapuri', nameKn: 'ವೆಜ್ ಕೊಲ್ಹಾಪುರಿ', nameHi: 'वेज कोल्हापुरी', description: 'Seasonal vegetables slow-cooked in fiery roasted Kolhapuri red-chilli masala.', price: '185.00', spiceLevel: 'SPICY', prepTimeMins: 18, isBestseller: true },
  { categorySlug: 'main-course', name: 'Veg Shahi Kurma', nameKn: 'ವೆಜ್ ಶಾಹಿ ಕುರ್ಮಾ', nameHi: 'वेज शाही कोरमा', description: 'Mixed vegetables poached in delicate cashew, coconut, and cardamom cream gravy.', price: '195.00', spiceLevel: 'MILD', prepTimeMins: 18, allergens: 'Dairy, Nuts' },
  { categorySlug: 'main-course', name: 'Dal Makhani', nameKn: 'ದಾಲ್ ಮಖನಿ', nameHi: 'दाल मखनी', description: 'Slow-simmered whole black lentils finished with butter, tomatoes, and fresh cream.', price: '175.00', spiceLevel: 'MILD', prepTimeMins: 16, isBestseller: true, imageUrl: IMG_NORTH, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Dal Fry', nameKn: 'ದಾಲ್ ಫ್ರೈ', nameHi: 'दाल फ्राई', description: 'Yellow lentils tempered with cumin, garlic, ghee, and dried red chillies.', price: '145.00', spiceLevel: 'MEDIUM', prepTimeMins: 14, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Channa Masala', nameKn: 'ಚನ್ನಾ ಮಸಾಲ', nameHi: 'चना मसाला', description: 'Hearty Punjabi chickpeas braised in tangy amchur and roasted coriander masala.', price: '165.00', spiceLevel: 'MEDIUM', prepTimeMins: 16 },
  { categorySlug: 'main-course', name: 'Dum Aloo', nameKn: 'ದಮ್ ಆಲೂ', nameHi: 'दम आलू', description: 'Baby potatoes slow-cooked in a fragrant, spiced tomato-yoghurt gravy.', price: '170.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Dairy' },
  { categorySlug: 'main-course', name: 'Veg Chettinad', nameKn: 'ವೆಜ್ ಚೆಟ್ಟಿನಾಡ್', nameHi: 'वेज चेट्टीनाड', description: 'Garden vegetables cooked in aromatic peppery South Indian Chettinad gravy.', price: '185.00', spiceLevel: 'SPICY', prepTimeMins: 18 },

  // RICE & BIRYANI (7)
  { categorySlug: 'rice-biryani', name: 'Jeera Rice', nameKn: 'ಜೀರಾ ರೈಸ್', nameHi: 'जीरा राइस', description: 'Fluffy steamed basmati rice tempered with aromatic cumin seeds and ghee.', price: '130.00', spiceLevel: 'NONE', prepTimeMins: 12, allergens: 'Dairy' },
  { categorySlug: 'rice-biryani', name: 'Basmati Masala Rice', nameKn: 'ಬಾಸ್ಮತಿ ಮಸಾಲ ರೈಸ್', nameHi: 'बासमती मसाला राइस', description: 'Long-grain basmati tossed with house spices, onions, and coriander.', price: '150.00', spiceLevel: 'MEDIUM', prepTimeMins: 14 },
  { categorySlug: 'rice-biryani', name: 'Plain Pulao', nameKn: 'ಪ್ಲೇನ್ ಪುಲಾವ್', nameHi: 'प्लेन पुलाव', description: 'Fragrant whole-spice infused basmati pulao garnished with fried onions.', price: '155.00', spiceLevel: 'MILD', prepTimeMins: 15 },
  { categorySlug: 'rice-biryani', name: 'Soya Bean Pulao', nameKn: 'ಸೋಯಾ ಬೀನ್ ಪುಲಾವ್', nameHi: 'सोया बीन पुलाव', description: 'Aromatic basmati pulao studded with spiced soya chunks and peas.', price: '170.00', spiceLevel: 'MEDIUM', prepTimeMins: 16, allergens: 'Soy' },
  { categorySlug: 'rice-biryani', name: 'Soya Bean Biryani', nameKn: 'ಸೋಯಾ ಬೀನ್ ಬಿರಿಯಾನಿ', nameHi: 'सोया बीन बिरयानी', description: 'Layered saffron basmati biryani with marinated soya nuggets, served with raita.', price: '185.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Soy, Dairy' },
  { categorySlug: 'rice-biryani', name: 'Veg Hyderabadi Biryani', nameKn: 'ವೆಜ್ ಹೈದರಾಬಾದಿ ಬಿರಿಯಾನಿ', nameHi: 'वेज हैदराबादी बिरयानी', description: 'Slow-cooked dum biryani layered with spiced vegetables, mint, caramelized onions, and saffron, served with raita.', price: '195.00', spiceLevel: 'MEDIUM', prepTimeMins: 20, isBestseller: true, isRecommended: true, imageUrl: IMG_BIRYANI, allergens: 'Dairy, Nuts', addons: [{ name: 'Extra Raita', price: 25 }, { name: 'Mirchi Ka Salan', price: 35 }] },
  { categorySlug: 'rice-biryani', name: 'Dal Khichdi', nameKn: 'ದಾಲ್ ಖಿಚಡಿ', nameHi: 'दाल खिचड़ी', description: 'Comforting slow-cooked lentil and rice bowl finished with desi ghee tadka.', price: '155.00', spiceLevel: 'MILD', prepTimeMins: 15, allergens: 'Dairy' },

  // BREADS (7)
  { categorySlug: 'breads', name: 'Kulcha', nameKn: 'ಕುಲ್ಚಾ', nameHi: 'कुलचा', description: 'Soft leavened tandoor-baked flatbread.', price: '45.00', spiceLevel: 'NONE', prepTimeMins: 10, allergens: 'Gluten' },
  { categorySlug: 'breads', name: 'Butter Kulcha', nameKn: 'ಬಟರ್ ಕುಲ್ಚಾ', nameHi: 'बटर कुलचा', description: 'Fluffy tandoor kulcha brushed generously with melted butter.', price: '55.00', spiceLevel: 'NONE', prepTimeMins: 10, allergens: 'Gluten, Dairy' },
  { categorySlug: 'breads', name: 'Naan', nameKn: 'ನಾನ್', nameHi: 'नान', description: 'Classic clay-oven flatbread blistered golden.', price: '45.00', spiceLevel: 'NONE', prepTimeMins: 10, allergens: 'Gluten' },
  { categorySlug: 'breads', name: 'Butter Naan', nameKn: 'ಬಟರ್ ನಾನ್', nameHi: 'बटर नान', description: 'Charred tandoori naan finished with warm brushed butter.', price: '55.00', spiceLevel: 'NONE', prepTimeMins: 10, isBestseller: true, allergens: 'Gluten, Dairy' },
  { categorySlug: 'breads', name: 'Tandoori Roti', nameKn: 'ತಂದೂರಿ ರೊಟ್ಟಿ', nameHi: 'तंदूरी रोटी', description: 'Crisp whole-wheat roti baked on the walls of our clay tandoor.', price: '30.00', spiceLevel: 'NONE', prepTimeMins: 8, allergens: 'Gluten', variants: [{ name: 'Plain', priceDelta: 0 }, { name: 'Butter', priceDelta: 10 }] },
  { categorySlug: 'breads', name: 'Paratha', nameKn: 'ಪರೋಟಾ', nameHi: 'पराठा', description: 'Flaky multi-layered whole-wheat flatbread griddled golden.', price: '55.00', spiceLevel: 'NONE', prepTimeMins: 12, allergens: 'Gluten, Dairy' },
  { categorySlug: 'breads', name: 'Masala Kulcha', nameKn: 'ಮಸಾಲ ಕುಲ್ಚಾ', nameHi: 'मसाला कुलचा', description: 'Tandoor-baked kulcha stuffed with seasoned potatoes, coriander, and spices.', price: '75.00', spiceLevel: 'MILD', prepTimeMins: 12, isRecommended: true, allergens: 'Gluten, Dairy' },

  // CHINESE (8)
  { categorySlug: 'chinese', name: 'Veg Fried Rice', nameKn: 'ವೆಜ್ ಫ್ರೈಡ್ ರೈಸ್', nameHi: 'वेज फ्राइड राइस', description: 'Wok-tossed rice with crunchy cabbage, carrots, capsicum, and spring onions.', price: '145.00', spiceLevel: 'MILD', prepTimeMins: 14, isBestseller: true, allergens: 'Soy' },
  { categorySlug: 'chinese', name: 'Basmati Veg Fried Rice', nameKn: 'ಬಾಸ್ಮತಿ ವೆಜ್ ಫ್ರೈಡ್ ರೈಸ್', nameHi: 'बासमती वेज फ्राइड राइस', description: 'Long-grain basmati stir-fried over high flame with crisp vegetables and soy.', price: '165.00', spiceLevel: 'MILD', prepTimeMins: 14, allergens: 'Soy' },
  { categorySlug: 'chinese', name: 'Veg Schezwan Noodles', nameKn: 'ವೆಜ್ ಶೆಜ್ವಾನ್ ನೂಡಲ್ಸ್', nameHi: 'वेज शेजवान नूडल्स', description: 'Fiery wok-tossed hakka noodles coated in house-made red chilli Schezwan sauce.', price: '160.00', spiceLevel: 'SPICY', prepTimeMins: 14, isBestseller: true, allergens: 'Gluten, Soy' },
  { categorySlug: 'chinese', name: 'Veg Soft Noodles', nameKn: 'ವೆಜ್ ಸಾಫ್ಟ್ ನೂಡಲ್ಸ್', nameHi: 'वेज सॉफ्ट नूडल्स', description: 'Classic stir-fried noodles with crunchy vegetables and subtle soy seasoning.', price: '145.00', spiceLevel: 'MILD', prepTimeMins: 14, allergens: 'Gluten, Soy' },
  { categorySlug: 'chinese', name: 'Veg American Noodles', nameKn: 'ವೆಜ್ ಅಮೇರಿಕನ್ ನೂಡಲ್ಸ್', nameHi: 'वेज अमेरिकन नूडल्स', description: 'Crisp golden noodles topped with sweet-and-tangy vegetable chopsuey sauce.', price: '175.00', spiceLevel: 'MILD', prepTimeMins: 16, allergens: 'Gluten, Soy' },
  { categorySlug: 'chinese', name: 'Sizzler Soft Noodles', nameKn: 'ಸಿಜ್ಲರ್ ಸಾಫ್ಟ್ ನೂಡಲ್ಸ್', nameHi: 'सिजलर सॉफ्ट नूडल्स', description: 'Steaming hot platter of soft wok noodles with sizzling vegetable garlic gravy.', price: '215.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, isRecommended: true, allergens: 'Gluten, Soy' },
  { categorySlug: 'chinese', name: 'Chilli Gobi', nameKn: 'ಚಿಲ್ಲಿ ಗೋಬಿ', nameHi: 'चिली गोबी', description: 'Crisp cauliflower tossed in green chilli, capsicum, onion, and tangy soy sauce.', price: '155.00', spiceLevel: 'SPICY', prepTimeMins: 15, imageUrl: IMG_CHINESE, allergens: 'Soy, Gluten' },
  { categorySlug: 'chinese', name: 'Gobi Manchurian (Chinese Style)', nameKn: 'ಗೋಬಿ ಮಂಚೂರಿಯನ್ (ಚೈನೀಸ್)', nameHi: 'गोबी मंचूरियन (चाइनीज)', description: 'Wok-finished cauliflower florets in rich garlicky soy Manchurian glaze.', price: '155.00', spiceLevel: 'MEDIUM', prepTimeMins: 15, allergens: 'Soy, Gluten' },

  // COMBOS (5)
  { categorySlug: 'combos', name: 'Palak Paneer + 4 Tandoor Roti + Jeera Rice', nameKn: 'ಪಾಲಕ್ ಪನೀರ್ + 4 ತಂದೂರ್ ರೊಟ್ಟಿ + ಜೀರಾ ರೈಸ್', nameHi: 'पालक पनीर + 4 तंदूरी रोटी + जीरा राइस', description: 'Complete North Indian meal pairing creamy Palak Paneer with 4 crisp Tandoori Rotis and Jeera Rice.', price: '285.00', spiceLevel: 'MILD', prepTimeMins: 20, isRecommended: true, imageUrl: IMG_NORTH, allergens: 'Dairy, Gluten' },
  { categorySlug: 'combos', name: 'Gobi 65 + Kaju Kurma + 4 Tandoor Roti', nameKn: 'ಗೋಬಿ 65 + ಕಾಜು ಕುರ್ಮಾ + 4 ತಂದೂರ್ ರೊಟ್ಟಿ', nameHi: 'गोबी 65 + काजू कोरमा + 4 तंदूरी रोटी', description: 'Signature festive combo pairing crispy Gobi 65, rich Kaju Kurma, and 4 Tandoori Rotis.', price: '345.00', spiceLevel: 'MEDIUM', prepTimeMins: 22, isBestseller: true, allergens: 'Dairy, Nuts, Gluten' },
  { categorySlug: 'combos', name: 'Butter Naan + Dal Fry + Masala Rice', nameKn: 'ಬಟರ್ ನಾನ್ + ದಾಲ್ ಫ್ರೈ + ಮಸಾಲ ರೈಸ್', nameHi: 'बटर नान + दाल फ्राई + मसाला राइस', description: 'Wholesome comfort meal with 2 Butter Naans, hot Dal Fry, and aromatic Masala Rice.', price: '255.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Dairy, Gluten' },
  { categorySlug: 'combos', name: 'Gobi Manchurian + Paneer Butter Masala + Tandoor Roti', nameKn: 'ಗೋಬಿ ಮಂಚೂರಿಯನ್ + ಪನೀರ್ ಬಟರ್ ಮಸಾಲ + ತಂದೂರ್ ರೊಟ್ಟಿ', nameHi: 'गोबी मंचूरियन + पनीर बटर मसाला + तंदूरी रोटी', description: 'Family favourite pairing Gobi Manchurian starter, Paneer Butter Masala, and 3 Tandoori Rotis.', price: '335.00', spiceLevel: 'MEDIUM', prepTimeMins: 22, isRecommended: true, allergens: 'Dairy, Gluten, Soy' },
  { categorySlug: 'combos', name: 'Veg Soft Noodles + Veg Schezwan Noodles', nameKn: 'ವೆಜ್ ಸಾಫ್ಟ್ ನೂಡಲ್ಸ್ + ವೆಜ್ ಶೆಜ್ವಾನ್ ನೂಡಲ್ಸ್', nameHi: 'वेज सॉफ्ट नूडल्स + वेज शेजवान नूडल्स', description: 'Indo-Chinese noodle duo ideal for sharing between mild and spicy palates.', price: '275.00', spiceLevel: 'MEDIUM', prepTimeMins: 18, allergens: 'Gluten, Soy' },

  // BEVERAGES (9)
  { categorySlug: 'beverages', name: 'Tea', nameKn: 'ಚಹಾ', nameHi: 'चाय', description: 'Freshly brewed Indian milk tea infused with cardamom.', price: '25.00', spiceLevel: 'NONE', prepTimeMins: 5, allergens: 'Dairy' },
  { categorySlug: 'beverages', name: 'Special Tea', nameKn: 'ಸ್ಪೆಷಲ್ ಚಹಾ', nameHi: 'स्पेशल चाय', description: 'Rich slow-simmered masala chai with ginger, crushed cardamom, and strong Assam leaf.', price: '35.00', spiceLevel: 'NONE', prepTimeMins: 6, isBestseller: true, allergens: 'Dairy' },
  { categorySlug: 'beverages', name: 'Coffee', nameKn: 'ಕಾಫಿ', nameHi: 'कॉफी', description: 'Aromatic South Indian filter-style hot milk coffee.', price: '35.00', spiceLevel: 'NONE', prepTimeMins: 5, isRecommended: true, allergens: 'Dairy' },
  { categorySlug: 'beverages', name: 'Milk', nameKn: 'ಹಾಲು', nameHi: 'दूध', description: 'Warm freshly boiled farm milk.', price: '30.00', spiceLevel: 'NONE', prepTimeMins: 4, allergens: 'Dairy' },
  { categorySlug: 'beverages', name: 'Boost', nameKn: 'ಬೂಸ್ಟ್', nameHi: 'बूस्ट', description: 'Hot malted chocolate energy drink blended with frothy milk.', price: '45.00', spiceLevel: 'NONE', prepTimeMins: 5, allergens: 'Dairy, Gluten' },
  { categorySlug: 'beverages', name: 'Sprite', nameKn: 'ಸ್ಪ್ರೈಟ್', nameHi: 'स्प्राइट', description: 'Chilled lemon-lime sparkling beverage (300 ml).', price: '40.00', spiceLevel: 'NONE', prepTimeMins: 2 },
  { categorySlug: 'beverages', name: 'Thums Up', nameKn: 'ಥಮ್ಸ್ ಅಪ್', nameHi: 'थम्स अप', description: 'Chilled strong fizzy cola beverage (300 ml).', price: '40.00', spiceLevel: 'NONE', prepTimeMins: 2 },
  { categorySlug: 'beverages', name: 'Maaza', nameKn: 'ಮಾಜಾ', nameHi: 'माज़ा', description: 'Chilled mango fruit beverage.', price: '40.00', spiceLevel: 'NONE', prepTimeMins: 2 },
  { categorySlug: 'beverages', name: 'Mineral Water', nameKn: 'ಮಿನರಲ್ ವಾಟರ್', nameHi: 'मिनरल वाटर', description: 'Sealed 1-litre packaged drinking water bottle.', price: '25.00', spiceLevel: 'NONE', prepTimeMins: 1 },
];

const INITIAL_INGREDIENTS = [
  { name: 'Fresh Paneer', category: 'Dairy', unit: 'kg', currentStock: '18.500', reorderLevel: '5.000', unitCost: '340.00', supplierName: 'Kalaburagi Dairy Co-op', supplierPhone: '+91 98450 11223', expiryDate: '2026-12-03' },
  { name: 'Dosa & Idli Batter', category: 'South Indian Prep', unit: 'kg', currentStock: '32.000', reorderLevel: '10.000', unitCost: '65.00', supplierName: 'In-House Mill', supplierPhone: '', expiryDate: '2026-12-01' },
  { name: 'Aged Basmati Rice', category: 'Grains', unit: 'kg', currentStock: '65.000', reorderLevel: '15.000', unitCost: '115.00', supplierName: 'Shree Veerabhadra Traders', supplierPhone: '+91 94480 22334', expiryDate: '2027-06-30' },
  { name: 'Whole Cashews (Kaju)', category: 'Dry Fruits', unit: 'kg', currentStock: '6.200', reorderLevel: '2.500', unitCost: '860.00', supplierName: 'Gulbarga Wholesale Mart', supplierPhone: '+91 94481 33445', expiryDate: '2027-03-15' },
  { name: 'Cauliflower (Gobi)', category: 'Produce', unit: 'kg', currentStock: '22.000', reorderLevel: '6.000', unitCost: '48.00', supplierName: 'APMC Kalaburagi Market', supplierPhone: '+91 99001 44556', expiryDate: '2026-12-02' },
  { name: 'Button Mushrooms', category: 'Produce', unit: 'kg', currentStock: '4.500', reorderLevel: '3.000', unitCost: '240.00', supplierName: 'APMC Kalaburagi Market', supplierPhone: '+91 99001 44556', expiryDate: '2026-12-01' },
  { name: 'Cooking Oil (Sunflower)', category: 'Pantry', unit: 'L', currentStock: '48.000', reorderLevel: '15.000', unitCost: '142.00', supplierName: 'Shree Veerabhadra Traders', supplierPhone: '+91 94480 22334', expiryDate: '2027-05-01' },
  { name: 'Salted Butter & Ghee', category: 'Dairy', unit: 'kg', currentStock: '11.000', reorderLevel: '4.000', unitCost: '560.00', supplierName: 'Kalaburagi Dairy Co-op', supplierPhone: '+91 98450 11223', expiryDate: '2026-12-20' },
  { name: 'Refined Wheat Flour (Maida)', category: 'Grains', unit: 'kg', currentStock: '40.000', reorderLevel: '10.000', unitCost: '42.00', supplierName: 'Shree Veerabhadra Traders', supplierPhone: '+91 94480 22334', expiryDate: '2027-02-28' },
  { name: 'Whole Wheat Atta', category: 'Grains', unit: 'kg', currentStock: '45.000', reorderLevel: '12.000', unitCost: '46.00', supplierName: 'Shree Veerabhadra Traders', supplierPhone: '+91 94480 22334', expiryDate: '2027-02-28' },
  { name: 'Fresh Tomatoes', category: 'Produce', unit: 'kg', currentStock: '26.000', reorderLevel: '8.000', unitCost: '38.00', supplierName: 'APMC Kalaburagi Market', supplierPhone: '+91 99001 44556', expiryDate: '2026-12-03' },
  { name: 'Red Onions', category: 'Produce', unit: 'kg', currentStock: '38.000', reorderLevel: '10.000', unitCost: '35.00', supplierName: 'APMC Kalaburagi Market', supplierPhone: '+91 99001 44556', expiryDate: '2026-12-12' },
  { name: 'Hakka Noodles Pack', category: 'Chinese Pantry', unit: 'kg', currentStock: '14.000', reorderLevel: '5.000', unitCost: '110.00', supplierName: 'Gulbarga Wholesale Mart', supplierPhone: '+91 94481 33445', expiryDate: '2027-04-30' },
  { name: 'Whole Black Lentils (Urad)', category: 'Pulses', unit: 'kg', currentStock: '19.000', reorderLevel: '6.000', unitCost: '135.00', supplierName: 'Kalaburagi Dal Mills', supplierPhone: '+91 94482 55667', expiryDate: '2027-08-01' },
  { name: 'Fresh Cooking Cream', category: 'Dairy', unit: 'L', currentStock: '3.200', reorderLevel: '3.500', unitCost: '220.00', supplierName: 'Kalaburagi Dairy Co-op', supplierPhone: '+91 98450 11223', expiryDate: '2026-12-05' },
  { name: 'Assam Tea & Filter Coffee', category: 'Beverages', unit: 'kg', currentStock: '7.500', reorderLevel: '2.000', unitCost: '420.00', supplierName: 'Karnataka Coffee House Wholesale', supplierPhone: '+91 98455 77889', expiryDate: '2027-07-01' },
];

export function generateSecureQrToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

async function runSeed(): Promise<void> {
  // 1. Seed Restaurant Profile (candidate data, flagged for owner verification)
  const [{ value: restCount }] = await db.select({ value: count() }).from(restaurants);
  if (Number(restCount) === 0) {
    await db.insert(restaurants).values({
      name: 'Venkatgiri Restaurant',
      tagline: 'Experience the Taste of Great Food at Venkatgiri',
      cuisineSummary: 'North Indian · South Indian · Chinese · Biryani',
      dietaryType: 'Vegetarian Multi-Cuisine (Pending Outlet Confirmation)',
      address: 'Jewargi Road, 1-1851/3/5, near Banjara Circle, Uday Nagar',
      city: 'Kalaburagi (Gulbarga)',
      state: 'Karnataka',
      postalCode: '585102',
      phone: '+91 99021 09444',
      alternatePhoneNote:
        'Alternate public directory listing shows +91 94499 60003 (Old Jewargi Road / NGO Colony). Owner must confirm exact operating outlet contact before going live.',
      whatsappNumber: '',
      whatsappEnabled: false,
      latitude: '17.316800',
      longitude: '76.824900',
      openingTime: '07:00',
      closingTime: '23:00',
      costForTwo: 500,
      gstNumber: '',
      gstRatePercent: '5.00',
      serviceChargePercent: '0.00',
      defaultPrepTimeMins: 18,
      logoUrl: '',
      storyContent:
        'Venkatgiri Restaurant serves guests in Kalaburagi with freshly prepared North Indian curries, crisp South Indian tiffins and dosas, flavourful Indo-Chinese favourites, and aromatic biryanis. Designed for welcoming family meals, casual gatherings, and everyday hospitality along Jewargi Road, our kitchen focuses on fresh preparation, generous portions, and attentive table service. Additional outlet heritage details can be added and verified by the restaurant owner from the dashboard.',
      verificationFlags: {
        businessName: false,
        address: false,
        phone: false,
        coordinates: false,
        openingHours: false,
        menuPrices: false,
        images: false,
        socialLinks: false,
      },
      publicListingSnapshot: {
        googleRating: 3.9,
        googleReviewCount: 3222,
        zomatoUrl: 'https://www.zomato.com/gulbarga/venkatgiri-restaurant-gulbarga-locality',
        magicpinUrl: 'https://magicpin.in/Gulbarga/Gulbarga/Restaurant/Venkatgiri-Restaurant/store/3447c7/delivery',
        districtUrl: 'https://www.district.in/dining/gulbarga/venkatgiri-restaurant-gulbarga-locality',
        tripadvisorUrl:
          'https://www.tripadvisor.in/Restaurant_Review-g1015902-d10700655-Reviews-Venkatgiri_Restaurant-Gulbarga_Kalaburagi_District_Karnataka.html',
        googleMapsUrl:
          'https://www.google.com/maps/search/?api=1&query=Venkatgiri+Restaurant+Jewargi+Road+Banjara+Circle+Kalaburagi',
        instagramUrl: '',
        facebookUrl: '',
      },
    });
  }

  // 2. Seed Menu Categories & Menu Items
  const [{ value: catCount }] = await db.select({ value: count() }).from(menuCategories);
  if (Number(catCount) === 0) {
    const insertedCats = await db.insert(menuCategories).values(CATEGORIES).returning();
    const catBySlug = new Map(insertedCats.map((c) => [c.slug, c]));

    const itemRows = MENU_ITEMS.map((item) => {
      const cat = catBySlug.get(item.categorySlug)!;
      return {
        categoryId: cat.id,
        name: item.name,
        nameKn: item.nameKn,
        nameHi: item.nameHi,
        description: item.description,
        price: item.price,
        isVeg: true,
        spiceLevel: item.spiceLevel,
        allergens: item.allergens || '',
        portionSize: item.portionSize || 'Regular',
        prepTimeMins: item.prepTimeMins,
        kitchenStation: cat.kitchenStation,
        isAvailable: true,
        isRecommended: Boolean(item.isRecommended),
        isBestseller: Boolean(item.isBestseller),
        isOwnerApproved: false,
        imageUrl: item.imageUrl || '',
        variantsJson: item.variants || [],
        addonsJson: item.addons || [],
      };
    });
    await db.insert(menuItems).values(itemRows);
  }

  // 3. Seed 12 Dining Tables & Cryptographically Random QR Codes
  const [{ value: tableCount }] = await db.select({ value: count() }).from(diningTables);
  if (Number(tableCount) === 0) {
    const tableDefs = [
      { tableNumber: 'T01', label: 'Table 01', section: 'Main Dining', capacity: 4, posX: 0, posY: 0 },
      { tableNumber: 'T02', label: 'Table 02', section: 'Main Dining', capacity: 4, posX: 1, posY: 0 },
      { tableNumber: 'T03', label: 'Table 03', section: 'Main Dining', capacity: 2, posX: 2, posY: 0 },
      { tableNumber: 'T04', label: 'Table 04', section: 'Main Dining', capacity: 6, posX: 3, posY: 0 },
      { tableNumber: 'T05', label: 'Table 05', section: 'Family AC', capacity: 6, posX: 0, posY: 1 },
      { tableNumber: 'T06', label: 'Table 06', section: 'Family AC', capacity: 4, posX: 1, posY: 1 },
      { tableNumber: 'T07', label: 'Table 07', section: 'Family AC', capacity: 4, posX: 2, posY: 1 },
      { tableNumber: 'T08', label: 'Table 08', section: 'Family AC', capacity: 8, posX: 3, posY: 1 },
      { tableNumber: 'T09', label: 'Table 09', section: 'Garden Courtyard', capacity: 4, posX: 0, posY: 2 },
      { tableNumber: 'T10', label: 'Table 10', section: 'Garden Courtyard', capacity: 4, posX: 1, posY: 2 },
      { tableNumber: 'T11', label: 'Table 11', section: 'Garden Courtyard', capacity: 6, posX: 2, posY: 2 },
      { tableNumber: 'T12', label: 'Table 12', section: 'Garden Courtyard', capacity: 2, posX: 3, posY: 2 },
    ];
    const createdTables = await db.insert(diningTables).values(tableDefs).returning();
    await db.insert(qrCodes).values(
      createdTables.map((t) => ({
        tableId: t.id,
        token: generateSecureQrToken(),
        isActive: true,
        scanCount: 0,
      }))
    );
  }

  // 4. Seed Ingredients & Core Recipes for Auto-Inventory Deduction
  const [{ value: ingCount }] = await db.select({ value: count() }).from(ingredients);
  if (Number(ingCount) === 0) {
    const createdIngs = await db.insert(ingredients).values(INITIAL_INGREDIENTS).returning();
    const ingByName = new Map(createdIngs.map((i) => [i.name, i.id]));
    const allItems = await db.select().from(menuItems);

    const recipeRows: Array<{ menuItemId: number; ingredientId: number; quantityRequired: string }> = [];
    for (const item of allItems) {
      const lower = item.name.toLowerCase();
      if (lower.includes('dosa') || lower.includes('idli') || lower.includes('uttapam')) {
        const id = ingByName.get('Dosa & Idli Batter');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.180' });
      }
      if (lower.includes('paneer')) {
        const id = ingByName.get('Fresh Paneer');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.150' });
      }
      if (lower.includes('kaju')) {
        const id = ingByName.get('Whole Cashews (Kaju)');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.060' });
      }
      if (lower.includes('gobi')) {
        const id = ingByName.get('Cauliflower (Gobi)');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.200' });
      }
      if (lower.includes('mushroom')) {
        const id = ingByName.get('Button Mushrooms');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.150' });
      }
      if (lower.includes('biryani') || lower.includes('pulao') || lower.includes('rice')) {
        const id = ingByName.get('Aged Basmati Rice');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.180' });
      }
      if (lower.includes('noodles')) {
        const id = ingByName.get('Hakka Noodles Pack');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.150' });
      }
      if (lower.includes('naan') || lower.includes('kulcha')) {
        const id = ingByName.get('Refined Wheat Flour (Maida)');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.100' });
      }
      if (lower.includes('roti') || lower.includes('paratha') || lower.includes('poori')) {
        const id = ingByName.get('Whole Wheat Atta');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.100' });
      }
      if (lower.includes('butter') || lower.includes('makhani') || lower.includes('kurma')) {
        const id = ingByName.get('Salted Butter & Ghee');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.030' });
      }
      if (lower.includes('tea') || lower.includes('coffee')) {
        const id = ingByName.get('Assam Tea & Filter Coffee');
        if (id) recipeRows.push({ menuItemId: item.id, ingredientId: id, quantityRequired: '0.015' });
      }
    }
    if (recipeRows.length > 0) {
      await db.insert(recipes).values(recipeRows);
    }
  }

  // 5. Seed Coupons
  const [{ value: couponCount }] = await db.select({ value: count() }).from(coupons);
  if (Number(couponCount) === 0) {
    await db.insert(coupons).values([
      {
        code: 'WELCOME10',
        description: '10% off on dine-in orders above ₹300',
        discountType: 'PERCENT',
        discountValue: '10.00',
        minOrderAmount: '300.00',
        maxDiscount: '150.00',
        isActive: true,
      },
      {
        code: 'FAMILY100',
        description: 'Flat ₹100 off on family meals above ₹800',
        discountType: 'FLAT',
        discountValue: '100.00',
        minOrderAmount: '800.00',
        maxDiscount: '100.00',
        isActive: true,
      },
      {
        code: 'COMBO50',
        description: 'Flat ₹50 off on orders above ₹450',
        discountType: 'FLAT',
        discountValue: '50.00',
        minOrderAmount: '450.00',
        maxDiscount: '50.00',
        isActive: true,
      },
    ]);
  }
}

export async function getRestaurantRow() {
  await ensureSeeded();
  const rows = await db.select().from(restaurants).limit(1);
  return rows[0];
}

export async function findActiveQrByToken(token: string) {
  await ensureSeeded();
  const rows = await db
    .select({
      qr: qrCodes,
      table: diningTables,
    })
    .from(qrCodes)
    .innerJoin(diningTables, eq(qrCodes.tableId, diningTables.id))
    .where(eq(qrCodes.token, token))
    .limit(1);

  if (rows.length === 0 || !rows[0].qr.isActive || !rows[0].table.isActive) {
    return null;
  }
  return rows[0];
}
