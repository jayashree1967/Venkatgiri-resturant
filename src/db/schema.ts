import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Restaurant Profile & Owner Verification Registry
export const restaurants = pgTable('restaurants', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  cuisineSummary: text('cuisine_summary').notNull(),
  dietaryType: text('dietary_type').notNull(),
  address: text('address').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  postalCode: text('postal_code').notNull(),
  phone: text('phone').notNull(),
  alternatePhoneNote: text('alternate_phone_note'),
  whatsappNumber: text('whatsapp_number'),
  whatsappEnabled: boolean('whatsapp_enabled').default(false).notNull(),
  latitude: numeric('latitude', { precision: 10, scale: 6 }).default('17.316800').notNull(),
  longitude: numeric('longitude', { precision: 10, scale: 6 }).default('76.824900').notNull(),
  openingTime: text('opening_time').default('07:00').notNull(),
  closingTime: text('closing_time').default('23:00').notNull(),
  costForTwo: integer('cost_for_two').default(500).notNull(),
  gstNumber: text('gst_number').default(''),
  gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('5.00').notNull(),
  serviceChargePercent: numeric('service_charge_percent', { precision: 5, scale: 2 }).default('0.00').notNull(),
  defaultPrepTimeMins: integer('default_prep_time_mins').default(18).notNull(),
  logoUrl: text('logo_url').default(''),
  storyContent: text('story_content').notNull(),
  // Verification checkboxes controlled exclusively by owner
  verificationFlags: jsonb('verification_flags')
    .$type<{
      businessName: boolean;
      address: boolean;
      phone: boolean;
      coordinates: boolean;
      openingHours: boolean;
      menuPrices: boolean;
      images: boolean;
      socialLinks: boolean;
    }>()
    .notNull(),
  publicListingSnapshot: jsonb('public_listing_snapshot')
    .$type<{
      googleRating: number;
      googleReviewCount: number;
      zomatoUrl: string;
      magicpinUrl: string;
      districtUrl: string;
      tripadvisorUrl: string;
      googleMapsUrl: string;
      instagramUrl: string;
      facebookUrl: string;
    }>()
    .notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Users & Role-Based Access Control (Firebase Auth UID linked)
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    username: text('username').unique(),
    passwordHash: text('password_hash'),
    mustChangePassword: boolean('must_change_password').default(false).notNull(),
    displayName: text('display_name').notNull(),
    role: text('role').default('CUSTOMER').notNull(), // OWNER | MANAGER | CHEF | WAITER | INVENTORY_STAFF | CASHIER | CUSTOMER
    phone: text('phone').default(''),
    assignedSection: text('assigned_section').default(''),
    loyaltyPoints: integer('loyalty_points').default(0).notNull(),
    membershipTier: text('membership_tier').default('BRONZE').notNull(), // BRONZE | SILVER | GOLD | PLATINUM
    favoriteItemIds: jsonb('favorite_item_ids').$type<number[]>().default([]).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email), index('users_role_idx').on(table.role)]
);

// 3. Staff Shifts, Attendance & Tasks
export const staffSchedules = pgTable('staff_schedules', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  shiftDate: text('shift_date').notNull(), // YYYY-MM-DD
  shiftLabel: text('shift_label').notNull(), // Morning | Afternoon | Evening | Full Day
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  attendanceStatus: text('attendance_status').default('SCHEDULED').notNull(), // SCHEDULED | PRESENT | LATE | ABSENT | ON_LEAVE
  assignedTask: text('assigned_task').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Physical Dining Tables & Floor Plan Coordinates
export const diningTables = pgTable('dining_tables', {
  id: serial('id').primaryKey(),
  tableNumber: text('table_number').notNull().unique(), // e.g. T01, T02
  label: text('label').notNull(), // e.g. Table 01
  section: text('section').default('Main Dining').notNull(), // Main Dining | Family AC | Courtyard | Garden
  capacity: integer('capacity').default(4).notNull(),
  status: text('status').default('AVAILABLE').notNull(), // AVAILABLE | OCCUPIED | RESERVED | ORDER_RECEIVED | PREPARING | SERVED | BILL_REQUESTED | PAYMENT_PENDING | CLEANING
  assignedWaiterId: integer('assigned_waiter_id').references(() => users.id, { onDelete: 'set null' }),
  posX: integer('pos_x').default(0).notNull(),
  posY: integer('pos_y').default(0).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Cryptographically Random QR Codes per Table
export const qrCodes = pgTable(
  'qr_codes',
  {
    id: serial('id').primaryKey(),
    tableId: integer('table_id')
      .references(() => diningTables.id, { onDelete: 'cascade' })
      .notNull(),
    token: text('token').notNull().unique(),
    isActive: boolean('is_active').default(true).notNull(),
    scanCount: integer('scan_count').default(0).notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('qr_codes_token_idx').on(table.token), index('qr_codes_table_idx').on(table.tableId)]
);

// 6. Active Table Sessions (Supports multiple orders per sitting)
export const tableSessions = pgTable(
  'table_sessions',
  {
    id: serial('id').primaryKey(),
    tableId: integer('table_id')
      .references(() => diningTables.id, { onDelete: 'cascade' })
      .notNull(),
    qrToken: text('qr_token').notNull(),
    guestName: text('guest_name').default('Guest').notNull(),
    guestPhone: text('guest_phone').default(''),
    guestCount: integer('guest_count').default(2).notNull(),
    status: text('status').default('ACTIVE').notNull(), // ACTIVE | BILL_REQUESTED | PAID | CLOSED
    startedAt: timestamp('started_at').defaultNow().notNull(),
    closedAt: timestamp('closed_at'),
  },
  (table) => [index('table_sessions_table_idx').on(table.tableId)]
);

// 7. Menu Categories (English + Kannada + Hindi)
export const menuCategories = pgTable('menu_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameKn: text('name_kn').notNull(),
  nameHi: text('name_hi').notNull(),
  slug: text('slug').notNull().unique(),
  sortOrder: integer('sort_order').default(0).notNull(),
  kitchenStation: text('kitchen_station').default('MAIN_KITCHEN').notNull(), // SOUTH_INDIAN | TANDOOR_NORTH | CHINESE_WOK | BEVERAGES
  isActive: boolean('is_active').default(true).notNull(),
});

// 8. Menu Items
export const menuItems = pgTable(
  'menu_items',
  {
    id: serial('id').primaryKey(),
    categoryId: integer('category_id')
      .references(() => menuCategories.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    nameKn: text('name_kn').default('').notNull(),
    nameHi: text('name_hi').default('').notNull(),
    description: text('description').default('').notNull(),
    price: numeric('price', { precision: 10, scale: 2 }).notNull(),
    isVeg: boolean('is_veg').default(true).notNull(),
    spiceLevel: text('spice_level').default('MEDIUM').notNull(), // NONE | MILD | MEDIUM | SPICY
    allergens: text('allergens').default('').notNull(),
    portionSize: text('portion_size').default('Regular').notNull(),
    prepTimeMins: integer('prep_time_mins').default(15).notNull(),
    kitchenStation: text('kitchen_station').default('MAIN_KITCHEN').notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    isRecommended: boolean('is_recommended').default(false).notNull(),
    isBestseller: boolean('is_bestseller').default(false).notNull(),
    isOwnerApproved: boolean('is_owner_approved').default(false).notNull(),
    imageUrl: text('image_url').default('').notNull(),
    variantsJson: jsonb('variants_json')
      .$type<Array<{ name: string; priceDelta: number }>>()
      .default([])
      .notNull(),
    addonsJson: jsonb('addons_json')
      .$type<Array<{ name: string; price: number }>>()
      .default([])
      .notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('menu_items_category_idx').on(table.categoryId)]
);

// 9. Orders
export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
    sessionId: integer('session_id').references(() => tableSessions.id, { onDelete: 'set null' }),
    customerUserId: integer('customer_user_id').references(() => users.id, { onDelete: 'set null' }),
    guestName: text('guest_name').default('Dine-In Guest').notNull(),
    guestPhone: text('guest_phone').default(''),
    orderType: text('order_type').default('DINE_IN').notNull(), // DINE_IN | TAKEAWAY
    status: text('status').default('NEW').notNull(), // NEW | ACCEPTED | PREPARING | READY | SERVED | CANCELLED
    priority: text('priority').default('NORMAL').notNull(), // NORMAL | HIGH | RUSH
    specialInstructions: text('special_instructions').default(''),
    subtotal: numeric('subtotal', { precision: 10, scale: 2 }).notNull(),
    gstAmount: numeric('gst_amount', { precision: 10, scale: 2 }).notNull(),
    serviceCharge: numeric('service_charge', { precision: 10, scale: 2 }).default('0.00').notNull(),
    discountAmount: numeric('discount_amount', { precision: 10, scale: 2 }).default('0.00').notNull(),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    couponCode: text('coupon_code').default(''),
    estimatedPrepMins: integer('estimated_prep_mins').default(18).notNull(),
    inventoryDeducted: boolean('inventory_deducted').default(false).notNull(),
    assignedStaffId: integer('assigned_staff_id').references(() => users.id, { onDelete: 'set null' }),
    rejectionReason: text('rejection_reason').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_status_idx').on(table.status),
    index('orders_session_idx').on(table.sessionId),
    index('orders_created_idx').on(table.createdAt),
  ]
);

// 10. Order Line Items
export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    menuItemId: integer('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
    itemName: text('item_name').notNull(),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 10, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 10, scale: 2 }).notNull(),
    variant: text('variant').default(''),
    addonsJson: jsonb('addons_json').$type<Array<{ name: string; price: number }>>().default([]).notNull(),
    spicePreference: text('spice_preference').default('MEDIUM'),
    notes: text('notes').default(''),
    kitchenStation: text('kitchen_station').default('MAIN_KITCHEN').notNull(),
    itemStatus: text('item_status').default('NEW').notNull(),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)]
);

// 11. Table Service Requests (Waiter Automation)
export const serviceRequests = pgTable(
  'service_requests',
  {
    id: serial('id').primaryKey(),
    tableId: integer('table_id')
      .references(() => diningTables.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id').references(() => tableSessions.id, { onDelete: 'set null' }),
    requestType: text('request_type').notNull(), // CALL_WAITER | WATER | EXTRA_PLATES | CUTLERY | TISSUES | REQUEST_BILL | REPORT_PROBLEM
    notes: text('notes').default(''),
    status: text('status').default('PENDING').notNull(), // PENDING | ACKNOWLEDGED | COMPLETED
    handledByUserId: integer('handled_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('service_requests_status_idx').on(table.status)]
);

// 12. Table Reservations (Double-booking prevented via date + slot + table validation)
export const reservations = pgTable(
  'reservations',
  {
    id: serial('id').primaryKey(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerEmail: text('customer_email').default(''),
    reservationDate: text('reservation_date').notNull(), // YYYY-MM-DD
    timeSlot: text('time_slot').notNull(), // e.g. 19:30
    guestCount: integer('guest_count').notNull(),
    tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
    specialInstructions: text('special_instructions').default(''),
    status: text('status').default('PENDING').notNull(), // PENDING | CONFIRMED | SEATED | CANCELLED | COMPLETED
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reservations_date_slot_idx').on(table.reservationDate, table.timeSlot)]
);

// 13. Payments & GST Invoices
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    sessionId: integer('session_id').references(() => tableSessions.id, { onDelete: 'set null' }),
    method: text('method').notNull(), // CASH | UPI | CARD | RAZORPAY | SPLIT
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    status: text('status').default('VERIFIED').notNull(), // PENDING | VERIFIED | FAILED | REFUNDED
    gatewayOrderId: text('gateway_order_id').default(''),
    gatewayPaymentId: text('gateway_payment_id').default(''),
    gatewaySignature: text('gateway_signature').default(''),
    splitDetailsJson: jsonb('split_details_json')
      .$type<Array<{ method: string; amount: number }>>()
      .default([])
      .notNull(),
    cashierUserId: integer('cashier_user_id').references(() => users.id, { onDelete: 'set null' }),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
  },
  (table) => [index('payments_session_idx').on(table.sessionId)]
);

// 14. Inventory Ingredients
export const ingredients = pgTable('ingredients', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  category: text('category').default('Produce').notNull(),
  unit: text('unit').notNull(), // kg | L | pcs | g | ml
  currentStock: numeric('current_stock', { precision: 10, scale: 3 }).notNull(),
  reorderLevel: numeric('reorder_level', { precision: 10, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 10, scale: 2 }).notNull(),
  supplierName: text('supplier_name').default('').notNull(),
  supplierPhone: text('supplier_phone').default(''),
  expiryDate: text('expiry_date').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 15. Recipe Mapping (MenuItem -> Ingredient Consumption)
export const recipes = pgTable('recipes', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  ingredientId: integer('ingredient_id')
    .references(() => ingredients.id, { onDelete: 'cascade' })
    .notNull(),
  quantityRequired: numeric('quantity_required', { precision: 10, scale: 3 }).notNull(),
});

// 16. Inventory Transactions (Purchase, Auto-Consumption, Wastage, Adjustment)
export const inventoryTransactions = pgTable('inventory_transactions', {
  id: serial('id').primaryKey(),
  ingredientId: integer('ingredient_id')
    .references(() => ingredients.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // PURCHASE | CONSUMPTION | WASTAGE | ADJUSTMENT
  quantityDelta: numeric('quantity_delta', { precision: 10, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 10, scale: 2 }).default('0.00').notNull(),
  referenceOrderId: integer('reference_order_id').references(() => orders.id, { onDelete: 'set null' }),
  notes: text('notes').default(''),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. Customer Reviews (Genuine platform-submitted reviews only)
export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  rating: integer('rating').notNull(),
  foodRating: integer('food_rating').notNull(),
  serviceRating: integer('service_rating').notNull(),
  cleanlinessRating: integer('cleanliness_rating').notNull(),
  comment: text('comment').notNull(),
  isVerifiedOrder: boolean('is_verified_order').default(false).notNull(),
  ownerReply: text('owner_reply').default(''),
  ownerRepliedAt: timestamp('owner_replied_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. Complaints & Incident Tracking
export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').default(''),
  category: text('category').notNull(), // FOOD_QUALITY | SERVICE_DELAY | BILLING | HYGIENE | OTHER
  description: text('description').notNull(),
  status: text('status').default('OPEN').notNull(), // OPEN | IN_PROGRESS | RESOLVED
  resolutionNotes: text('resolution_notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 19. Coupons & Promotional Offers
export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  discountType: text('discount_type').notNull(), // PERCENT | FLAT
  discountValue: numeric('discount_value', { precision: 10, scale: 2 }).notNull(),
  minOrderAmount: numeric('min_order_amount', { precision: 10, scale: 2 }).default('0.00').notNull(),
  maxDiscount: numeric('max_discount', { precision: 10, scale: 2 }).default('500.00').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  usageCount: integer('usage_count').default(0).notNull(),
  expiresAt: timestamp('expires_at'),
});

// 20. Contact Inquiries
export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    userEmail: text('user_email').default('system').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)]
);

// 22. Operational Expenses (Owner Financial Ledger for Profit Calculation)
export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    category: text('category').notNull(), // INGREDIENTS | SALARIES | RENT | UTILITIES | GAS_FUEL | PACKAGING | MAINTENANCE | OTHER
    amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
    expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
    paymentMethod: text('payment_method').default('UPI').notNull(), // CASH | UPI | BANK_TRANSFER | CARD
    notes: text('notes').default(''),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('expenses_date_idx').on(table.expenseDate)]
);

// Relations
export const menuCategoriesRelations = relations(menuCategories, ({ many }) => ({
  items: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  category: one(menuCategories, {
    fields: [menuItems.categoryId],
    references: [menuCategories.id],
  }),
  recipes: many(recipes),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  table: one(diningTables, {
    fields: [orders.tableId],
    references: [diningTables.id],
  }),
  session: one(tableSessions, {
    fields: [orders.sessionId],
    references: [tableSessions.id],
  }),
  items: many(orderItems),
}));

// 23. Credential Authentication Sessions (Server-Verified Opaque Bearer Tokens)
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('auth_sessions_user_idx').on(table.userId),
    index('auth_sessions_expires_idx').on(table.expiresAt),
  ]
);

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));
