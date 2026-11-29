export interface RestaurantProfile {
  id: number;
  name: string;
  tagline: string;
  cuisineSummary: string;
  dietaryType: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  alternatePhoneNote?: string | null;
  whatsappNumber?: string | null;
  whatsappEnabled: boolean;
  latitude: string;
  longitude: string;
  openingTime: string;
  closingTime: string;
  costForTwo: number;
  gstNumber: string;
  gstRatePercent: string;
  serviceChargePercent: string;
  defaultPrepTimeMins: number;
  logoUrl: string;
  storyContent: string;
  razorpayConfigured?: boolean;
  verificationFlags: {
    businessName: boolean;
    address: boolean;
    phone: boolean;
    coordinates: boolean;
    openingHours: boolean;
    menuPrices: boolean;
    images: boolean;
    socialLinks: boolean;
  };
  publicListingSnapshot: {
    googleRating: number;
    googleReviewCount: number;
    zomatoUrl: string;
    magicpinUrl: string;
    districtUrl: string;
    tripadvisorUrl: string;
    googleMapsUrl: string;
    instagramUrl: string;
    facebookUrl: string;
  };
}

export interface MenuCategory {
  id: number;
  name: string;
  nameKn: string;
  nameHi: string;
  slug: string;
  sortOrder: number;
  kitchenStation: string;
  isActive: boolean;
}

export interface MenuItem {
  id: number;
  categoryId: number;
  name: string;
  nameKn: string;
  nameHi: string;
  description: string;
  price: string;
  isVeg: boolean;
  spiceLevel: string;
  allergens: string;
  portionSize: string;
  prepTimeMins: number;
  kitchenStation: string;
  isAvailable: boolean;
  isRecommended: boolean;
  isBestseller: boolean;
  isOwnerApproved: boolean;
  imageUrl: string;
  variantsJson: Array<{ name: string; priceDelta: number }>;
  addonsJson: Array<{ name: string; price: number }>;
}

export interface CartEntry {
  key: string;
  menuItem: MenuItem;
  quantity: number;
  variant: string;
  variantDelta: number;
  addons: Array<{ name: string; price: number }>;
  spicePreference: string;
  notes: string;
}

export interface OrderLine {
  id: number;
  orderId: number;
  menuItemId: number | null;
  itemName: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  variant: string;
  addonsJson: Array<{ name: string; price: number }>;
  spicePreference: string;
  notes: string;
  kitchenStation: string;
  itemStatus: string;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  tableId: number | null;
  sessionId: number | null;
  guestName: string;
  guestPhone: string;
  orderType: string;
  status: string;
  priority: string;
  specialInstructions: string;
  subtotal: string;
  gstAmount: string;
  serviceCharge: string;
  discountAmount: string;
  totalAmount: string;
  couponCode: string;
  estimatedPrepMins: number;
  createdAt: string;
  tableLabel?: string;
  tableSection?: string;
  assignedStaffId?: number | null;
  assignedStaffName?: string | null;
  rejectionReason?: string;
  paymentStatus?: 'VERIFIED' | 'DEMO_PAID' | 'DEMO_FAILED' | 'UNPAID';
  items: OrderLine[];
}

export interface ServiceRequestRecord {
  id: number;
  tableId: number;
  sessionId: number | null;
  requestType: string;
  notes: string;
  status: string;
  createdAt: string;
  completedAt?: string | null;
  tableLabel?: string;
  section?: string;
}

export interface DiningTableRecord {
  id: number;
  tableNumber: string;
  label: string;
  section: string;
  capacity: number;
  status: string;
  isActive: boolean;
  qr?: {
    id: number;
    token: string;
    isActive: boolean;
    scanCount: number;
    createdAt: string;
  } | null;
  orderUrl?: string;
  qrDataUrl?: string;
  activeSession?: {
    id: number;
    guestName: string;
    guestCount: number;
    status: string;
    startedAt: string;
  } | null;
}

export interface StaffUser {
  id: number;
  uid: string;
  email: string;
  username?: string | null;
  mustChangePassword?: boolean;
  displayName: string;
  role: 'OWNER' | 'MANAGER' | 'CHEF' | 'WAITER' | 'INVENTORY_STAFF' | 'CASHIER' | 'CUSTOMER';
  phone: string;
  assignedSection: string;
  loyaltyPoints: number;
  membershipTier: string;
  favoriteItemIds: number[];
  isActive: boolean;
  createdAt: string;
}

export interface ExpenseRecord {
  id: number;
  title: string;
  category: string;
  amount: string;
  expenseDate: string;
  paymentMethod: string;
  notes: string;
  recordedByUserId: number | null;
  createdAt: string;
}

export interface CustomerSummary {
  key: string;
  name: string;
  phone: string;
  email: string;
  registered?: boolean;
  totalOrders: number;
  liveSpent: number;
  demoSpent: number;
  reservationCount: number;
  loyaltyPoints: number;
  membershipTier: string;
  lastVisitAt: string;
}

export interface ReviewRecord {
  id: number;
  orderId: number | null;
  customerName: string;
  rating: number;
  foodRating: number;
  serviceRating: number;
  cleanlinessRating: number;
  comment: string;
  isVerifiedOrder: boolean;
  ownerReply: string;
  ownerRepliedAt: string | null;
  createdAt: string;
}

export interface IngredientRecord {
  id: number;
  name: string;
  category: string;
  unit: string;
  currentStock: string;
  reorderLevel: string;
  unitCost: string;
  supplierName: string;
  supplierPhone: string;
  expiryDate: string;
}
