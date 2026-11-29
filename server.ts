import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  complaints,
  contactInquiries,
  coupons,
  diningTables,
  expenses,
  ingredients,
  inventoryTransactions,
  menuCategories,
  menuItems,
  orderItems,
  orders,
  payments,
  qrCodes,
  recipes,
  reservations,
  restaurants,
  reviews,
  serviceRequests,
  staffSchedules,
  tableSessions,
  users,
} from './src/db/schema.ts';
import {
  ensureSeeded,
  findActiveQrByToken,
  generateSecureQrToken,
  getRestaurantRow,
} from './src/db/seed.ts';
import {
  AuthRequest,
  createSessionToken,
  hashPassword,
  optionalAuth,
  requireAuth,
  requireRoles,
  revokeAllUserSessions,
  revokeSessionToken,
  sanitizeUser,
  SESSION_TOKEN_PREFIX,
  timingSafeStringEqual,
  UserRole,
  verifyPassword,
} from './src/middleware/auth.ts';
import { getAiDishRecommendations, getAiOperationalInsights } from './src/lib/gemini.ts';


const isProduction = process.env.NODE_ENV === 'production';
const demoPaymentsEnabled = !isProduction && process.env.ENABLE_DEMO_PAYMENTS !== 'false';

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Security headers (iframe-safe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Simple in-memory rate limiter for public write routes
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxPerMinute: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const entry = rateBucket.get(key);
    if (!entry || now > entry.resetAt) {
      rateBucket.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    if (entry.count >= maxPerMinute) {
      return res.status(429).json({ error: 'Too many requests. Please try again in a moment.' });
    }
    entry.count += 1;
    return next();
  };
}

function sanitizeImageUrl(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (val.startsWith('/src/assets/')) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

// Real-time WebSocket broadcast
const wsClients = new Set<WebSocket>();
wss.on('connection', (socket) => {
  wsClients.add(socket);
  socket.send(JSON.stringify({ event: 'connected', timestamp: new Date().toISOString() }));
  socket.on('close', () => wsClients.delete(socket));
  socket.on('error', () => wsClients.delete(socket));
});

function broadcastEvent(event: string, payload: unknown) {
  const message = JSON.stringify({
    event,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

async function logAudit(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> = {}
) {
  try {
    await db.insert(auditLogs).values({
      userId: req.dbUser?.id ?? null,
      userEmail: req.dbUser?.email || 'guest',
      action,
      entityType,
      entityId,
      detailsJson: details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

function getBaseUrl(req: express.Request): string {
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

function generateOrderNumber(): string {
  const d = new Date();
  const datePart = `${d.getFullYear().toString().slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `VG-${datePart}-${rand}`;
}

function generateInvoiceNumber(): string {
  const d = new Date();
  const datePart = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(
    2,
    '0'
  )}`;
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `INV-${datePart}-${rand}`;
}

function generateDemoInvoiceNumber(outcome: 'SUCCESS' | 'FAILURE'): string {
  const d = new Date();
  const datePart = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(
    2,
    '0'
  )}`;
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${outcome === 'SUCCESS' ? 'DEMO-INV' : 'DEMO-FAIL'}-${datePart}-${rand}`;
}

const DEMO_FAILURE_REASONS: Record<string, { code: string; message: string }> = {
  BANK_DECLINED: {
    code: 'DEMO_BANK_DECLINED',
    message: 'Simulated decline: Issuing bank declined the demo payment authorization. No money was deducted.',
  },
  INSUFFICIENT_FUNDS: {
    code: 'DEMO_INSUFFICIENT_FUNDS',
    message: 'Simulated failure: Insufficient balance in the test account. Please retry or choose another method.',
  },
  UPI_TIMEOUT: {
    code: 'DEMO_UPI_TIMEOUT',
    message: 'Simulated timeout: UPI collect approval expired before confirmation. No funds were debited.',
  },
  USER_CANCELLED: {
    code: 'DEMO_USER_CANCELLED',
    message: 'Simulated cancellation: Payment was cancelled before completion. Your order remains unpaid.',
  },
};

const VALID_DEMO_METHODS = ['UPI', 'CARD', 'NETBANKING', 'WALLET'] as const;

// Health check for hosting platforms and uptime monitors
app.get('/healthz', async (_req, res) => {
  try {
    await db.execute(sql`select 1`);
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

// SEO Routes
app.get('/robots.txt', (req, res) => {
  const base = getBaseUrl(req);
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${base}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const base = getBaseUrl(req);
  const paths = ['/', '/menu', '/story', '/gallery', '/reviews', '/contact', '/reserve'];
  const urls = paths
    .map(
      (p) =>
        `  <url><loc>${base}${p}</loc><changefreq>weekly</changefreq><priority>${p === '/' ? '1.0' : '0.8'}</priority></url>`
    )
    .join('\n');
  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

// ==================== PUBLIC ROUTES ====================

app.get('/api/restaurant', async (_req, res) => {
  try {
    const profile = await getRestaurantRow();
    res.json({
      ...profile,
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.ENABLE_LIVE_RAZORPAY_CHECKOUT === 'true'),
    });
  } catch (error) {
    console.error('Failed to fetch restaurant profile:', error);
    res.status(500).json({ error: 'Unable to load restaurant information.' });
  }
});

app.get('/api/menu', async (_req, res) => {
  try {
    await ensureSeeded();
    const categories = await db
      .select()
      .from(menuCategories)
      .where(eq(menuCategories.isActive, true))
      .orderBy(menuCategories.sortOrder);

    const items = await db.select().from(menuItems).orderBy(menuItems.id);

    res.json({ categories, items });
  } catch (error) {
    console.error('Failed to load menu:', error);
    res.status(500).json({ error: 'Unable to load menu.' });
  }
});

// Active table directory for QR demo/launcher (returns table label + section + secure active token)
app.get('/api/tables/qr-directory', requireAuth, requireRoles(['OWNER', 'MANAGER']), async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        tableId: diningTables.id,
        tableNumber: diningTables.tableNumber,
        label: diningTables.label,
        section: diningTables.section,
        capacity: diningTables.capacity,
        status: diningTables.status,
        token: qrCodes.token,
      })
      .from(diningTables)
      .innerJoin(qrCodes, and(eq(qrCodes.tableId, diningTables.id), eq(qrCodes.isActive, true)))
      .where(eq(diningTables.isActive, true))
      .orderBy(diningTables.tableNumber);

    res.json({ tables: rows });
  } catch (error) {
    console.error('Failed to fetch QR directory:', error);
    res.status(500).json({ error: 'Unable to load tables.' });
  }
});

// Resolve QR Token & Start/Resume Table Session
app.get('/api/qr/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 12) {
      return res.status(404).json({ error: 'Invalid or expired table QR code.' });
    }
    const found = await findActiveQrByToken(token);
    if (!found) {
      return res.status(404).json({
        error: 'This QR code has been revoked or does not match an active dining table.',
      });
    }

    // Increment scan counter
    await db
      .update(qrCodes)
      .set({ scanCount: sql`${qrCodes.scanCount} + 1` })
      .where(eq(qrCodes.id, found.qr.id));

    // Find active session for this table or create one
    let [session] = await db
      .select()
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tableId, found.table.id),
          inArray(tableSessions.status, ['ACTIVE', 'BILL_REQUESTED'])
        )
      )
      .orderBy(desc(tableSessions.startedAt))
      .limit(1);

    if (!session) {
      [session] = await db
        .insert(tableSessions)
        .values({
          tableId: found.table.id,
          qrToken: token,
          guestName: 'Table Guest',
          guestCount: Math.min(2, found.table.capacity),
          status: 'ACTIVE',
        })
        .returning();

      if (found.table.status === 'AVAILABLE' || found.table.status === 'RESERVED') {
        await db
          .update(diningTables)
          .set({ status: 'OCCUPIED', updatedAt: new Date() })
          .where(eq(diningTables.id, found.table.id));
        broadcastEvent('table:updated', { tableId: found.table.id, status: 'OCCUPIED' });
      }
    }

    const sessionOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.sessionId, session.id))
      .orderBy(desc(orders.createdAt));

    const orderIds = sessionOrders.map((o) => o.id);
    const items =
      orderIds.length > 0
        ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
        : [];

    const sessionRequests = await db
      .select()
      .from(serviceRequests)
      .where(eq(serviceRequests.sessionId, session.id))
      .orderBy(desc(serviceRequests.createdAt));

    const profile = await getRestaurantRow();

    res.json({
      table: found.table,
      session,
      orders: sessionOrders.map((o) => ({
        ...o,
        items: items.filter((i) => i.orderId === o.id),
      })),
      serviceRequests: sessionRequests,
      restaurant: {
        name: profile.name,
        gstRatePercent: profile.gstRatePercent,
        serviceChargePercent: profile.serviceChargePercent,
        defaultPrepTimeMins: profile.defaultPrepTimeMins,
        phone: profile.phone,
      },
    });
  } catch (error) {
    console.error('QR resolution error:', error);
    res.status(500).json({ error: 'Unable to validate table QR code.' });
  }
});

// Validate Coupon
app.post('/api/coupons/validate', rateLimit(30), async (req, res) => {
  try {
    await ensureSeeded();
    const code = String(req.body?.code || '').trim().toUpperCase();
    const subtotal = Number(req.body?.subtotal || 0);
    if (!code) {
      return res.status(400).json({ error: 'Please enter a coupon code.' });
    }
    const [coupon] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.code, code), eq(coupons.isActive, true)))
      .limit(1);

    if (!coupon) {
      return res.status(404).json({ error: 'Invalid or inactive coupon code.' });
    }
    if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
      return res.status(400).json({ error: 'This coupon has expired.' });
    }
    const minAmount = Number(coupon.minOrderAmount);
    if (subtotal < minAmount) {
      return res.status(400).json({
        error: `Minimum order of ₹${minAmount.toFixed(0)} required for ${coupon.code}.`,
      });
    }
    let discount =
      coupon.discountType === 'PERCENT'
        ? (subtotal * Number(coupon.discountValue)) / 100
        : Number(coupon.discountValue);
    discount = Math.min(discount, Number(coupon.maxDiscount), subtotal);

    res.json({
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountAmount: Number(discount.toFixed(2)),
    });
  } catch (error) {
    console.error('Coupon validate error:', error);
    res.status(500).json({ error: 'Failed to validate coupon.' });
  }
});

// Place Order (Table QR Locked or Public Takeaway)
app.post('/api/orders', optionalAuth, rateLimit(25), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const {
      qrToken,
      sessionId,
      guestName,
      guestPhone,
      orderType = 'DINE_IN',
      specialInstructions = '',
      couponCode = '',
      items: requestedItems,
    } = req.body || {};

    if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one menu item.' });
    }

    let resolvedTableId: number | null = null;
    let resolvedSessionId: number | null = null;
    let tableLabel = 'Takeaway';

    if (orderType === 'DINE_IN') {
      if (!qrToken) {
        return res.status(400).json({ error: 'Valid table QR token is required for dine-in orders.' });
      }
      const found = await findActiveQrByToken(String(qrToken));
      if (!found) {
        return res.status(403).json({ error: 'Table QR code is invalid or revoked.' });
      }
      resolvedTableId = found.table.id;
      tableLabel = found.table.label;

      // Verify or attach active table session strictly belonging to this table
      let activeSession = null;
      if (sessionId) {
        const [sess] = await db
          .select()
          .from(tableSessions)
          .where(and(eq(tableSessions.id, Number(sessionId)), eq(tableSessions.tableId, found.table.id)))
          .limit(1);
        if (sess && sess.status !== 'CLOSED' && sess.status !== 'PAID') {
          activeSession = sess;
        }
      }
      if (!activeSession) {
        const [newSess] = await db
          .insert(tableSessions)
          .values({
            tableId: found.table.id,
            qrToken: String(qrToken),
            guestName: String(guestName || 'Table Guest').slice(0, 80),
            guestPhone: String(guestPhone || '').slice(0, 20),
            status: 'ACTIVE',
          })
          .returning();
        activeSession = newSess;
      } else if (guestName && guestName !== 'Table Guest') {
        await db
          .update(tableSessions)
          .set({
            guestName: String(guestName).slice(0, 80),
            guestPhone: String(guestPhone || activeSession.guestPhone || '').slice(0, 20),
          })
          .where(eq(tableSessions.id, activeSession.id));
      }
      resolvedSessionId = activeSession.id;
    }

    // Fetch authoritative menu items from DB
    const itemIds = requestedItems
      .map((i: { menuItemId?: number }) => Number(i.menuItemId))
      .filter((id) => Number.isInteger(id) && id > 0);

    if (itemIds.length === 0) {
      return res.status(400).json({ error: 'Invalid menu items provided.' });
    }

    const dbItems = await db.select().from(menuItems).where(inArray(menuItems.id, itemIds));
    const dbItemMap = new Map(dbItems.map((item) => [item.id, item]));

    let subtotal = 0;
    let maxPrepTime = 12;
    const preparedLines: Array<{
      menuItemId: number;
      itemName: string;
      quantity: number;
      unitPrice: string;
      lineTotal: string;
      variant: string;
      addonsJson: Array<{ name: string; price: number }>;
      spicePreference: string;
      notes: string;
      kitchenStation: string;
    }> = [];

    for (const reqLine of requestedItems) {
      const dbItem = dbItemMap.get(Number(reqLine.menuItemId));
      if (!dbItem) {
        return res.status(400).json({ error: `Menu item #${reqLine.menuItemId} not found.` });
      }
      if (!dbItem.isAvailable) {
        return res.status(400).json({ error: `${dbItem.name} is currently unavailable.` });
      }
      const qty = Math.max(1, Math.min(50, Math.floor(Number(reqLine.quantity) || 1)));
      let unitPrice = Number(dbItem.price);

      // Authoritative variant check
      let selectedVariantName = '';
      if (reqLine.variant && Array.isArray(dbItem.variantsJson)) {
        const matchedVar = dbItem.variantsJson.find((v) => v.name === reqLine.variant);
        if (matchedVar) {
          selectedVariantName = matchedVar.name;
          unitPrice += Number(matchedVar.priceDelta || 0);
        }
      }

      // Authoritative add-on check
      const selectedAddons: Array<{ name: string; price: number }> = [];
      if (Array.isArray(reqLine.addons) && Array.isArray(dbItem.addonsJson)) {
        for (const addonName of reqLine.addons) {
          const matchedAddon = dbItem.addonsJson.find(
            (a) => a.name === (typeof addonName === 'string' ? addonName : addonName?.name)
          );
          if (matchedAddon) {
            selectedAddons.push({ name: matchedAddon.name, price: Number(matchedAddon.price) });
            unitPrice += Number(matchedAddon.price);
          }
        }
      }

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      if (dbItem.prepTimeMins > maxPrepTime) {
        maxPrepTime = dbItem.prepTimeMins;
      }

      preparedLines.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        quantity: qty,
        unitPrice: unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        variant: selectedVariantName,
        addonsJson: selectedAddons,
        spicePreference: String(reqLine.spicePreference || dbItem.spiceLevel || 'MEDIUM').slice(0, 20),
        notes: String(reqLine.notes || '').slice(0, 200),
        kitchenStation: dbItem.kitchenStation,
      });
    }

    const profile = await getRestaurantRow();
    let discountAmount = 0;
    let appliedCouponCode = '';

    if (couponCode) {
      const codeUpper = String(couponCode).trim().toUpperCase();
      const [coupon] = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.code, codeUpper), eq(coupons.isActive, true)))
        .limit(1);

      if (coupon && subtotal >= Number(coupon.minOrderAmount)) {
        const rawDiscount =
          coupon.discountType === 'PERCENT'
            ? (subtotal * Number(coupon.discountValue)) / 100
            : Number(coupon.discountValue);
        discountAmount = Math.min(rawDiscount, Number(coupon.maxDiscount), subtotal);
        appliedCouponCode = coupon.code;
      }
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const gstAmount = (taxableAmount * Number(profile.gstRatePercent)) / 100;
    const serviceCharge = (taxableAmount * Number(profile.serviceChargePercent)) / 100;
    const totalAmount = taxableAmount + gstAmount + serviceCharge;

    const createdOrder = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          tableId: resolvedTableId,
          sessionId: resolvedSessionId,
          customerUserId: req.dbUser?.id ?? null,
          guestName: String(guestName || req.dbUser?.displayName || 'Dine-In Guest').slice(0, 80),
          guestPhone: String(guestPhone || req.dbUser?.phone || '').slice(0, 20),
          orderType: orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINE_IN',
          status: 'NEW',
          priority: 'NORMAL',
          specialInstructions: String(specialInstructions || '').slice(0, 300),
          subtotal: subtotal.toFixed(2),
          gstAmount: gstAmount.toFixed(2),
          serviceCharge: serviceCharge.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          couponCode: appliedCouponCode,
          estimatedPrepMins: maxPrepTime,
        })
        .returning();

      const insertedLines = await tx
        .insert(orderItems)
        .values(preparedLines.map((line) => ({ ...line, orderId: order.id })))
        .returning();

      if (appliedCouponCode) {
        await tx
          .update(coupons)
          .set({ usageCount: sql`${coupons.usageCount} + 1` })
          .where(eq(coupons.code, appliedCouponCode));
      }

      if (resolvedTableId) {
        await tx
          .update(diningTables)
          .set({ status: 'ORDER_RECEIVED', updatedAt: new Date() })
          .where(eq(diningTables.id, resolvedTableId));
      }

      return { ...order, items: insertedLines, tableLabel };
    });

    broadcastEvent('order:created', createdOrder);
    if (resolvedTableId) {
      broadcastEvent('table:updated', { tableId: resolvedTableId, status: 'ORDER_RECEIVED' });
    }

    res.status(201).json({ order: createdOrder });
  } catch (error) {
    console.error('Order creation failed:', error);
    res.status(500).json({ error: 'Unable to place order. Please try again.' });
  }
});

// Guest Service Request (Call Waiter, Water, Plates, Cutlery, Tissues, Request Bill, Report Problem)
app.post('/api/service-requests', rateLimit(30), async (req, res) => {
  try {
    await ensureSeeded();
    const { qrToken, sessionId, requestType, notes = '' } = req.body || {};
    const validTypes = [
      'CALL_WAITER',
      'WATER',
      'EXTRA_PLATES',
      'CUTLERY',
      'TISSUES',
      'REQUEST_BILL',
      'REPORT_PROBLEM',
    ];
    if (!validTypes.includes(requestType)) {
      return res.status(400).json({ error: 'Invalid service request type.' });
    }
    const found = await findActiveQrByToken(String(qrToken || ''));
    if (!found) {
      return res.status(403).json({ error: 'Valid table QR code required.' });
    }

    const [created] = await db
      .insert(serviceRequests)
      .values({
        tableId: found.table.id,
        sessionId: sessionId ? Number(sessionId) : null,
        requestType,
        notes: String(notes).slice(0, 250),
        status: 'PENDING',
      })
      .returning();

    if (requestType === 'REQUEST_BILL') {
      await db
        .update(diningTables)
        .set({ status: 'BILL_REQUESTED', updatedAt: new Date() })
        .where(eq(diningTables.id, found.table.id));
      if (sessionId) {
        await db
          .update(tableSessions)
          .set({ status: 'BILL_REQUESTED' })
          .where(eq(tableSessions.id, Number(sessionId)));
      }
      broadcastEvent('table:updated', { tableId: found.table.id, status: 'BILL_REQUESTED' });
    }

    if (requestType === 'REPORT_PROBLEM' && notes) {
      await db.insert(complaints).values({
        tableId: found.table.id,
        customerName: 'Table Guest',
        category: 'OTHER',
        description: String(notes).slice(0, 400),
        status: 'OPEN',
      });
    }

    const enriched = { ...created, tableLabel: found.table.label, section: found.table.section };
    broadcastEvent('service_request:created', enriched);
    res.status(201).json({ request: enriched });
  } catch (error) {
    console.error('Service request failed:', error);
    res.status(500).json({ error: 'Unable to submit request.' });
  }
});

// Public Reservations (with double-booking prevention)
app.post('/api/reservations', rateLimit(20), async (req, res) => {
  try {
    await ensureSeeded();
    const {
      customerName,
      customerPhone,
      customerEmail = '',
      reservationDate,
      timeSlot,
      guestCount,
      specialInstructions = '',
    } = req.body || {};

    if (!customerName || !customerPhone || !reservationDate || !timeSlot) {
      return res.status(400).json({ error: 'Name, phone, date, and time slot are required.' });
    }
    const guests = Math.max(1, Math.min(24, Number(guestCount) || 2));

    // Find tables with sufficient capacity not already reserved in this date + timeSlot
    const existingRes = await db
      .select({ tableId: reservations.tableId })
      .from(reservations)
      .where(
        and(
          eq(reservations.reservationDate, String(reservationDate)),
          eq(reservations.timeSlot, String(timeSlot)),
          inArray(reservations.status, ['PENDING', 'CONFIRMED', 'SEATED'])
        )
      );

    const bookedTableIds = new Set(existingRes.map((r) => r.tableId).filter(Boolean));
    const candidateTables = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.isActive, true), gte(diningTables.capacity, guests)))
      .orderBy(diningTables.capacity);

    const availableTable = candidateTables.find((t) => !bookedTableIds.has(t.id));
    if (!availableTable) {
      return res.status(409).json({
        error: `No tables for ${guests} guests remain available for ${reservationDate} at ${timeSlot}. Please pick another time slot.`,
      });
    }

    const [created] = await db
      .insert(reservations)
      .values({
        customerName: String(customerName).trim().slice(0, 80),
        customerPhone: String(customerPhone).trim().slice(0, 20),
        customerEmail: String(customerEmail).trim().slice(0, 100),
        reservationDate: String(reservationDate),
        timeSlot: String(timeSlot),
        guestCount: guests,
        tableId: availableTable.id,
        specialInstructions: String(specialInstructions).slice(0, 300),
        status: 'CONFIRMED',
      })
      .returning();

    broadcastEvent('reservation:created', { ...created, tableLabel: availableTable.label });
    res.status(201).json({
      reservation: { ...created, tableLabel: availableTable.label, section: availableTable.section },
    });
  } catch (error) {
    console.error('Reservation failed:', error);
    res.status(500).json({ error: 'Unable to complete reservation.' });
  }
});

// Public Genuine Platform Reviews
app.get('/api/reviews', async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db.select().from(reviews).orderBy(desc(reviews.createdAt)).limit(50);
    const total = list.length;
    const avgRating = total > 0 ? Number((list.reduce((s, r) => s + r.rating, 0) / total).toFixed(1)) : 0;
    const distribution = [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: list.filter((r) => r.rating === stars).length,
    }));
    res.json({ reviews: list, total, avgRating, distribution });
  } catch (error) {
    console.error('Fetch reviews failed:', error);
    res.status(500).json({ error: 'Unable to load reviews.' });
  }
});

app.post('/api/reviews', rateLimit(15), async (req, res) => {
  try {
    await ensureSeeded();
    const {
      orderNumber,
      customerName,
      rating,
      foodRating,
      serviceRating,
      cleanlinessRating,
      comment,
    } = req.body || {};

    if (!customerName || !comment) {
      return res.status(400).json({ error: 'Name and feedback comment are required.' });
    }
    const clampStar = (n: unknown) => Math.max(1, Math.min(5, Math.round(Number(n) || 5)));

    let verifiedOrderId: number | null = null;
    let isVerifiedOrder = false;
    if (orderNumber) {
      const [ord] = await db
        .select()
        .from(orders)
        .where(eq(orders.orderNumber, String(orderNumber).trim().toUpperCase()))
        .limit(1);
      if (ord) {
        verifiedOrderId = ord.id;
        isVerifiedOrder = true;
      }
    }

    const [created] = await db
      .insert(reviews)
      .values({
        orderId: verifiedOrderId,
        customerName: String(customerName).trim().slice(0, 80),
        rating: clampStar(rating),
        foodRating: clampStar(foodRating ?? rating),
        serviceRating: clampStar(serviceRating ?? rating),
        cleanlinessRating: clampStar(cleanlinessRating ?? rating),
        comment: String(comment).trim().slice(0, 800),
        isVerifiedOrder,
      })
      .returning();

    res.status(201).json({ review: created });
  } catch (error) {
    console.error('Review submit failed:', error);
    res.status(500).json({ error: 'Unable to save review.' });
  }
});

// Public Contact Form
app.post('/api/contact', rateLimit(15), async (req, res) => {
  try {
    await ensureSeeded();
    const { name, phone, email = '', subject, message } = req.body || {};
    if (!name || !phone || !message) {
      return res.status(400).json({ error: 'Name, phone, and message are required.' });
    }
    const [inquiry] = await db
      .insert(contactInquiries)
      .values({
        name: String(name).trim().slice(0, 80),
        phone: String(phone).trim().slice(0, 20),
        email: String(email).trim().slice(0, 100),
        subject: String(subject || 'General Inquiry').trim().slice(0, 120),
        message: String(message).trim().slice(0, 1000),
      })
      .returning();
    res.status(201).json({ inquiry });
  } catch (error) {
    console.error('Contact inquiry error:', error);
    res.status(500).json({ error: 'Unable to send inquiry.' });
  }
});

// AI Dish & Combo Recommendations (Server-side Gemini API)
app.post('/api/ai/recommendations', rateLimit(15), async (req, res) => {
  try {
    await ensureSeeded();
    const { cartItemNames = [], preference = '', language = 'English' } = req.body || {};
    const rows = await db
      .select({
        id: menuItems.id,
        name: menuItems.name,
        price: menuItems.price,
        spiceLevel: menuItems.spiceLevel,
        category: menuCategories.name,
      })
      .from(menuItems)
      .innerJoin(menuCategories, eq(menuItems.categoryId, menuCategories.id))
      .where(eq(menuItems.isAvailable, true));

    const result = await getAiDishRecommendations({
      cartItemNames: Array.isArray(cartItemNames) ? cartItemNames.slice(0, 15).map(String) : [],
      availableMenu: rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        price: Number(r.price),
        spiceLevel: r.spiceLevel,
      })),
      preference: String(preference).slice(0, 150),
      language: String(language).slice(0, 30),
    });

    res.json({
      source: 'AI_RECOMMENDATION',
      ...result,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Unable to fetch AI recommendations.';
    console.error('AI recommendations failed:', error);
    res.status(500).json({ error: msg });
  }
});

// ==================== AUTH & CREDENTIAL SESSIONS ====================

function normalizeUsername(raw: unknown): string | null {
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return null;
  if (!/^[a-z0-9._-]{3,32}$/.test(val)) {
    throw new Error('Username must be 3-32 characters (letters, numbers, dot, underscore, or hyphen).');
  }
  return val;
}

app.get('/api/auth/setup-status', async (_req, res) => {
  try {
    await ensureSeeded();
    const envOwnerConfigured = Boolean(
      process.env.OWNER_ADMIN_EMAIL?.trim() && process.env.OWNER_ADMIN_PASSWORD?.trim()
    );
    if (envOwnerConfigured) {
      return res.json({ needsOwnerSetup: false, envOwnerConfigured: true });
    }
    const configuredOwners = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'OWNER'), sql`${users.passwordHash} IS NOT NULL AND ${users.passwordHash} <> ''`))
      .limit(1);

    return res.json({
      needsOwnerSetup: configuredOwners.length === 0,
      envOwnerConfigured: false,
    });
  } catch (error) {
    console.error('Setup status error:', error);
    return res.status(500).json({ error: 'Unable to verify owner setup status.' });
  }
});

// One-time atomic Owner credential claim (permanently locks once an Owner password is set)
app.post('/api/auth/setup-owner', rateLimit(10), async (req, res) => {
  try {
    await ensureSeeded();
    if (process.env.OWNER_ADMIN_EMAIL?.trim() && process.env.OWNER_ADMIN_PASSWORD?.trim()) {
      return res.status(403).json({
        error: 'Owner credentials are already managed via environment secrets. Please sign in.',
      });
    }

    const b = req.body || {};
    const displayName = String(b.displayName || '').trim().slice(0, 80);
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');

    let username: string | null = null;
    try {
      username = normalizeUsername(b.username);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid username.' });
    }

    if (!displayName || !email || !email.includes('@')) {
      return res.status(400).json({ error: 'Owner full name and a valid email address are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const passwordHash = await hashPassword(password);

    const ownerRow = await db.transaction(async (tx) => {
      // Lock check inside transaction so two concurrent setup requests cannot both claim Owner
      const existingConfiguredOwner = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'OWNER'), sql`${users.passwordHash} IS NOT NULL AND ${users.passwordHash} <> ''`))
        .limit(1);

      if (existingConfiguredOwner.length > 0) {
        return null;
      }

      if (username) {
        const dupUser = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.username}) = ${username}`)
          .limit(1);
        if (dupUser.length > 0) {
          throw new Error('DUPLICATE_USERNAME');
        }
      }

      const existingByEmail = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (existingByEmail.length > 0) {
        const [updated] = await tx
          .update(users)
          .set({
            displayName,
            email,
            username: username ?? existingByEmail[0].username,
            passwordHash,
            mustChangePassword: false,
            role: 'OWNER',
            isActive: true,
          })
          .where(eq(users.id, existingByEmail[0].id))
          .returning();
        return updated;
      }

      const [created] = await tx
        .insert(users)
        .values({
          uid: `cred_owner_${crypto.randomBytes(12).toString('hex')}`,
          email,
          username,
          passwordHash,
          mustChangePassword: false,
          displayName,
          role: 'OWNER',
          isActive: true,
        })
        .returning();
      return created;
    });

    if (!ownerRow) {
      return res.status(409).json({
        error: 'Owner credentials have already been configured. Please sign in with your password.',
      });
    }

    const token = await createSessionToken(ownerRow.id);
    return res.status(201).json({ token, user: sanitizeUser(ownerRow) });
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_USERNAME') {
      return res.status(409).json({ error: 'That username is already in use.' });
    }
    console.error('Owner setup failed:', error);
    return res.status(500).json({ error: 'Unable to complete owner account setup.' });
  }
});

// Credential Sign-In for Owner, Manager & Staff (No Google Sign-In required)
app.post('/api/auth/login', rateLimit(10), async (req, res) => {
  try {
    await ensureSeeded();
    const b = req.body || {};
    const identifier = String(b.identifier || '').trim().toLowerCase();
    const password = String(b.password || '');
    const portal = b.portal === 'admin' ? 'admin' : 'staff';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/username and password are required.' });
    }

    // 1. Check optional server-side environment secret override for Restaurant Owner
    const envEmail = process.env.OWNER_ADMIN_EMAIL?.trim().toLowerCase() || '';
    const envPassword = process.env.OWNER_ADMIN_PASSWORD?.trim() || '';
    if (
      envEmail &&
      envPassword &&
      timingSafeStringEqual(identifier, envEmail) &&
      timingSafeStringEqual(password, envPassword)
    ) {
      let [ownerRow] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${envEmail}`)
        .limit(1);

      if (!ownerRow) {
        [ownerRow] = await db
          .insert(users)
          .values({
            uid: `env_owner_${crypto.randomBytes(12).toString('hex')}`,
            email: envEmail,
            displayName: 'Restaurant Owner',
            role: 'OWNER',
            isActive: true,
          })
          .returning();
      } else if (ownerRow.role !== 'OWNER' || !ownerRow.isActive) {
        [ownerRow] = await db
          .update(users)
          .set({ role: 'OWNER', isActive: true })
          .where(eq(users.id, ownerRow.id))
          .returning();
      }

      const token = await createSessionToken(ownerRow.id);
      return res.json({ token, user: sanitizeUser(ownerRow) });
    }

    // 2. Look up user by email or username in PostgreSQL
    const matched = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${identifier} OR lower(${users.username}) = ${identifier}`)
      .limit(1);

    if (matched.length === 0 || !matched[0].passwordHash) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }

    const userRow = matched[0];
    const valid = await verifyPassword(password, userRow.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }

    if (!userRow.isActive) {
      return res.status(403).json({
        error: 'Your account has been suspended. Please contact the Restaurant Owner.',
      });
    }

    if (portal === 'admin' && !['OWNER', 'MANAGER'].includes(userRow.role)) {
      return res.status(403).json({
        error: 'This account is assigned to the Staff Portal. Please sign in via the Staff Dashboard.',
      });
    }

    if (
      portal === 'staff' &&
      !['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER'].includes(userRow.role)
    ) {
      return res.status(403).json({
        error: 'Staff permissions are required to access this portal.',
      });
    }

    const token = await createSessionToken(userRow.id);
    return res.json({ token, user: sanitizeUser(userRow) });
  } catch (error) {
    console.error('Credential login failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token.startsWith(SESSION_TOKEN_PREFIX)) {
        await revokeSessionToken(token);
      }
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    return res.json({ success: true });
  }
});

app.patch('/api/auth/change-password', requireAuth, rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const curPwd = String(currentPassword || '');
    const nextPwd = String(newPassword || '');

    if (!curPwd || nextPwd.length < 8) {
      return res.status(400).json({
        error: 'Current password and a new password of at least 8 characters are required.',
      });
    }

    const [rawUser] = await db.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
    if (!rawUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    let currentValid = await verifyPassword(curPwd, rawUser.passwordHash);
    if (
      !currentValid &&
      !rawUser.passwordHash &&
      rawUser.role === 'OWNER' &&
      process.env.OWNER_ADMIN_PASSWORD?.trim()
    ) {
      currentValid = timingSafeStringEqual(curPwd, process.env.OWNER_ADMIN_PASSWORD.trim());
    }

    if (!currentValid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const nextHash = await hashPassword(nextPwd);
    const [updated] = await db
      .update(users)
      .set({ passwordHash: nextHash, mustChangePassword: false })
      .where(eq(users.id, rawUser.id))
      .returning();

    // Revoke all previous sessions and issue a fresh session token
    await revokeAllUserSessions(rawUser.id);
    const freshToken = await createSessionToken(rawUser.id);

    return res.json({
      success: true,
      token: freshToken,
      user: sanitizeUser(updated),
    });
  } catch (error) {
    console.error('Change password failed:', error);
    return res.status(500).json({ error: 'Unable to update password.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const myOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.customerUserId, req.dbUser!.id))
      .orderBy(desc(orders.createdAt))
      .limit(20);

    res.json({ user: req.dbUser, recentOrders: myOrders });
  } catch (error) {
    console.error('Auth me failed:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.post('/api/auth/favorites/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const current = req.dbUser!.favoriteItemIds || [];
    const next = current.includes(itemId) ? current.filter((id) => id !== itemId) : [...current, itemId];
    const [updated] = await db
      .update(users)
      .set({ favoriteItemIds: next })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ favoriteItemIds: updated.favoriteItemIds });
  } catch (error) {
    console.error('Favorite toggle error:', error);
    res.status(500).json({ error: 'Unable to update favorites.' });
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const updates: Record<string, unknown> = {};
    if (b.displayName !== undefined) {
      const cleaned = String(b.displayName).trim().slice(0, 80);
      if (!cleaned) {
        return res.status(400).json({ error: 'Display name cannot be empty.' });
      }
      updates.displayName = cleaned;
    }
    if (b.phone !== undefined) {
      updates.phone = String(b.phone).trim().slice(0, 24);
    }
    if (b.assignedSection !== undefined && req.dbUser!.role !== 'CUSTOMER') {
      updates.assignedSection = String(b.assignedSection).trim().slice(0, 60);
    }
    if (Object.keys(updates).length === 0) {
      return res.json({ user: req.dbUser });
    }
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Update own profile error:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

// ==================== PROTECTED OPERATIONS & ADMIN ROUTES ====================

const ALL_STAFF_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER'];
const STAFF_ROLES: UserRole[] = ALL_STAFF_ROLES;
const MANAGEMENT_ROLES: UserRole[] = ['OWNER', 'MANAGER'];
const ORDER_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'CASHIER'];
const BILLING_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'CASHIER'];
const FLOOR_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'WAITER', 'CASHIER'];
const KITCHEN_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'CHEF'];
const INVENTORY_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'CHEF', 'INVENTORY_STAFF'];
const INVENTORY_WRITE_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'INVENTORY_STAFF'];

// Dedicated Staff Operational Summary (strictly non-financial)
app.get('/api/staff/summary', requireAuth, requireRoles(ALL_STAFF_ROLES), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const todayStr = new Date().toISOString().slice(0, 10);
    const [allOrders, allTables, openRequests, allReservations, allIngredients, myShifts] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)).limit(120),
      db.select().from(diningTables),
      db.select().from(serviceRequests).where(eq(serviceRequests.status, 'OPEN')),
      db.select().from(reservations).where(eq(reservations.reservationDate, todayStr)),
      db.select().from(ingredients),
      db
        .select()
        .from(staffSchedules)
        .where(eq(staffSchedules.userId, req.dbUser!.id))
        .orderBy(desc(staffSchedules.shiftDate))
        .limit(10),
    ]);

    const activeOrders = allOrders.filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
    const lowStockItems = allIngredients
      .filter((i) => Number(i.currentStock) <= Number(i.reorderLevel))
      .map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        currentStock: Number(i.currentStock),
        reorderLevel: Number(i.reorderLevel),
        unit: i.unit,
      }));

    res.json({
      role: req.dbUser!.role,
      counts: {
        newOrders: activeOrders.filter((o) => o.status === 'NEW').length,
        preparingOrders: activeOrders.filter((o) => o.status === 'ACCEPTED' || o.status === 'PREPARING').length,
        readyOrders: activeOrders.filter((o) => o.status === 'READY').length,
        myAssignedOrders: activeOrders.filter((o) => o.assignedStaffId === req.dbUser!.id).length,
        openServiceRequests: openRequests.length,
        todayReservations: allReservations.filter((r) => r.status !== 'CANCELLED').length,
        availableTables: allTables.filter((t) => t.status === 'AVAILABLE').length,
        occupiedTables: allTables.filter((t) => t.status !== 'AVAILABLE' && t.status !== 'CLEANING').length,
        totalTables: allTables.length,
        lowStockCount: lowStockItems.length,
      },
      lowStockItems,
      myShifts,
    });
  } catch (error) {
    console.error('Staff summary failed:', error);
    res.status(500).json({ error: 'Unable to load staff workspace summary.' });
  }
});

// Staff Menu Availability Toggle (availability only — prices remain Owner/Manager only)
app.patch(
  '/api/staff/menu/:id/availability',
  requireAuth,
  requireRoles(ALL_STAFF_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid menu item ID.' });
      }
      const isAvailable = Boolean(req.body?.isAvailable);
      const [updated] = await db
        .update(menuItems)
        .set({ isAvailable, updatedAt: new Date() })
        .where(eq(menuItems.id, id))
        .returning();
      if (!updated) {
        return res.status(404).json({ error: 'Menu item not found.' });
      }
      await logAudit(req, 'STAFF_TOGGLE_MENU_AVAILABILITY', 'menu_item', String(id), {
        name: updated.name,
        isAvailable,
      });
      res.json({ item: updated });
    } catch (error) {
      console.error('Staff toggle menu availability error:', error);
      res.status(500).json({ error: 'Unable to update item availability.' });
    }
  }
);

// Staff Report Low Stock Alert (for Kitchen/Waiter/Inventory staff)
app.post(
  '/api/staff/inventory/report-low-stock',
  requireAuth,
  requireRoles(ALL_STAFF_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const ingredientId = Number(req.body?.ingredientId);
      const notes = String(req.body?.notes || '').trim().slice(0, 300);
      const estimatedRemaining =
        req.body?.estimatedRemaining !== undefined && req.body?.estimatedRemaining !== ''
          ? Number(req.body.estimatedRemaining)
          : null;

      if (!Number.isInteger(ingredientId) || ingredientId <= 0) {
        return res.status(400).json({ error: 'Please select a valid ingredient.' });
      }
      const [ing] = await db.select().from(ingredients).where(eq(ingredients.id, ingredientId)).limit(1);
      if (!ing) {
        return res.status(404).json({ error: 'Ingredient not found.' });
      }

      await logAudit(req, 'STAFF_REPORT_LOW_STOCK', 'ingredient', String(ing.id), {
        ingredientName: ing.name,
        currentStock: Number(ing.currentStock),
        reorderLevel: Number(ing.reorderLevel),
        estimatedRemaining,
        notes,
        reportedBy: req.dbUser!.displayName,
      });

      broadcastEvent('inventory:alert', {
        reportedBy: req.dbUser!.displayName,
        items: [
          {
            id: ing.id,
            name: ing.name,
            currentStock: estimatedRemaining ?? Number(ing.currentStock),
            reorderLevel: Number(ing.reorderLevel),
            unit: ing.unit,
            notes,
          },
        ],
      });

      res.status(201).json({
        success: true,
        report: {
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          notes,
          reportedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Report low stock failed:', error);
      res.status(500).json({ error: 'Unable to submit low-stock report.' });
    }
  }
);

// Update Restaurant Business Info & Owner Verification Flags (OWNER ONLY)
app.put(
  '/api/admin/restaurant',
  requireAuth,
  requireRoles(['OWNER']),
  async (req: AuthRequest, res) => {
    try {
      const current = await getRestaurantRow();
      const body = req.body || {};

      const [updated] = await db
        .update(restaurants)
        .set({
          name: body.name ?? current.name,
          tagline: body.tagline ?? current.tagline,
          cuisineSummary: body.cuisineSummary ?? current.cuisineSummary,
          dietaryType: body.dietaryType ?? current.dietaryType,
          address: body.address ?? current.address,
          city: body.city ?? current.city,
          state: body.state ?? current.state,
          postalCode: body.postalCode ?? current.postalCode,
          phone: body.phone ?? current.phone,
          whatsappNumber: body.whatsappNumber ?? current.whatsappNumber,
          whatsappEnabled: body.whatsappEnabled ?? current.whatsappEnabled,
          latitude: body.latitude !== undefined ? String(body.latitude) : current.latitude,
          longitude: body.longitude !== undefined ? String(body.longitude) : current.longitude,
          openingTime: body.openingTime ?? current.openingTime,
          closingTime: body.closingTime ?? current.closingTime,
          costForTwo: body.costForTwo !== undefined ? Number(body.costForTwo) : current.costForTwo,
          gstNumber: body.gstNumber ?? current.gstNumber,
          gstRatePercent:
            body.gstRatePercent !== undefined ? String(body.gstRatePercent) : current.gstRatePercent,
          serviceChargePercent:
            body.serviceChargePercent !== undefined
              ? String(body.serviceChargePercent)
              : current.serviceChargePercent,
          defaultPrepTimeMins:
            body.defaultPrepTimeMins !== undefined
              ? Number(body.defaultPrepTimeMins)
              : current.defaultPrepTimeMins,
          logoUrl: body.logoUrl !== undefined ? sanitizeImageUrl(body.logoUrl) : current.logoUrl,
          storyContent: body.storyContent ?? current.storyContent,
          verificationFlags: body.verificationFlags
            ? { ...current.verificationFlags, ...body.verificationFlags }
            : current.verificationFlags,
          publicListingSnapshot: body.publicListingSnapshot
            ? { ...current.publicListingSnapshot, ...body.publicListingSnapshot }
            : current.publicListingSnapshot,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, current.id))
        .returning();

      await logAudit(req, 'UPDATE_RESTAURANT_PROFILE', 'restaurant', String(current.id), {
        verificationFlags: updated.verificationFlags,
      });

      res.json({ restaurant: updated });
    } catch (error) {
      console.error('Update restaurant failed:', error);
      res.status(500).json({ error: 'Unable to update business profile.' });
    }
  }
);

// Tables + QR Codes Management
app.get('/api/admin/tables', requireAuth, requireRoles(STAFF_ROLES), async (req, res) => {
  try {
    await ensureSeeded();
    const baseUrl = getBaseUrl(req);
    const tablesList = await db.select().from(diningTables).orderBy(diningTables.tableNumber);
    const activeQrs = await db.select().from(qrCodes).where(eq(qrCodes.isActive, true));
    const activeSessions = await db
      .select()
      .from(tableSessions)
      .where(inArray(tableSessions.status, ['ACTIVE', 'BILL_REQUESTED']));

    const qrByTable = new Map(activeQrs.map((q) => [q.tableId, q]));
    const sessionByTable = new Map(activeSessions.map((s) => [s.tableId, s]));

    const enriched = await Promise.all(
      tablesList.map(async (t) => {
        const qr = qrByTable.get(t.id) || null;
        const orderUrl = qr ? `${baseUrl}/table/${qr.token}` : '';
        const qrDataUrl = orderUrl
          ? await QRCode.toDataURL(orderUrl, {
              width: 320,
              margin: 2,
              color: { dark: '#1A1714', light: '#FAF7F2' },
            })
          : '';
        return {
          ...t,
          qr,
          orderUrl,
          qrDataUrl,
          activeSession: sessionByTable.get(t.id) || null,
        };
      })
    );

    res.json({ tables: enriched });
  } catch (error) {
    console.error('Admin fetch tables error:', error);
    res.status(500).json({ error: 'Unable to load dining tables.' });
  }
});

app.post('/api/admin/tables', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const { tableNumber, label, section = 'Main Dining', capacity = 4 } = req.body || {};
    if (!tableNumber || !label) {
      return res.status(400).json({ error: 'Table number and label are required.' });
    }
    const [created] = await db
      .insert(diningTables)
      .values({
        tableNumber: String(tableNumber).trim().toUpperCase().slice(0, 12),
        label: String(label).trim().slice(0, 40),
        section: String(section).trim().slice(0, 40),
        capacity: Math.max(1, Math.min(20, Number(capacity) || 4)),
        status: 'AVAILABLE',
      })
      .returning();

    const [qr] = await db
      .insert(qrCodes)
      .values({
        tableId: created.id,
        token: generateSecureQrToken(),
        isActive: true,
      })
      .returning();

    await logAudit(req, 'CREATE_TABLE', 'dining_table', String(created.id), { tableNumber: created.tableNumber });
    broadcastEvent('table:updated', { tableId: created.id, status: created.status });

    res.status(201).json({ table: created, qr });
  } catch (error) {
    console.error('Create table failed:', error);
    res.status(500).json({ error: 'Unable to create table. Table number may already exist.' });
  }
});

app.patch('/api/admin/tables/:id', requireAuth, requireRoles(FLOOR_ROLES), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, section, capacity, label, isActive } = req.body || {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (status) updates.status = String(status);
    if (section) updates.section = String(section);
    if (capacity !== undefined) updates.capacity = Number(capacity);
    if (label) updates.label = String(label);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    const [updated] = await db.update(diningTables).set(updates).where(eq(diningTables.id, id)).returning();
    if (!updated) {
      return res.status(404).json({ error: 'Table not found.' });
    }
    broadcastEvent('table:updated', { tableId: updated.id, status: updated.status });
    res.json({ table: updated });
  } catch (error) {
    console.error('Update table failed:', error);
    res.status(500).json({ error: 'Unable to update table.' });
  }
});

// Regenerate & Revoke Table QR Code
app.post(
  '/api/admin/tables/:id/regenerate-qr',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const tableId = Number(req.params.id);
      const [table] = await db.select().from(diningTables).where(eq(diningTables.id, tableId)).limit(1);
      if (!table) {
        return res.status(404).json({ error: 'Table not found.' });
      }

      const newQr = await db.transaction(async (tx) => {
        await tx
          .update(qrCodes)
          .set({ isActive: false, revokedAt: new Date() })
          .where(and(eq(qrCodes.tableId, tableId), eq(qrCodes.isActive, true)));

        const [inserted] = await tx
          .insert(qrCodes)
          .values({
            tableId,
            token: generateSecureQrToken(),
            isActive: true,
          })
          .returning();
        return inserted;
      });

      const orderUrl = `${getBaseUrl(req)}/table/${newQr.token}`;
      const qrDataUrl = await QRCode.toDataURL(orderUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#1A1714', light: '#FAF7F2' },
      });

      await logAudit(req, 'REGENERATE_QR', 'dining_table', String(tableId), { newQrId: newQr.id });
      res.json({ qr: newQr, orderUrl, qrDataUrl });
    } catch (error) {
      console.error('Regenerate QR failed:', error);
      res.status(500).json({ error: 'Unable to regenerate QR code.' });
    }
  }
);

app.post(
  '/api/admin/tables/:id/revoke-qr',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const tableId = Number(req.params.id);
      await db
        .update(qrCodes)
        .set({ isActive: false, revokedAt: new Date() })
        .where(and(eq(qrCodes.tableId, tableId), eq(qrCodes.isActive, true)));
      await logAudit(req, 'REVOKE_QR', 'dining_table', String(tableId));
      res.json({ success: true });
    } catch (error) {
      console.error('Revoke QR failed:', error);
      res.status(500).json({ error: 'Unable to deactivate QR code.' });
    }
  }
);

// Menu Category CRUD (Management)
app.post('/api/admin/menu/categories', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 60);
    if (!name) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const slug =
      String(b.slug || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    const [created] = await db
      .insert(menuCategories)
      .values({
        name,
        nameKn: String(b.nameKn || name).trim().slice(0, 80),
        nameHi: String(b.nameHi || name).trim().slice(0, 80),
        slug,
        kitchenStation: String(b.kitchenStation || 'TANDOOR_NORTH').trim().slice(0, 40),
        sortOrder: Number(b.sortOrder) || 99,
        isActive: b.isActive !== false,
      })
      .returning();
    await logAudit(req, 'CREATE_MENU_CATEGORY', 'menu_category', String(created.id), { name: created.name });
    res.status(201).json({ category: created });
  } catch (error) {
    console.error('Create category failed:', error);
    res.status(500).json({ error: 'Unable to create menu category. Slug may already exist.' });
  }
});

app.patch('/api/admin/menu/categories/:id', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = String(b.name).trim().slice(0, 60);
    if (b.nameKn !== undefined) updates.nameKn = String(b.nameKn).trim().slice(0, 80);
    if (b.nameHi !== undefined) updates.nameHi = String(b.nameHi).trim().slice(0, 80);
    if (b.kitchenStation !== undefined) updates.kitchenStation = String(b.kitchenStation).trim().slice(0, 40);
    if (b.sortOrder !== undefined) updates.sortOrder = Number(b.sortOrder);
    if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);
    const [updated] = await db.update(menuCategories).set(updates).where(eq(menuCategories.id, id)).returning();
    if (!updated) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    await logAudit(req, 'UPDATE_MENU_CATEGORY', 'menu_category', String(id), updates);
    res.json({ category: updated });
  } catch (error) {
    console.error('Update category failed:', error);
    res.status(500).json({ error: 'Unable to update menu category.' });
  }
});

app.delete('/api/admin/menu/categories/:id', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existingItems = await db.select().from(menuItems).where(eq(menuItems.categoryId, id));
    if (existingItems.length > 0) {
      return res.status(400).json({
        error: `Cannot delete category while ${existingItems.length} menu item(s) belong to it. Move or delete those dishes first.`,
      });
    }
    const [deleted] = await db.delete(menuCategories).where(eq(menuCategories.id, id)).returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    await logAudit(req, 'DELETE_MENU_CATEGORY', 'menu_category', String(id), { name: deleted.name });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Delete category failed:', error);
    res.status(500).json({ error: 'Unable to delete category.' });
  }
});

// Menu Management (Owner/Manager Approval, Price Edit, Availability, Create, Delete)
app.post('/api/admin/menu/items', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    if (!b.categoryId || !b.name || b.price === undefined) {
      return res.status(400).json({ error: 'Category, name, and price are required.' });
    }
    const [created] = await db
      .insert(menuItems)
      .values({
        categoryId: Number(b.categoryId),
        name: String(b.name).trim(),
        nameKn: String(b.nameKn || '').trim(),
        nameHi: String(b.nameHi || '').trim(),
        description: String(b.description || '').trim(),
        price: Number(b.price).toFixed(2),
        spiceLevel: String(b.spiceLevel || 'MEDIUM'),
        prepTimeMins: Number(b.prepTimeMins) || 15,
        kitchenStation: String(b.kitchenStation || 'TANDOOR_NORTH'),
        portionSize: String(b.portionSize || 'Regular'),
        allergens: String(b.allergens || ''),
        isAvailable: b.isAvailable !== false,
        isRecommended: Boolean(b.isRecommended),
        isBestseller: Boolean(b.isBestseller),
        isOwnerApproved: true,
        imageUrl: sanitizeImageUrl(b.imageUrl),
      })
      .returning();
    await logAudit(req, 'CREATE_MENU_ITEM', 'menu_item', String(created.id), { name: created.name });
    res.status(201).json({ item: created });
  } catch (error) {
    console.error('Create menu item failed:', error);
    res.status(500).json({ error: 'Unable to create menu item.' });
  }
});

app.patch('/api/admin/menu/items/:id', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (b.categoryId !== undefined) updates.categoryId = Number(b.categoryId);
    if (b.name !== undefined) updates.name = String(b.name).trim();
    if (b.nameKn !== undefined) updates.nameKn = String(b.nameKn).trim();
    if (b.nameHi !== undefined) updates.nameHi = String(b.nameHi).trim();
    if (b.description !== undefined) updates.description = String(b.description).trim();
    if (b.price !== undefined) updates.price = Number(b.price).toFixed(2);
    if (b.isAvailable !== undefined) updates.isAvailable = Boolean(b.isAvailable);
    if (b.isRecommended !== undefined) updates.isRecommended = Boolean(b.isRecommended);
    if (b.isBestseller !== undefined) updates.isBestseller = Boolean(b.isBestseller);
    if (b.isOwnerApproved !== undefined) updates.isOwnerApproved = Boolean(b.isOwnerApproved);
    if (b.spiceLevel !== undefined) updates.spiceLevel = String(b.spiceLevel);
    if (b.prepTimeMins !== undefined) updates.prepTimeMins = Number(b.prepTimeMins);
    if (b.kitchenStation !== undefined) updates.kitchenStation = String(b.kitchenStation);
    if (b.portionSize !== undefined) updates.portionSize = String(b.portionSize);
    if (b.allergens !== undefined) updates.allergens = String(b.allergens);
    if (b.imageUrl !== undefined) updates.imageUrl = sanitizeImageUrl(b.imageUrl);

    const [updated] = await db.update(menuItems).set(updates).where(eq(menuItems.id, id)).returning();
    if (!updated) {
      return res.status(404).json({ error: 'Menu item not found.' });
    }
    await logAudit(req, 'UPDATE_MENU_ITEM', 'menu_item', String(id), { name: updated.name });
    res.json({ item: updated });
  } catch (error) {
    console.error('Update menu item failed:', error);
    res.status(500).json({ error: 'Unable to update menu item.' });
  }
});

app.delete('/api/admin/menu/items/:id', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(menuItems).where(eq(menuItems.id, id)).returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Menu item not found.' });
    }
    await logAudit(req, 'DELETE_MENU_ITEM', 'menu_item', String(id), { name: deleted.name });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Delete menu item failed:', error);
    res.status(500).json({ error: 'Unable to delete menu item.' });
  }
});

app.post(
  '/api/admin/menu/approve-all',
  requireAuth,
  requireRoles(['OWNER']),
  async (req: AuthRequest, res) => {
    try {
      await db.update(menuItems).set({ isOwnerApproved: true, updatedAt: new Date() });
      const current = await getRestaurantRow();
      await db
        .update(restaurants)
        .set({
          verificationFlags: { ...current.verificationFlags, menuPrices: true },
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, current.id));
      await logAudit(req, 'APPROVE_ALL_MENU_ITEMS', 'menu', 'all');
      res.json({ success: true });
    } catch (error) {
      console.error('Approve all menu error:', error);
      res.status(500).json({ error: 'Unable to approve menu items.' });
    }
  }
);

// Orders & Kitchen Display System (KDS)
app.get('/api/admin/orders', requireAuth, requireRoles(ORDER_ROLES), async (req, res) => {
  try {
    await ensureSeeded();
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const allOrders = statusFilter
      ? await db.select().from(orders).where(eq(orders.status, statusFilter)).orderBy(desc(orders.createdAt)).limit(150)
      : await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(150);

    const ids = allOrders.map((o) => o.id);
    const [items, tablesList, allUsers, allPayments] = await Promise.all([
      ids.length > 0 ? db.select().from(orderItems).where(inArray(orderItems.orderId, ids)) : Promise.resolve([]),
      db.select().from(diningTables),
      db.select({ id: users.id, displayName: users.displayName, role: users.role }).from(users),
      db.select().from(payments).orderBy(desc(payments.paidAt)).limit(300),
    ]);

    const tableMap = new Map(tablesList.map((t) => [t.id, t]));
    const userMap = new Map(allUsers.map((u) => [u.id, u]));

    const resolvePaymentStatus = (o: typeof allOrders[number]): string => {
      const linked = allPayments.filter(
        (p) => p.orderId === o.id || (o.sessionId && p.sessionId === o.sessionId)
      );
      if (linked.some((p) => p.status === 'VERIFIED')) return 'VERIFIED';
      if (linked.some((p) => p.status === 'DEMO_PAID')) return 'DEMO_PAID';
      if (linked.some((p) => p.status === 'REFUNDED')) return 'REFUNDED';
      if (linked.some((p) => p.status === 'DEMO_FAILED')) return 'DEMO_FAILED';
      return 'UNPAID';
    };

    res.json({
      orders: allOrders.map((o) => ({
        ...o,
        tableLabel: o.tableId ? tableMap.get(o.tableId)?.label || 'Table' : 'Takeaway',
        tableSection: o.tableId ? tableMap.get(o.tableId)?.section || '' : 'Counter',
        assignedStaffName: o.assignedStaffId ? userMap.get(o.assignedStaffId)?.displayName || null : null,
        paymentStatus: resolvePaymentStatus(o),
        items: items.filter((i) => i.orderId === o.id),
      })),
    });
  } catch (error) {
    console.error('Admin orders fetch failed:', error);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

app.patch(
  '/api/admin/orders/:id/status',
  requireAuth,
  requireRoles([...KITCHEN_ROLES, 'WAITER']),
  async (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const nextStatus = String(req.body?.status || '').toUpperCase();
      const rejectionReason =
        req.body?.rejectionReason !== undefined ? String(req.body.rejectionReason).trim().slice(0, 240) : undefined;
      const assignedStaffId =
        req.body?.assignedStaffId !== undefined
          ? req.body.assignedStaffId
            ? Number(req.body.assignedStaffId)
            : null
          : undefined;
      const valid = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
      if (!valid.includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid order status.' });
      }

      const [existing] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      const lowStockTriggered: Array<{ name: string; currentStock: number; reorderLevel: number; unit: string }> = [];

      const updatedOrder = await db.transaction(async (tx) => {
        let shouldDeductInventory =
          !existing.inventoryDeducted && (nextStatus === 'READY' || nextStatus === 'SERVED');

        if (shouldDeductInventory) {
          const lines = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
          for (const line of lines) {
            if (!line.menuItemId) continue;
            const itemRecipes = await tx
              .select()
              .from(recipes)
              .where(eq(recipes.menuItemId, line.menuItemId));

            for (const rec of itemRecipes) {
              const deductQty = Number(rec.quantityRequired) * line.quantity;
              const [ing] = await tx
                .select()
                .from(ingredients)
                .where(eq(ingredients.id, rec.ingredientId))
                .limit(1);
              if (!ing) continue;

              const newStock = Math.max(0, Number(ing.currentStock) - deductQty);
              await tx
                .update(ingredients)
                .set({ currentStock: newStock.toFixed(3), updatedAt: new Date() })
                .where(eq(ingredients.id, ing.id));

              await tx.insert(inventoryTransactions).values({
                ingredientId: ing.id,
                type: 'CONSUMPTION',
                quantityDelta: (-deductQty).toFixed(3),
                unitCost: ing.unitCost,
                referenceOrderId: orderId,
                notes: `Auto-deducted for ${existing.orderNumber} (${line.quantity}x ${line.itemName})`,
                createdByUserId: req.dbUser?.id ?? null,
              });

              if (newStock <= Number(ing.reorderLevel)) {
                lowStockTriggered.push({
                  name: ing.name,
                  currentStock: newStock,
                  reorderLevel: Number(ing.reorderLevel),
                  unit: ing.unit,
                });
              }
            }
          }
        }

        const orderUpdates: Record<string, unknown> = {
          status: nextStatus,
          inventoryDeducted: existing.inventoryDeducted || shouldDeductInventory,
          updatedAt: new Date(),
        };
        if (rejectionReason !== undefined) orderUpdates.rejectionReason = rejectionReason;
        if (assignedStaffId !== undefined) {
          orderUpdates.assignedStaffId = assignedStaffId;
        } else if (nextStatus === 'ACCEPTED' && !existing.assignedStaffId) {
          orderUpdates.assignedStaffId = req.dbUser?.id ?? null;
        }

        const [ord] = await tx
          .update(orders)
          .set(orderUpdates)
          .where(eq(orders.id, orderId))
          .returning();

        await tx
          .update(orderItems)
          .set({ itemStatus: nextStatus })
          .where(eq(orderItems.orderId, orderId));

        if (existing.tableId) {
          let tableStatus: string | null = null;
          if (nextStatus === 'ACCEPTED' || nextStatus === 'PREPARING') tableStatus = 'PREPARING';
          if (nextStatus === 'SERVED') tableStatus = 'SERVED';
          if (tableStatus) {
            await tx
              .update(diningTables)
              .set({ status: tableStatus, updatedAt: new Date() })
              .where(eq(diningTables.id, existing.tableId));
          }
        }

        return ord;
      });

      await logAudit(req, 'UPDATE_ORDER_STATUS', 'order', String(orderId), {
        from: existing.status,
        to: nextStatus,
        rejectionReason: rejectionReason || undefined,
      });

      broadcastEvent('order:updated', updatedOrder);
      if (existing.tableId) {
        broadcastEvent('table:updated', { tableId: existing.tableId });
      }
      if (lowStockTriggered.length > 0) {
        broadcastEvent('inventory:alert', { items: lowStockTriggered });
      }

      res.json({ order: updatedOrder, lowStockAlerts: lowStockTriggered });
    } catch (error) {
      console.error('Update order status failed:', error);
      res.status(500).json({ error: 'Unable to update order status.' });
    }
  }
);

// Assign or Claim an Order
app.patch(
  '/api/admin/orders/:id/assign',
  requireAuth,
  requireRoles([...KITCHEN_ROLES, 'WAITER']),
  async (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const claimSelf = Boolean(req.body?.claimSelf);
      let targetStaffId: number | null = claimSelf
        ? req.dbUser!.id
        : req.body?.assignedStaffId
          ? Number(req.body.assignedStaffId)
          : null;

      // Non-management staff can only assign orders to themselves or unassign themselves
      if (!MANAGEMENT_ROLES.includes(req.dbUser!.role as UserRole) && targetStaffId !== null && targetStaffId !== req.dbUser!.id) {
        return res.status(403).json({ error: 'Only Owner or Manager can assign orders to other staff members.' });
      }

      const [updated] = await db
        .update(orders)
        .set({ assignedStaffId: targetStaffId, updatedAt: new Date() })
        .where(eq(orders.id, orderId))
        .returning();
      if (!updated) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      await logAudit(req, 'ASSIGN_ORDER', 'order', String(orderId), { assignedStaffId: targetStaffId });
      broadcastEvent('order:updated', updated);
      res.json({ order: updated });
    } catch (error) {
      console.error('Assign order failed:', error);
      res.status(500).json({ error: 'Unable to assign order.' });
    }
  }
);

// Per-item Food Preparation Status Update (Kitchen & Service)
app.patch(
  '/api/admin/orders/:id/items/:itemId',
  requireAuth,
  requireRoles([...KITCHEN_ROLES, 'WAITER']),
  async (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      const itemStatus = String(req.body?.itemStatus || '').toUpperCase();
      const valid = ['NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
      if (!valid.includes(itemStatus)) {
        return res.status(400).json({ error: 'Invalid item preparation status.' });
      }
      const [updatedItem] = await db
        .update(orderItems)
        .set({ itemStatus })
        .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, orderId)))
        .returning();
      if (!updatedItem) {
        return res.status(404).json({ error: 'Order item not found.' });
      }

      // If all non-cancelled items are READY, reflect nicely on order if still PREPARING/ACCEPTED
      const siblingItems = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      const activeSiblings = siblingItems.filter((i) => i.itemStatus !== 'CANCELLED');
      if (activeSiblings.length > 0 && activeSiblings.every((i) => i.itemStatus === 'READY')) {
        await db
          .update(orders)
          .set({ status: 'READY', updatedAt: new Date() })
          .where(and(eq(orders.id, orderId), inArray(orders.status, ['NEW', 'ACCEPTED', 'PREPARING'])));
      } else if (itemStatus === 'PREPARING') {
        await db
          .update(orders)
          .set({ status: 'PREPARING', updatedAt: new Date() })
          .where(and(eq(orders.id, orderId), inArray(orders.status, ['NEW', 'ACCEPTED'])));
      }

      broadcastEvent('order:updated', { id: orderId, itemId, itemStatus });
      res.json({ item: updatedItem });
    } catch (error) {
      console.error('Update order item status failed:', error);
      res.status(500).json({ error: 'Unable to update item status.' });
    }
  }
);

// Waiter Service Requests Queue
app.get('/api/admin/service-requests', requireAuth, requireRoles(FLOOR_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db
      .select({
        request: serviceRequests,
        tableLabel: diningTables.label,
        section: diningTables.section,
      })
      .from(serviceRequests)
      .innerJoin(diningTables, eq(serviceRequests.tableId, diningTables.id))
      .orderBy(desc(serviceRequests.createdAt))
      .limit(60);

    res.json({
      requests: list.map((r) => ({
        ...r.request,
        tableLabel: r.tableLabel,
        section: r.section,
      })),
    });
  } catch (error) {
    console.error('Fetch service requests failed:', error);
    res.status(500).json({ error: 'Unable to load service requests.' });
  }
});

app.patch(
  '/api/admin/service-requests/:id',
  requireAuth,
  requireRoles(FLOOR_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = String(req.body?.status || 'COMPLETED').toUpperCase();
      const [updated] = await db
        .update(serviceRequests)
        .set({
          status,
          handledByUserId: req.dbUser!.id,
          completedAt: status === 'COMPLETED' ? new Date() : null,
        })
        .where(eq(serviceRequests.id, id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Service request not found.' });
      }
      broadcastEvent('service_request:updated', updated);
      res.json({ request: updated });
    } catch (error) {
      console.error('Update service request failed:', error);
      res.status(500).json({ error: 'Unable to update service request.' });
    }
  }
);

// Billing, Payments, Invoices & Refunds
app.get('/api/admin/billing', requireAuth, requireRoles(BILLING_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const activeSessions = await db
      .select({
        session: tableSessions,
        table: diningTables,
      })
      .from(tableSessions)
      .innerJoin(diningTables, eq(tableSessions.tableId, diningTables.id))
      .where(inArray(tableSessions.status, ['ACTIVE', 'BILL_REQUESTED']))
      .orderBy(desc(tableSessions.startedAt));

    const sessionIds = activeSessions.map((s) => s.session.id);
    const sessionOrders =
      sessionIds.length > 0
        ? await db
            .select()
            .from(orders)
            .where(and(inArray(orders.sessionId, sessionIds), ne(orders.status, 'CANCELLED')))
        : [];

    const ordIds = sessionOrders.map((o) => o.id);
    const lines = ordIds.length > 0 ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ordIds)) : [];

    const paymentHistory = await db.select().from(payments).orderBy(desc(payments.paidAt)).limit(50);

    const openBills = activeSessions.map(({ session, table }) => {
      const ords = sessionOrders.filter((o) => o.sessionId === session.id);
      const subtotal = ords.reduce((s, o) => s + Number(o.subtotal), 0);
      const gstAmount = ords.reduce((s, o) => s + Number(o.gstAmount), 0);
      const serviceCharge = ords.reduce((s, o) => s + Number(o.serviceCharge), 0);
      const discountAmount = ords.reduce((s, o) => s + Number(o.discountAmount), 0);
      const totalAmount = ords.reduce((s, o) => s + Number(o.totalAmount), 0);
      return {
        session,
        table,
        orders: ords.map((o) => ({ ...o, items: lines.filter((l) => l.orderId === o.id) })),
        totals: {
          subtotal: Number(subtotal.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          serviceCharge: Number(serviceCharge.toFixed(2)),
          discountAmount: Number(discountAmount.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
        },
      };
    });

    res.json({
      openBills,
      payments: paymentHistory,
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.ENABLE_LIVE_RAZORPAY_CHECKOUT === 'true'),
      demoModeEnabled: true,
    });
  } catch (error) {
    console.error('Billing fetch failed:', error);
    res.status(500).json({ error: 'Unable to load billing data.' });
  }
});

app.post(
  '/api/admin/payments/settle',
  requireAuth,
  requireRoles(BILLING_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const { sessionId, method = 'CASH', splitDetails = [], closeTableStatus = 'CLEANING' } = req.body || {};
      const validMethods = ['CASH', 'UPI', 'CARD', 'SPLIT'];
      if (!validMethods.includes(method)) {
        return res.status(400).json({ error: 'Invalid counter payment method.' });
      }
      const [session] = await db
        .select()
        .from(tableSessions)
        .where(eq(tableSessions.id, Number(sessionId)))
        .limit(1);
      if (!session) {
        return res.status(404).json({ error: 'Active table session not found.' });
      }

      const sessionOrders = await db
        .select()
        .from(orders)
        .where(and(eq(orders.sessionId, session.id), ne(orders.status, 'CANCELLED')));

      const totalAmount = sessionOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);
      if (totalAmount <= 0) {
        return res.status(400).json({ error: 'No billable orders found in this table session.' });
      }

      if (method === 'SPLIT') {
        const splitSum = Array.isArray(splitDetails)
          ? splitDetails.reduce((s: number, d: { amount?: number }) => s + Number(d.amount || 0), 0)
          : 0;
        if (Math.abs(splitSum - totalAmount) > 1) {
          return res.status(400).json({
            error: `Split payments (₹${splitSum.toFixed(2)}) must equal the bill total (₹${totalAmount.toFixed(2)}).`,
          });
        }
      }

      const payment = await db.transaction(async (tx) => {
        const [pay] = await tx
          .insert(payments)
          .values({
            invoiceNumber: generateInvoiceNumber(),
            orderId: sessionOrders[0]?.id ?? null,
            sessionId: session.id,
            method,
            amount: totalAmount.toFixed(2),
            status: 'VERIFIED',
            splitDetailsJson: method === 'SPLIT' ? splitDetails : [],
            cashierUserId: req.dbUser!.id,
          })
          .returning();

        await tx
          .update(tableSessions)
          .set({ status: 'PAID', closedAt: new Date() })
          .where(eq(tableSessions.id, session.id));

        await tx
          .update(diningTables)
          .set({
            status: closeTableStatus === 'AVAILABLE' ? 'AVAILABLE' : 'CLEANING',
            updatedAt: new Date(),
          })
          .where(eq(diningTables.id, session.tableId));

        // Award loyalty points (1 point per ₹20 spent) to linked user
        const customerId = sessionOrders.find((o) => o.customerUserId)?.customerUserId;
        if (customerId) {
          const earnedPoints = Math.floor(totalAmount / 20);
          if (earnedPoints > 0) {
            await tx
              .update(users)
              .set({ loyaltyPoints: sql`${users.loyaltyPoints} + ${earnedPoints}` })
              .where(eq(users.id, customerId));
          }
        }

        return pay;
      });

      await logAudit(req, 'SETTLE_PAYMENT', 'payment', String(payment.id), {
        invoiceNumber: payment.invoiceNumber,
        amount: payment.amount,
        method: payment.method,
      });

      broadcastEvent('table:updated', { tableId: session.tableId, status: closeTableStatus });
      res.status(201).json({ payment });
    } catch (error) {
      console.error('Payment settlement failed:', error);
      res.status(500).json({ error: 'Unable to settle bill.' });
    }
  }
);

app.post(
  '/api/admin/payments/:id/refund',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(payments)
        .set({ status: 'REFUNDED' })
        .where(eq(payments.id, id))
        .returning();
      if (!updated) {
        return res.status(404).json({ error: 'Payment record not found.' });
      }
      await logAudit(req, 'REFUND_PAYMENT', 'payment', String(id), { amount: updated.amount });
      res.json({ payment: updated });
    } catch (error) {
      console.error('Refund error:', error);
      res.status(500).json({ error: 'Unable to process refund.' });
    }
  }
);

// Real Razorpay Integration (Never simulates fake online payments)
app.post('/api/payments/razorpay/create-order', rateLimit(15), async (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret || process.env.ENABLE_LIVE_RAZORPAY_CHECKOUT !== 'true') {
    return res.status(503).json({
      code: 'GATEWAY_NOT_CONFIGURED',
      error:
        'Live online payment via Razorpay is not yet activated. The restaurant owner must configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment secrets. You may request the bill and settle via UPI, Card, or Cash at your table.',
    });
  }
  try {
    const { sessionId } = req.body || {};
    const normalizedSessionId = Number(sessionId);
    if (!Number.isInteger(normalizedSessionId) || normalizedSessionId <= 0) {
      return res.status(400).json({ error: 'A valid table session is required.' });
    }
    const [session] = await db
      .select()
      .from(tableSessions)
      .where(eq(tableSessions.id, normalizedSessionId))
      .limit(1);
    if (!session || session.status === 'PAID' || session.status === 'CLOSED') {
      return res.status(400).json({ error: 'This table session is not payable.' });
    }

    const sessionOrders = await db
      .select()
      .from(orders)
      .where(and(eq(orders.sessionId, normalizedSessionId), ne(orders.status, 'CANCELLED')));
    const totalAmount = sessionOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
    if (totalAmount <= 0) {
      return res.status(400).json({ error: 'No payable balance found for this session.' });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(totalAmount * 100),
        currency: 'INR',
        receipt: `sess_${normalizedSessionId}_${Date.now()}`,
      }),
    });
    if (!rzpRes.ok) {
      return res.status(502).json({ error: 'Razorpay gateway rejected order creation.' });
    }
    const rzpOrder = await rzpRes.json();
    await db.insert(payments).values({
      invoiceNumber: generateInvoiceNumber(),
      orderId: sessionOrders[0]?.id ?? null,
      sessionId: normalizedSessionId,
      method: 'RAZORPAY',
      amount: totalAmount.toFixed(2),
      status: 'PENDING',
      gatewayOrderId: String(rzpOrder.id),
    });
    res.json({ keyId, order: rzpOrder });
  } catch (error) {
    console.error('Razorpay create order error:', error);
    res.status(500).json({ error: 'Unable to initiate Razorpay payment.' });
  }
});

app.post('/api/payments/razorpay/verify', rateLimit(20), async (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return res.status(503).json({
      code: 'GATEWAY_NOT_CONFIGURED',
      error: 'Razorpay credentials are not configured.',
    });
  }
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, sessionId } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !sessionId) {
      return res.status(400).json({ error: 'Missing payment verification parameters.' });
    }

    const orderId = String(razorpay_order_id);
    const paymentId = String(razorpay_payment_id);
    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(String(razorpay_signature));
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    const normalizedSessionId = Number(sessionId);
    const [pendingPayment] = await db
      .select()
      .from(payments)
      .where(and(
        eq(payments.gatewayOrderId, orderId),
        eq(payments.sessionId, normalizedSessionId),
        eq(payments.method, 'RAZORPAY')
      ))
      .limit(1);

    if (!pendingPayment) {
      return res.status(400).json({ error: 'Payment order does not match this table session.' });
    }
    if (pendingPayment.status === 'VERIFIED') {
      if (pendingPayment.gatewayPaymentId === paymentId) {
        return res.json({ verified: true, alreadyProcessed: true, payment: pendingPayment });
      }
      return res.status(409).json({ error: 'This payment order has already been used.' });
    }
    if (pendingPayment.status !== 'PENDING') {
      return res.status(409).json({ error: 'This payment order is no longer payable.' });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const gatewayResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!gatewayResponse.ok) {
      return res.status(502).json({ error: 'Unable to confirm payment status with Razorpay.' });
    }
    const gatewayPayment = await gatewayResponse.json();
    const expectedAmount = Math.round(Number(pendingPayment.amount) * 100);
    if (
      gatewayPayment.order_id !== orderId ||
      Number(gatewayPayment.amount) !== expectedAmount ||
      gatewayPayment.currency !== 'INR' ||
      gatewayPayment.status !== 'captured'
    ) {
      return res.status(400).json({ error: 'Razorpay payment is not captured for the expected order and amount.' });
    }

    const [session] = await db
      .select()
      .from(tableSessions)
      .where(eq(tableSessions.id, normalizedSessionId))
      .limit(1);
    if (!session || session.status === 'PAID' || session.status === 'CLOSED') {
      return res.status(409).json({ error: 'This table session is already closed or paid.' });
    }
    const currentSessionOrders = await db
      .select()
      .from(orders)
      .where(and(eq(orders.sessionId, normalizedSessionId), ne(orders.status, 'CANCELLED')));
    const currentTotalPaise = Math.round(
      currentSessionOrders.reduce((sum, order) => sum + Number(order.totalAmount), 0) * 100
    );
    if (currentTotalPaise !== expectedAmount) {
      return res.status(409).json({ error: 'The table bill changed after checkout started. Create a new payment order.' });
    }

    const updatedPayment = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from table_sessions where id = ${session.id} for update`);
      const [lockedSession] = await tx
        .select()
        .from(tableSessions)
        .where(eq(tableSessions.id, session.id))
        .limit(1);
      if (!lockedSession || lockedSession.status === 'PAID' || lockedSession.status === 'CLOSED') {
        throw new Error('This table session has already been paid or closed.');
      }

      const [updated] = await tx
        .update(payments)
        .set({
          status: 'VERIFIED',
          gatewayPaymentId: paymentId,
          gatewaySignature: String(razorpay_signature),
          paidAt: new Date(),
        })
        .where(and(eq(payments.id, pendingPayment.id), eq(payments.status, 'PENDING')))
        .returning();
      if (!updated) {
        throw new Error('Payment order has already been processed.');
      }
      await tx
        .update(tableSessions)
        .set({ status: 'PAID', closedAt: new Date() })
        .where(and(eq(tableSessions.id, session.id), ne(tableSessions.status, 'PAID')));
      await tx
        .update(payments)
        .set({ status: 'FAILED' })
        .where(and(
          eq(payments.sessionId, session.id),
          eq(payments.method, 'RAZORPAY'),
          eq(payments.status, 'PENDING'),
          ne(payments.id, pendingPayment.id)
        ));
      await tx
        .update(diningTables)
        .set({ status: 'CLEANING', updatedAt: new Date() })
        .where(eq(diningTables.id, session.tableId));
      return updated;
    });

    broadcastEvent('table:updated', { tableId: session.tableId, status: 'CLEANING' });
    res.json({ verified: true, payment: updatedPayment });
  } catch (error) {
    console.error('Razorpay verify failed:', error);
    res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

// ==================== ISOLATED DEMO PAYMENT MODE (SANDBOX ONLY) ====================
// Strictly separate from live Razorpay routes above so live credentials can be plugged in later.

app.get('/api/payments/config', (_req, res) => {
  const liveRazorpayConfigured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.ENABLE_LIVE_RAZORPAY_CHECKOUT === 'true');
  res.json({
    demoModeEnabled: demoPaymentsEnabled,
    liveRazorpayConfigured,
    onlinePaymentsEnabled: liveRazorpayConfigured || demoPaymentsEnabled,
    activeOnlineMode: liveRazorpayConfigured ? 'LIVE_RAZORPAY' : demoPaymentsEnabled ? 'DEMO_SIMULATION' : 'DISABLED',
    demoNotice: demoPaymentsEnabled
      ? 'Demo Payment Mode simulates successful and failed payments without real money or external payment gateway credentials.'
      : null,
  });
});

function requireDemoPayments(_req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!demoPaymentsEnabled) {
    return res.status(404).json({ error: 'Demo payments are disabled in this environment.' });
  }
  return next();
}

// Demo Payment for Active Dine-In Table Session (requires valid table QR token + session)
app.post('/api/payments/demo/session-checkout', requireDemoPayments, optionalAuth, rateLimit(25), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const {
      qrToken,
      sessionId,
      outcome,
      simulatedMethod = 'UPI',
      failureReason = 'BANK_DECLINED',
    } = req.body || {};

    if (outcome !== 'SUCCESS' && outcome !== 'FAILURE') {
      return res.status(400).json({ error: 'Invalid simulation outcome. Choose SUCCESS or FAILURE.' });
    }
    const methodUpper = String(simulatedMethod).toUpperCase();
    if (!VALID_DEMO_METHODS.includes(methodUpper as (typeof VALID_DEMO_METHODS)[number])) {
      return res.status(400).json({ error: 'Invalid demo payment method.' });
    }
    if (!qrToken || !sessionId) {
      return res.status(400).json({ error: 'Valid table QR token and active session are required.' });
    }

    const found = await findActiveQrByToken(String(qrToken));
    if (!found) {
      return res.status(403).json({ error: 'Invalid or revoked table QR token.' });
    }

    const [session] = await db
      .select()
      .from(tableSessions)
      .where(and(eq(tableSessions.id, Number(sessionId)), eq(tableSessions.tableId, found.table.id)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'Table dining session not found.' });
    }
    if (session.status === 'PAID' || session.status === 'CLOSED') {
      return res.status(400).json({ error: 'This table session has already been settled.' });
    }

    const sessionOrders = await db
      .select()
      .from(orders)
      .where(and(eq(orders.sessionId, session.id), ne(orders.status, 'CANCELLED')));

    if (sessionOrders.length === 0) {
      return res.status(400).json({ error: 'No payable orders found in this table session.' });
    }

    const subtotal = sessionOrders.reduce((s, o) => s + Number(o.subtotal), 0);
    const gstAmount = sessionOrders.reduce((s, o) => s + Number(o.gstAmount), 0);
    const serviceCharge = sessionOrders.reduce((s, o) => s + Number(o.serviceCharge), 0);
    const discountAmount = sessionOrders.reduce((s, o) => s + Number(o.discountAmount), 0);
    const totalAmount = sessionOrders.reduce((s, o) => s + Number(o.totalAmount), 0);

    if (totalAmount <= 0) {
      return res.status(400).json({ error: 'Payable total must be greater than zero.' });
    }

    const demoOrderId = `demo_ord_${crypto.randomBytes(5).toString('hex')}`;
    const demoMethodLabel = `DEMO_${methodUpper}`;

    if (outcome === 'FAILURE') {
      const reasonKey = String(failureReason).toUpperCase();
      const failureInfo = DEMO_FAILURE_REASONS[reasonKey] || DEMO_FAILURE_REASONS.BANK_DECLINED;
      const demoErrId = `demo_err_${crypto.randomBytes(5).toString('hex')}`;

      const [failedPay] = await db
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('FAILURE'),
          orderId: sessionOrders[0]?.id ?? null,
          sessionId: session.id,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_FAILED',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoErrId,
          gatewaySignature: `DEMO_FAILURE:${failureInfo.code}`,
        })
        .returning();

      broadcastEvent('payment:demo_failed', {
        sessionId: session.id,
        tableId: found.table.id,
        paymentId: failedPay.id,
      });

      return res.json({
        simulated: true,
        isDemo: true,
        outcome: 'FAILURE',
        failureCode: failureInfo.code,
        failureMessage: failureInfo.message,
        payment: failedPay,
        amount: Number(totalAmount.toFixed(2)),
      });
    }

    // outcome === 'SUCCESS'
    const demoPayId = `demo_pay_${crypto.randomBytes(5).toString('hex')}`;
    const ordIds = sessionOrders.map((o) => o.id);
    const lines = ordIds.length > 0 ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ordIds)) : [];

    const payment = await db.transaction(async (tx) => {
      const [pay] = await tx
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('SUCCESS'),
          orderId: sessionOrders[0]?.id ?? null,
          sessionId: session.id,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_PAID',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoPayId,
          gatewaySignature: 'DEMO_MODE_SIMULATION_NO_REAL_CHARGE',
        })
        .returning();

      await tx
        .update(tableSessions)
        .set({ status: 'PAID', closedAt: new Date() })
        .where(eq(tableSessions.id, session.id));

      await tx
        .update(diningTables)
        .set({ status: 'CLEANING', updatedAt: new Date() })
        .where(eq(diningTables.id, session.tableId));

      return pay;
    });

    broadcastEvent('table:updated', { tableId: session.tableId, status: 'CLEANING' });
    broadcastEvent('payment:demo_paid', {
      sessionId: session.id,
      tableId: found.table.id,
      invoiceNumber: payment.invoiceNumber,
      amount: payment.amount,
    });

    return res.status(201).json({
      simulated: true,
      isDemo: true,
      outcome: 'SUCCESS',
      payment,
      table: found.table,
      orders: sessionOrders.map((o) => ({
        ...o,
        items: lines.filter((l) => l.orderId === o.id),
      })),
      totals: {
        subtotal: Number(subtotal.toFixed(2)),
        gstAmount: Number(gstAmount.toFixed(2)),
        serviceCharge: Number(serviceCharge.toFixed(2)),
        discountAmount: Number(discountAmount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('Demo session checkout failed:', error);
    res.status(500).json({ error: 'Unable to run demo payment simulation.' });
  }
});

// Demo Payment for Takeaway Checkout (confirms order to kitchen ONLY on simulated SUCCESS)
app.post('/api/payments/demo/takeaway-checkout', requireDemoPayments, optionalAuth, rateLimit(25), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const {
      outcome,
      simulatedMethod = 'UPI',
      failureReason = 'BANK_DECLINED',
      guestName,
      guestPhone,
      specialInstructions = '',
      couponCode = '',
      items: requestedItems,
    } = req.body || {};

    if (outcome !== 'SUCCESS' && outcome !== 'FAILURE') {
      return res.status(400).json({ error: 'Invalid simulation outcome. Choose SUCCESS or FAILURE.' });
    }
    const methodUpper = String(simulatedMethod).toUpperCase();
    if (!VALID_DEMO_METHODS.includes(methodUpper as (typeof VALID_DEMO_METHODS)[number])) {
      return res.status(400).json({ error: 'Invalid demo payment method.' });
    }
    if (!guestName || !String(guestName).trim() || !guestPhone || !String(guestPhone).trim()) {
      return res.status(400).json({ error: 'Name and mobile number are required for takeaway orders.' });
    }
    if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one menu item.' });
    }

    // Authoritative server-side menu pricing
    const itemIds = requestedItems
      .map((i: { menuItemId?: number }) => Number(i.menuItemId))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (itemIds.length === 0) {
      return res.status(400).json({ error: 'Invalid menu items provided.' });
    }

    const dbItems = await db.select().from(menuItems).where(inArray(menuItems.id, itemIds));
    const dbItemMap = new Map(dbItems.map((item) => [item.id, item]));

    let subtotal = 0;
    let maxPrepTime = 12;
    const preparedLines: Array<{
      menuItemId: number;
      itemName: string;
      quantity: number;
      unitPrice: string;
      lineTotal: string;
      variant: string;
      addonsJson: Array<{ name: string; price: number }>;
      spicePreference: string;
      notes: string;
      kitchenStation: string;
    }> = [];

    for (const reqLine of requestedItems) {
      const dbItem = dbItemMap.get(Number(reqLine.menuItemId));
      if (!dbItem) {
        return res.status(400).json({ error: `Menu item #${reqLine.menuItemId} not found.` });
      }
      if (!dbItem.isAvailable) {
        return res.status(400).json({ error: `${dbItem.name} is currently unavailable.` });
      }
      const qty = Math.max(1, Math.min(50, Math.floor(Number(reqLine.quantity) || 1)));
      let unitPrice = Number(dbItem.price);

      let selectedVariantName = '';
      if (reqLine.variant && Array.isArray(dbItem.variantsJson)) {
        const matchedVar = dbItem.variantsJson.find((v) => v.name === reqLine.variant);
        if (matchedVar) {
          selectedVariantName = matchedVar.name;
          unitPrice += Number(matchedVar.priceDelta || 0);
        }
      }

      const selectedAddons: Array<{ name: string; price: number }> = [];
      if (Array.isArray(reqLine.addons) && Array.isArray(dbItem.addonsJson)) {
        for (const addonName of reqLine.addons) {
          const matchedAddon = dbItem.addonsJson.find(
            (a) => a.name === (typeof addonName === 'string' ? addonName : addonName?.name)
          );
          if (matchedAddon) {
            selectedAddons.push({ name: matchedAddon.name, price: Number(matchedAddon.price) });
            unitPrice += Number(matchedAddon.price);
          }
        }
      }

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      if (dbItem.prepTimeMins > maxPrepTime) maxPrepTime = dbItem.prepTimeMins;

      preparedLines.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        quantity: qty,
        unitPrice: unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        variant: selectedVariantName,
        addonsJson: selectedAddons,
        spicePreference: String(reqLine.spicePreference || dbItem.spiceLevel || 'MEDIUM').slice(0, 20),
        notes: String(reqLine.notes || '').slice(0, 200),
        kitchenStation: dbItem.kitchenStation,
      });
    }

    const profile = await getRestaurantRow();
    let discountAmount = 0;
    let appliedCouponCode = '';

    if (couponCode) {
      const codeUpper = String(couponCode).trim().toUpperCase();
      const [coupon] = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.code, codeUpper), eq(coupons.isActive, true)))
        .limit(1);

      if (coupon && subtotal >= Number(coupon.minOrderAmount)) {
        const rawDiscount =
          coupon.discountType === 'PERCENT'
            ? (subtotal * Number(coupon.discountValue)) / 100
            : Number(coupon.discountValue);
        discountAmount = Math.min(rawDiscount, Number(coupon.maxDiscount), subtotal);
        appliedCouponCode = coupon.code;
      }
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const gstAmount = (taxableAmount * Number(profile.gstRatePercent)) / 100;
    const serviceCharge = (taxableAmount * Number(profile.serviceChargePercent)) / 100;
    const totalAmount = taxableAmount + gstAmount + serviceCharge;

    const demoOrderId = `demo_ord_${crypto.randomBytes(5).toString('hex')}`;
    const demoMethodLabel = `DEMO_${methodUpper}`;

    if (outcome === 'FAILURE') {
      const reasonKey = String(failureReason).toUpperCase();
      const failureInfo = DEMO_FAILURE_REASONS[reasonKey] || DEMO_FAILURE_REASONS.BANK_DECLINED;
      const demoErrId = `demo_err_${crypto.randomBytes(5).toString('hex')}`;

      const [failedPay] = await db
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('FAILURE'),
          orderId: null,
          sessionId: null,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_FAILED',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoErrId,
          gatewaySignature: `DEMO_FAILURE:${failureInfo.code}`,
        })
        .returning();

      broadcastEvent('payment:demo_failed', {
        paymentId: failedPay.id,
        orderType: 'TAKEAWAY',
      });

      return res.json({
        simulated: true,
        isDemo: true,
        outcome: 'FAILURE',
        failureCode: failureInfo.code,
        failureMessage: failureInfo.message,
        payment: failedPay,
        amount: Number(totalAmount.toFixed(2)),
      });
    }

    // outcome === 'SUCCESS': atomically create confirmed takeaway order + DEMO_PAID record
    const demoPayId = `demo_pay_${crypto.randomBytes(5).toString('hex')}`;
    const result = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          tableId: null,
          sessionId: null,
          customerUserId: req.dbUser?.id ?? null,
          guestName: String(guestName).trim().slice(0, 80),
          guestPhone: String(guestPhone).trim().slice(0, 20),
          orderType: 'TAKEAWAY',
          status: 'NEW',
          priority: 'NORMAL',
          specialInstructions: String(specialInstructions || '').slice(0, 300),
          subtotal: subtotal.toFixed(2),
          gstAmount: gstAmount.toFixed(2),
          serviceCharge: serviceCharge.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          couponCode: appliedCouponCode,
          estimatedPrepMins: maxPrepTime,
        })
        .returning();

      const insertedLines = await tx
        .insert(orderItems)
        .values(preparedLines.map((line) => ({ ...line, orderId: order.id })))
        .returning();

      if (appliedCouponCode) {
        await tx
          .update(coupons)
          .set({ usageCount: sql`${coupons.usageCount} + 1` })
          .where(eq(coupons.code, appliedCouponCode));
      }

      const [pay] = await tx
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('SUCCESS'),
          orderId: order.id,
          sessionId: null,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_PAID',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoPayId,
          gatewaySignature: 'DEMO_MODE_SIMULATION_NO_REAL_CHARGE',
        })
        .returning();

      return { order: { ...order, items: insertedLines, tableLabel: 'Takeaway' }, payment: pay };
    });

    broadcastEvent('order:created', result.order);
    broadcastEvent('payment:demo_paid', {
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      invoiceNumber: result.payment.invoiceNumber,
      amount: result.payment.amount,
    });

    return res.status(201).json({
      simulated: true,
      isDemo: true,
      outcome: 'SUCCESS',
      order: result.order,
      payment: result.payment,
      totals: {
        subtotal: Number(subtotal.toFixed(2)),
        gstAmount: Number(gstAmount.toFixed(2)),
        serviceCharge: Number(serviceCharge.toFixed(2)),
        discountAmount: Number(discountAmount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('Demo takeaway checkout failed:', error);
    res.status(500).json({ error: 'Unable to run demo takeaway payment simulation.' });
  }
});

// Demo Payment for Instant Table QR Order Checkout (creates & dispatches table order ONLY on simulated SUCCESS)
app.post('/api/payments/demo/table-order-checkout', optionalAuth, rateLimit(25), async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const {
      qrToken,
      sessionId,
      outcome,
      simulatedMethod = 'UPI',
      failureReason = 'BANK_DECLINED',
      guestName = '',
      specialInstructions = '',
      couponCode = '',
      items: requestedItems,
    } = req.body || {};

    if (outcome !== 'SUCCESS' && outcome !== 'FAILURE') {
      return res.status(400).json({ error: 'Invalid simulation outcome. Choose SUCCESS or FAILURE.' });
    }
    const methodUpper = String(simulatedMethod).toUpperCase();
    if (!VALID_DEMO_METHODS.includes(methodUpper as (typeof VALID_DEMO_METHODS)[number])) {
      return res.status(400).json({ error: 'Invalid demo payment method.' });
    }
    if (!qrToken || !sessionId) {
      return res.status(400).json({ error: 'Valid table QR token and active session are required.' });
    }
    if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one menu item.' });
    }

    const found = await findActiveQrByToken(String(qrToken));
    if (!found) {
      return res.status(403).json({ error: 'Invalid or revoked table QR token.' });
    }

    const [session] = await db
      .select()
      .from(tableSessions)
      .where(and(eq(tableSessions.id, Number(sessionId)), eq(tableSessions.tableId, found.table.id)))
      .limit(1);

    if (!session || session.status === 'PAID' || session.status === 'CLOSED') {
      return res.status(400).json({ error: 'No open table session found for this QR code.' });
    }

    const itemIds = requestedItems
      .map((i: { menuItemId?: number }) => Number(i.menuItemId))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (itemIds.length === 0) {
      return res.status(400).json({ error: 'Invalid menu items provided.' });
    }

    const dbItems = await db.select().from(menuItems).where(inArray(menuItems.id, itemIds));
    const dbItemMap = new Map(dbItems.map((item) => [item.id, item]));

    let subtotal = 0;
    let maxPrepTime = 12;
    const preparedLines: Array<{
      menuItemId: number;
      itemName: string;
      quantity: number;
      unitPrice: string;
      lineTotal: string;
      variant: string;
      addonsJson: Array<{ name: string; price: number }>;
      spicePreference: string;
      notes: string;
      kitchenStation: string;
    }> = [];

    for (const reqLine of requestedItems) {
      const dbItem = dbItemMap.get(Number(reqLine.menuItemId));
      if (!dbItem) {
        return res.status(400).json({ error: `Menu item #${reqLine.menuItemId} not found.` });
      }
      if (!dbItem.isAvailable) {
        return res.status(400).json({ error: `${dbItem.name} is currently unavailable.` });
      }
      const qty = Math.max(1, Math.min(50, Math.floor(Number(reqLine.quantity) || 1)));
      let unitPrice = Number(dbItem.price);

      let selectedVariantName = '';
      if (reqLine.variant && Array.isArray(dbItem.variantsJson)) {
        const matchedVar = dbItem.variantsJson.find((v) => v.name === reqLine.variant);
        if (matchedVar) {
          selectedVariantName = matchedVar.name;
          unitPrice += Number(matchedVar.priceDelta || 0);
        }
      }

      const selectedAddons: Array<{ name: string; price: number }> = [];
      if (Array.isArray(reqLine.addons) && Array.isArray(dbItem.addonsJson)) {
        for (const addonName of reqLine.addons) {
          const matchedAddon = dbItem.addonsJson.find(
            (a) => a.name === (typeof addonName === 'string' ? addonName : addonName?.name)
          );
          if (matchedAddon) {
            selectedAddons.push({ name: matchedAddon.name, price: Number(matchedAddon.price) });
            unitPrice += Number(matchedAddon.price);
          }
        }
      }

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      if (dbItem.prepTimeMins > maxPrepTime) maxPrepTime = dbItem.prepTimeMins;

      preparedLines.push({
        menuItemId: dbItem.id,
        itemName: dbItem.name,
        quantity: qty,
        unitPrice: unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        variant: selectedVariantName,
        addonsJson: selectedAddons,
        spicePreference: String(reqLine.spicePreference || dbItem.spiceLevel || 'MEDIUM').slice(0, 20),
        notes: String(reqLine.notes || '').slice(0, 200),
        kitchenStation: dbItem.kitchenStation,
      });
    }

    const profile = await getRestaurantRow();
    let discountAmount = 0;
    let appliedCouponCode = '';

    if (couponCode) {
      const codeUpper = String(couponCode).trim().toUpperCase();
      const [coupon] = await db
        .select()
        .from(coupons)
        .where(and(eq(coupons.code, codeUpper), eq(coupons.isActive, true)))
        .limit(1);

      if (coupon && subtotal >= Number(coupon.minOrderAmount)) {
        const rawDiscount =
          coupon.discountType === 'PERCENT'
            ? (subtotal * Number(coupon.discountValue)) / 100
            : Number(coupon.discountValue);
        discountAmount = Math.min(rawDiscount, Number(coupon.maxDiscount), subtotal);
        appliedCouponCode = coupon.code;
      }
    }

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const gstAmount = (taxableAmount * Number(profile.gstRatePercent)) / 100;
    const serviceCharge = (taxableAmount * Number(profile.serviceChargePercent)) / 100;
    const totalAmount = taxableAmount + gstAmount + serviceCharge;

    const demoOrderId = `demo_ord_${crypto.randomBytes(5).toString('hex')}`;
    const demoMethodLabel = `DEMO_${methodUpper}`;

    if (outcome === 'FAILURE') {
      const reasonKey = String(failureReason).toUpperCase();
      const failureInfo = DEMO_FAILURE_REASONS[reasonKey] || DEMO_FAILURE_REASONS.BANK_DECLINED;
      const demoErrId = `demo_err_${crypto.randomBytes(5).toString('hex')}`;

      const [failedPay] = await db
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('FAILURE'),
          orderId: null,
          sessionId: session.id,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_FAILED',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoErrId,
          gatewaySignature: `DEMO_FAILURE:${failureInfo.code}`,
        })
        .returning();

      broadcastEvent('payment:demo_failed', {
        sessionId: session.id,
        tableId: found.table.id,
        paymentId: failedPay.id,
      });

      return res.json({
        simulated: true,
        isDemo: true,
        outcome: 'FAILURE',
        failureCode: failureInfo.code,
        failureMessage: failureInfo.message,
        payment: failedPay,
        amount: Number(totalAmount.toFixed(2)),
      });
    }

    const demoPayId = `demo_pay_${crypto.randomBytes(5).toString('hex')}`;
    const finalGuestName = String(guestName || session.guestName || `${found.table.label} Guest`).trim().slice(0, 80);

    const result = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: generateOrderNumber(),
          tableId: found.table.id,
          sessionId: session.id,
          customerUserId: req.dbUser?.id ?? null,
          guestName: finalGuestName,
          guestPhone: session.guestPhone || '',
          orderType: 'DINE_IN',
          status: 'NEW',
          priority: 'NORMAL',
          specialInstructions: String(specialInstructions || '').slice(0, 300),
          subtotal: subtotal.toFixed(2),
          gstAmount: gstAmount.toFixed(2),
          serviceCharge: serviceCharge.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          couponCode: appliedCouponCode,
          estimatedPrepMins: maxPrepTime,
        })
        .returning();

      const insertedLines = await tx
        .insert(orderItems)
        .values(preparedLines.map((line) => ({ ...line, orderId: order.id })))
        .returning();

      if (appliedCouponCode) {
        await tx
          .update(coupons)
          .set({ usageCount: sql`${coupons.usageCount} + 1` })
          .where(eq(coupons.code, appliedCouponCode));
      }

      const [pay] = await tx
        .insert(payments)
        .values({
          invoiceNumber: generateDemoInvoiceNumber('SUCCESS'),
          orderId: order.id,
          sessionId: session.id,
          method: demoMethodLabel,
          amount: totalAmount.toFixed(2),
          status: 'DEMO_PAID',
          gatewayOrderId: demoOrderId,
          gatewayPaymentId: demoPayId,
          gatewaySignature: 'DEMO_MODE_SIMULATION_NO_REAL_CHARGE',
        })
        .returning();

      await tx
        .update(diningTables)
        .set({ status: 'ORDER_RECEIVED', updatedAt: new Date() })
        .where(eq(diningTables.id, found.table.id));

      return { order: { ...order, items: insertedLines, tableLabel: found.table.label }, payment: pay };
    });

    broadcastEvent('order:created', result.order);
    broadcastEvent('table:updated', { tableId: found.table.id, status: 'ORDER_RECEIVED' });
    broadcastEvent('payment:demo_paid', {
      sessionId: session.id,
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      invoiceNumber: result.payment.invoiceNumber,
      amount: result.payment.amount,
    });

    return res.status(201).json({
      simulated: true,
      isDemo: true,
      outcome: 'SUCCESS',
      order: result.order,
      payment: result.payment,
      totals: {
        subtotal: Number(subtotal.toFixed(2)),
        gstAmount: Number(gstAmount.toFixed(2)),
        serviceCharge: Number(serviceCharge.toFixed(2)),
        discountAmount: Number(discountAmount.toFixed(2)),
        totalAmount: Number(totalAmount.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('Demo table order checkout failed:', error);
    res.status(500).json({ error: 'Unable to run demo table order payment simulation.' });
  }
});

// Admin Billing Demo Payment Simulator (for Owner/Manager/Cashier to test Success/Fail directly in Admin Billing)
app.post(
  '/api/admin/payments/demo-simulate',
  requireAuth,
  requireRoles(BILLING_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const {
        sessionId,
        outcome,
        simulatedMethod = 'UPI',
        failureReason = 'BANK_DECLINED',
      } = req.body || {};

      if (outcome !== 'SUCCESS' && outcome !== 'FAILURE') {
        return res.status(400).json({ error: 'Invalid simulation outcome. Choose SUCCESS or FAILURE.' });
      }
      const methodUpper = String(simulatedMethod).toUpperCase();
      if (!VALID_DEMO_METHODS.includes(methodUpper as (typeof VALID_DEMO_METHODS)[number])) {
        return res.status(400).json({ error: 'Invalid demo payment method.' });
      }

      const [session] = await db
        .select()
        .from(tableSessions)
        .where(eq(tableSessions.id, Number(sessionId)))
        .limit(1);
      if (!session) {
        return res.status(404).json({ error: 'Table dining session not found.' });
      }
      if (session.status === 'PAID' || session.status === 'CLOSED') {
        return res.status(400).json({ error: 'This table session has already been settled.' });
      }

      const sessionOrders = await db
        .select()
        .from(orders)
        .where(and(eq(orders.sessionId, session.id), ne(orders.status, 'CANCELLED')));
      const subtotal = sessionOrders.reduce((s, o) => s + Number(o.subtotal), 0);
      const gstAmount = sessionOrders.reduce((s, o) => s + Number(o.gstAmount), 0);
      const discountAmount = sessionOrders.reduce((s, o) => s + Number(o.discountAmount), 0);
      const totalAmount = sessionOrders.reduce((s, o) => s + Number(o.totalAmount), 0);

      if (totalAmount <= 0) {
        return res.status(400).json({ error: 'No payable balance on this table session.' });
      }

      const demoOrderId = `demo_ord_${crypto.randomBytes(5).toString('hex')}`;
      const demoMethodLabel = `DEMO_${methodUpper}`;

      if (outcome === 'FAILURE') {
        const reasonKey = String(failureReason).toUpperCase();
        const failureInfo = DEMO_FAILURE_REASONS[reasonKey] || DEMO_FAILURE_REASONS.BANK_DECLINED;
        const demoErrId = `demo_err_${crypto.randomBytes(5).toString('hex')}`;

        const [failedPay] = await db
          .insert(payments)
          .values({
            invoiceNumber: generateDemoInvoiceNumber('FAILURE'),
            orderId: sessionOrders[0]?.id ?? null,
            sessionId: session.id,
            method: demoMethodLabel,
            amount: totalAmount.toFixed(2),
            status: 'DEMO_FAILED',
            gatewayOrderId: demoOrderId,
            gatewayPaymentId: demoErrId,
            gatewaySignature: `DEMO_FAILURE:${failureInfo.code}`,
          })
          .returning();

        await logAudit(req, 'DEMO_SIMULATE_PAYMENT_FAILED', 'payment', String(failedPay.id), {
          sessionId: session.id,
          failureCode: failureInfo.code,
        });
        broadcastEvent('payment:demo_failed', { sessionId: session.id, paymentId: failedPay.id });

        return res.json({
          simulated: true,
          isDemo: true,
          outcome: 'FAILURE',
          failureCode: failureInfo.code,
          failureMessage: failureInfo.message,
          payment: failedPay,
        });
      }

      const demoPayId = `demo_pay_${crypto.randomBytes(5).toString('hex')}`;
      const payment = await db.transaction(async (tx) => {
        const [pay] = await tx
          .insert(payments)
          .values({
            invoiceNumber: generateDemoInvoiceNumber('SUCCESS'),
            orderId: sessionOrders[0]?.id ?? null,
            sessionId: session.id,
            method: demoMethodLabel,
            amount: totalAmount.toFixed(2),
            status: 'DEMO_PAID',
            gatewayOrderId: demoOrderId,
            gatewayPaymentId: demoPayId,
            gatewaySignature: 'DEMO_MODE_SIMULATION_NO_REAL_CHARGE',
          })
          .returning();

        await tx
          .update(tableSessions)
          .set({ status: 'PAID', closedAt: new Date() })
          .where(eq(tableSessions.id, session.id));

        await tx
          .update(diningTables)
          .set({ status: 'CLEANING', updatedAt: new Date() })
          .where(eq(diningTables.id, session.tableId));

        return pay;
      });

      await logAudit(req, 'DEMO_SIMULATE_PAYMENT_SUCCESS', 'payment', String(payment.id), {
        sessionId: session.id,
        invoiceNumber: payment.invoiceNumber,
        amount: payment.amount,
      });
      broadcastEvent('table:updated', { tableId: session.tableId, status: 'CLEANING' });
      broadcastEvent('payment:demo_paid', {
        sessionId: session.id,
        invoiceNumber: payment.invoiceNumber,
        amount: payment.amount,
      });

      return res.status(201).json({
        simulated: true,
        isDemo: true,
        outcome: 'SUCCESS',
        payment,
        orderNumbers: sessionOrders.map((o) => o.orderNumber),
        totals: {
          subtotal: Number(subtotal.toFixed(2)),
          gstAmount: Number(gstAmount.toFixed(2)),
          discountAmount: Number(discountAmount.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
        },
      });
    } catch (error) {
      console.error('Admin demo payment simulation failed:', error);
      res.status(500).json({ error: 'Unable to simulate demo payment.' });
    }
  }
);

// Inventory & Smart Stock Management
app.get('/api/admin/inventory', requireAuth, requireRoles(INVENTORY_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const allIngredients = await db.select().from(ingredients).orderBy(ingredients.name);
    const recentTx = await db
      .select({
        tx: inventoryTransactions,
        ingredientName: ingredients.name,
        unit: ingredients.unit,
      })
      .from(inventoryTransactions)
      .innerJoin(ingredients, eq(inventoryTransactions.ingredientId, ingredients.id))
      .orderBy(desc(inventoryTransactions.createdAt))
      .limit(60);

    const totalValuation = allIngredients.reduce(
      (sum, i) => sum + Number(i.currentStock) * Number(i.unitCost),
      0
    );
    const lowStock = allIngredients.filter((i) => Number(i.currentStock) <= Number(i.reorderLevel));

    res.json({
      ingredients: allIngredients,
      transactions: recentTx.map((r) => ({
        ...r.tx,
        ingredientName: r.ingredientName,
        unit: r.unit,
      })),
      totalValuation: Number(totalValuation.toFixed(2)),
      lowStockCount: lowStock.length,
    });
  } catch (error) {
    console.error('Inventory load failed:', error);
    res.status(500).json({ error: 'Unable to load inventory.' });
  }
});

app.post(
  '/api/admin/inventory/transaction',
  requireAuth,
  requireRoles(INVENTORY_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const { ingredientId, type, quantity, unitCost, notes = '' } = req.body || {};
      const validTypes = ['PURCHASE', 'WASTAGE', 'ADJUSTMENT'];
      if (!validTypes.includes(type) || !ingredientId || !quantity) {
        return res.status(400).json({ error: 'Valid ingredient, type, and quantity are required.' });
      }

      const qtyNum = Number(quantity);
      const delta = type === 'WASTAGE' ? -Math.abs(qtyNum) : type === 'PURCHASE' ? Math.abs(qtyNum) : qtyNum;

      const updated = await db.transaction(async (tx) => {
        const [ing] = await tx
          .select()
          .from(ingredients)
          .where(eq(ingredients.id, Number(ingredientId)))
          .limit(1);
        if (!ing) {
          throw new Error('Ingredient not found.');
        }
        const nextStock = Math.max(0, Number(ing.currentStock) + delta);
        const [savedIng] = await tx
          .update(ingredients)
          .set({
            currentStock: nextStock.toFixed(3),
            unitCost: unitCost ? Number(unitCost).toFixed(2) : ing.unitCost,
            updatedAt: new Date(),
          })
          .where(eq(ingredients.id, ing.id))
          .returning();

        await tx.insert(inventoryTransactions).values({
          ingredientId: ing.id,
          type,
          quantityDelta: delta.toFixed(3),
          unitCost: unitCost ? Number(unitCost).toFixed(2) : ing.unitCost,
          notes: String(notes).slice(0, 250),
          createdByUserId: req.dbUser!.id,
        });
        return savedIng;
      });

      await logAudit(req, `INVENTORY_${type}`, 'ingredient', String(updated.id), { delta, notes });
      res.json({ ingredient: updated });
    } catch (error) {
      console.error('Inventory transaction failed:', error);
      res.status(500).json({ error: 'Unable to record stock transaction.' });
    }
  }
);

app.post(
  '/api/admin/inventory/ingredients',
  requireAuth,
  requireRoles(INVENTORY_WRITE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body || {};
      if (!b.name || !b.unit) {
        return res.status(400).json({ error: 'Ingredient name and unit are required.' });
      }
      const [created] = await db
        .insert(ingredients)
        .values({
          name: String(b.name).trim(),
          category: String(b.category || 'Produce'),
          unit: String(b.unit).trim(),
          currentStock: Number(b.currentStock || 0).toFixed(3),
          reorderLevel: Number(b.reorderLevel || 5).toFixed(3),
          unitCost: Number(b.unitCost || 0).toFixed(2),
          supplierName: String(b.supplierName || ''),
          supplierPhone: String(b.supplierPhone || ''),
          expiryDate: String(b.expiryDate || ''),
        })
        .returning();
      await logAudit(req, 'CREATE_INGREDIENT', 'ingredient', String(created.id), { name: created.name });
      res.status(201).json({ ingredient: created });
    } catch (error) {
      console.error('Create ingredient error:', error);
      res.status(500).json({ error: 'Unable to add ingredient.' });
    }
  }
);

app.patch(
  '/api/admin/inventory/ingredients/:id',
  requireAuth,
  requireRoles(INVENTORY_WRITE_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const b = req.body || {};
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (b.name !== undefined) updates.name = String(b.name).trim();
      if (b.category !== undefined) updates.category = String(b.category).trim();
      if (b.unit !== undefined) updates.unit = String(b.unit).trim();
      if (b.reorderLevel !== undefined) updates.reorderLevel = Number(b.reorderLevel).toFixed(3);
      if (b.unitCost !== undefined) updates.unitCost = Number(b.unitCost).toFixed(2);
      if (b.supplierName !== undefined) updates.supplierName = String(b.supplierName).trim();
      if (b.supplierPhone !== undefined) updates.supplierPhone = String(b.supplierPhone).trim();
      if (b.expiryDate !== undefined) updates.expiryDate = String(b.expiryDate).trim();
      const [updated] = await db.update(ingredients).set(updates).where(eq(ingredients.id, id)).returning();
      if (!updated) {
        return res.status(404).json({ error: 'Ingredient not found.' });
      }
      await logAudit(req, 'UPDATE_INGREDIENT', 'ingredient', String(id), { name: updated.name });
      res.json({ ingredient: updated });
    } catch (error) {
      console.error('Update ingredient error:', error);
      res.status(500).json({ error: 'Unable to update ingredient.' });
    }
  }
);

app.delete(
  '/api/admin/inventory/ingredients/:id',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [deleted] = await db.delete(ingredients).where(eq(ingredients.id, id)).returning();
      if (!deleted) {
        return res.status(404).json({ error: 'Ingredient not found.' });
      }
      await logAudit(req, 'DELETE_INGREDIENT', 'ingredient', String(id), { name: deleted.name });
      res.json({ success: true, id });
    } catch (error) {
      console.error('Delete ingredient error:', error);
      res.status(500).json({ error: 'Unable to delete ingredient.' });
    }
  }
);

// Reservations Management
app.get('/api/admin/reservations', requireAuth, requireRoles(FLOOR_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db
      .select({
        reservation: reservations,
        tableLabel: diningTables.label,
      })
      .from(reservations)
      .leftJoin(diningTables, eq(reservations.tableId, diningTables.id))
      .orderBy(desc(reservations.createdAt))
      .limit(100);

    res.json({
      reservations: list.map((r) => ({ ...r.reservation, tableLabel: r.tableLabel || 'Unassigned' })),
    });
  } catch (error) {
    console.error('Fetch admin reservations failed:', error);
    res.status(500).json({ error: 'Unable to load reservations.' });
  }
});

app.patch(
  '/api/admin/reservations/:id',
  requireAuth,
  requireRoles(FLOOR_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { status, tableId } = req.body || {};
      const updates: Record<string, unknown> = {};
      if (status) updates.status = String(status);
      if (tableId !== undefined) updates.tableId = tableId ? Number(tableId) : null;

      const [updated] = await db.update(reservations).set(updates).where(eq(reservations.id, id)).returning();
      if (!updated) {
        return res.status(404).json({ error: 'Reservation not found.' });
      }
      if (status === 'SEATED' && updated.tableId) {
        await db
          .update(diningTables)
          .set({ status: 'OCCUPIED', updatedAt: new Date() })
          .where(eq(diningTables.id, updated.tableId));
        broadcastEvent('table:updated', { tableId: updated.tableId, status: 'OCCUPIED' });
      }
      res.json({ reservation: updated });
    } catch (error) {
      console.error('Update reservation failed:', error);
      res.status(500).json({ error: 'Unable to update reservation.' });
    }
  }
);

// Staff, Shifts & Attendance
app.get('/api/admin/staff', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const schedules = await db
      .select({
        schedule: staffSchedules,
        staffName: users.displayName,
        staffRole: users.role,
      })
      .from(staffSchedules)
      .innerJoin(users, eq(staffSchedules.userId, users.id))
      .orderBy(desc(staffSchedules.shiftDate))
      .limit(50);

    res.json({
      users: allUsers.map(sanitizeUser),
      schedules: schedules.map((s) => ({
        ...s.schedule,
        staffName: s.staffName,
        staffRole: s.staffRole,
      })),
    });
  } catch (error) {
    console.error('Staff load failed:', error);
    res.status(500).json({ error: 'Unable to load staff.' });
  }
});

// Create Staff Account with Owner-Assigned Credentials (OWNER ONLY)
app.post('/api/admin/staff', requireAuth, requireRoles(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    const displayName = String(b.displayName || '').trim().slice(0, 80);
    const phone = String(b.phone || '').trim().slice(0, 24);
    const assignedSection = String(b.assignedSection || '').trim().slice(0, 60);
    const role = String(b.role || 'WAITER').toUpperCase();
    const password = String(b.password || '');
    const validRoles = ['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER'];

    let username: string | null = null;
    try {
      username = normalizeUsername(b.username);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid username.' });
    }

    if (!email || !email.includes('@') || !displayName) {
      return res.status(400).json({ error: 'Valid email address and staff name are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Assigned password must be at least 8 characters long.' });
    }
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid staff role selected.' });
    }

    const existing = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Edit their role or reset their password below instead.',
      });
    }

    if (username) {
      const dupUsername = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.username}) = ${username}`)
        .limit(1);
      if (dupUsername.length > 0) {
        return res.status(409).json({
          error: 'That username is already assigned to another team member.',
        });
      }
    }

    const passwordHash = await hashPassword(password);

    const [created] = await db
      .insert(users)
      .values({
        uid: `staff_${crypto.randomBytes(12).toString('hex')}`,
        email,
        username,
        passwordHash,
        mustChangePassword: true,
        displayName,
        phone,
        role,
        assignedSection,
        isActive: true,
      })
      .returning();

    await logAudit(req, 'CREATE_STAFF_ACCOUNT', 'user', String(created.id), {
      email,
      username,
      role,
      assignedSection,
    });
    res.status(201).json({ user: sanitizeUser(created) });
  } catch (error) {
    console.error('Create staff failed:', error);
    res.status(500).json({ error: 'Unable to create staff account.' });
  }
});

// Reset Staff Member Password (OWNER ONLY — revokes active sessions immediately)
app.post(
  '/api/admin/staff/:id/reset-password',
  requireAuth,
  requireRoles(['OWNER']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) {
        return res.status(404).json({ error: 'Staff account not found.' });
      }

      const passwordHash = await hashPassword(newPassword);
      const [updated] = await db
        .update(users)
        .set({ passwordHash, mustChangePassword: id !== req.dbUser!.id })
        .where(eq(users.id, id))
        .returning();

      if (id !== req.dbUser!.id) {
        await revokeAllUserSessions(id);
      }

      await logAudit(req, 'RESET_STAFF_PASSWORD', 'user', String(id), { email: target.email });
      res.json({ success: true, user: sanitizeUser(updated) });
    } catch (error) {
      console.error('Reset staff password failed:', error);
      res.status(500).json({ error: 'Unable to reset staff password.' });
    }
  }
);

app.patch('/api/admin/staff/:id', requireAuth, requireRoles(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { role, assignedSection, isActive, displayName, phone } = req.body || {};
    const validRoles = ['OWNER', 'MANAGER', 'CHEF', 'WAITER', 'INVENTORY_STAFF', 'CASHIER', 'CUSTOMER'];

    // Prevent owner from locking themselves out or self-demoting
    if (id === req.dbUser!.id) {
      if (role && role !== 'OWNER') {
        return res.status(400).json({ error: 'You cannot demote your own Owner account.' });
      }
      if (isActive === false) {
        return res.status(400).json({ error: 'You cannot deactivate your own active Owner account.' });
      }
    }

    const updates: Record<string, unknown> = {};
    if (role && validRoles.includes(role)) updates.role = role;
    if (assignedSection !== undefined) updates.assignedSection = String(assignedSection).trim().slice(0, 60);
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (displayName !== undefined && String(displayName).trim()) {
      updates.displayName = String(displayName).trim().slice(0, 80);
    }
    if (phone !== undefined) updates.phone = String(phone).trim().slice(0, 24);

    const [updated] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // Immediately revoke sessions if staff account is deactivated
    if (updates.isActive === false) {
      await revokeAllUserSessions(id);
    }

    await logAudit(req, 'UPDATE_STAFF_ROLE', 'user', String(id), updates);
    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Update staff failed:', error);
    res.status(500).json({ error: 'Unable to update staff member.' });
  }
});

app.delete('/api/admin/staff/:id', requireAuth, requireRoles(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.dbUser!.id) {
      return res.status(400).json({ error: 'You cannot delete your own Owner account.' });
    }
    const [target] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (target.role === 'OWNER') {
      return res.status(400).json({ error: 'Another Owner account cannot be deleted directly.' });
    }
    await db.delete(users).where(eq(users.id, id));
    await logAudit(req, 'DELETE_STAFF_ACCOUNT', 'user', String(id), { email: target.email, role: target.role });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Delete staff failed:', error);
    res.status(500).json({ error: 'Unable to delete staff account.' });
  }
});

// Customer Directory (Real aggregated data from users, orders, payments & reservations)
app.get('/api/admin/customers', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const [allUsers, allOrders, allPayments, allReservations] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(payments),
      db.select().from(reservations).orderBy(desc(reservations.createdAt)),
    ]);

    type Agg = {
      key: string;
      name: string;
      email: string;
      phone: string;
      registered: boolean;
      loyaltyPoints: number;
      membershipTier: string;
      totalOrders: number;
      liveSpent: number;
      demoSpent: number;
      reservationCount: number;
      lastVisitAt: string;
    };

    const map = new Map<string, Agg>();
    const upsert = (key: string, init: Partial<Agg>): Agg => {
      const existing = map.get(key);
      if (existing) {
        if (!existing.name || existing.name === 'Guest') existing.name = init.name || existing.name;
        if (!existing.email && init.email) existing.email = init.email;
        if (!existing.phone && init.phone) existing.phone = init.phone;
        return existing;
      }
      const created: Agg = {
        key,
        name: init.name || 'Guest',
        email: init.email || '',
        phone: init.phone || '',
        registered: Boolean(init.registered),
        loyaltyPoints: init.loyaltyPoints || 0,
        membershipTier: init.membershipTier || 'GUEST',
        totalOrders: 0,
        liveSpent: 0,
        demoSpent: 0,
        reservationCount: 0,
        lastVisitAt: init.lastVisitAt || '',
      };
      map.set(key, created);
      return created;
    };

    for (const u of allUsers.filter((u) => u.role === 'CUSTOMER')) {
      const phoneStr = u.phone || '';
      const key = phoneStr ? `phone:${phoneStr.replace(/\s+/g, '')}` : `user:${u.id}`;
      upsert(key, {
        name: u.displayName,
        email: u.email,
        phone: phoneStr,
        registered: true,
        loyaltyPoints: u.loyaltyPoints,
        membershipTier: u.membershipTier,
        lastVisitAt: u.createdAt.toISOString(),
      });
    }

    const userById = new Map(allUsers.map((u) => [u.id, u]));

    for (const o of allOrders) {
      if (o.status === 'CANCELLED') continue;
      const linkedUser = o.customerUserId ? userById.get(o.customerUserId) : null;
      const cleanPhone = (o.guestPhone || linkedUser?.phone || '').replace(/\s+/g, '');
      const key = cleanPhone
        ? `phone:${cleanPhone}`
        : linkedUser
          ? `user:${linkedUser.id}`
          : `guest:${(o.guestName || 'Guest').toLowerCase()}`;

      const entry = upsert(key, {
        name: o.guestName || linkedUser?.displayName || 'Dine-In Guest',
        email: linkedUser?.email || '',
        phone: o.guestPhone || linkedUser?.phone || '',
        registered: Boolean(linkedUser),
        loyaltyPoints: linkedUser?.loyaltyPoints || 0,
        membershipTier: linkedUser?.membershipTier || 'GUEST',
      });

      entry.totalOrders += 1;
      const linkedPayments = allPayments.filter(
        (p) => p.orderId === o.id || (o.sessionId && p.sessionId === o.sessionId)
      );
      if (linkedPayments.some((p) => p.status === 'VERIFIED')) {
        entry.liveSpent = Number((entry.liveSpent + Number(o.totalAmount)).toFixed(2));
      } else if (linkedPayments.some((p) => p.status === 'DEMO_PAID')) {
        entry.demoSpent = Number((entry.demoSpent + Number(o.totalAmount)).toFixed(2));
      }
      const orderTs = new Date(o.createdAt).toISOString();
      if (!entry.lastVisitAt || orderTs > entry.lastVisitAt) {
        entry.lastVisitAt = orderTs;
      }
    }

    for (const r of allReservations) {
      const cleanPhone = (r.customerPhone || '').replace(/\s+/g, '');
      const key = cleanPhone ? `phone:${cleanPhone}` : `guest:${r.customerName.toLowerCase()}`;
      const entry = upsert(key, {
        name: r.customerName,
        email: r.customerEmail || '',
        phone: r.customerPhone || '',
      });
      entry.reservationCount += 1;
      const ts = new Date(r.createdAt).toISOString();
      if (!entry.lastVisitAt || ts > entry.lastVisitAt) {
        entry.lastVisitAt = ts;
      }
    }

    const customers = Array.from(map.values()).sort(
      (a, b) => (b.lastVisitAt || '').localeCompare(a.lastVisitAt || '')
    );

    res.json({ customers });
  } catch (error) {
    console.error('Customers fetch failed:', error);
    res.status(500).json({ error: 'Unable to load customer directory.' });
  }
});

// Operating Expenses CRUD (Owner writes, Management views)
app.get('/api/admin/expenses', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db.select().from(expenses).orderBy(desc(expenses.expenseDate), desc(expenses.createdAt)).limit(200);
    const total = list.reduce((s, e) => s + Number(e.amount), 0);
    res.json({ expenses: list, totalExpenses: Number(total.toFixed(2)) });
  } catch (error) {
    console.error('Fetch expenses failed:', error);
    res.status(500).json({ error: 'Unable to load operating expenses.' });
  }
});

app.post('/api/admin/expenses', requireAuth, requireRoles(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 120);
    const amount = Number(b.amount);
    if (!title || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Expense title and positive amount are required.' });
    }
    const [created] = await db
      .insert(expenses)
      .values({
        title,
        category: String(b.category || 'Supplies').trim().slice(0, 40),
        amount: amount.toFixed(2),
        expenseDate: String(b.expenseDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
        paymentMethod: String(b.paymentMethod || 'UPI').trim().slice(0, 30),
        notes: String(b.notes || '').trim().slice(0, 300),
        recordedByUserId: req.dbUser!.id,
      })
      .returning();
    await logAudit(req, 'CREATE_EXPENSE', 'expense', String(created.id), {
      title: created.title,
      amount: Number(created.amount),
      category: created.category,
    });
    res.status(201).json({ expense: created });
  } catch (error) {
    console.error('Create expense failed:', error);
    res.status(500).json({ error: 'Unable to record expense.' });
  }
});

app.delete('/api/admin/expenses/:id', requireAuth, requireRoles(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(expenses).where(eq(expenses.id, id)).returning();
    if (!deleted) {
      return res.status(404).json({ error: 'Expense record not found.' });
    }
    await logAudit(req, 'DELETE_EXPENSE', 'expense', String(id), { title: deleted.title });
    res.json({ success: true, id });
  } catch (error) {
    console.error('Delete expense failed:', error);
    res.status(500).json({ error: 'Unable to delete expense.' });
  }
});

app.post('/api/admin/staff/schedules', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req, res) => {
  try {
    const { userId, shiftDate, shiftLabel, startTime, endTime, attendanceStatus = 'SCHEDULED', assignedTask = '' } =
      req.body || {};
    if (!userId || !shiftDate || !shiftLabel) {
      return res.status(400).json({ error: 'Staff member, date, and shift are required.' });
    }
    const [created] = await db
      .insert(staffSchedules)
      .values({
        userId: Number(userId),
        shiftDate: String(shiftDate),
        shiftLabel: String(shiftLabel),
        startTime: String(startTime || '09:00'),
        endTime: String(endTime || '17:00'),
        attendanceStatus: String(attendanceStatus),
        assignedTask: String(assignedTask),
      })
      .returning();
    res.status(201).json({ schedule: created });
  } catch (error) {
    console.error('Create schedule failed:', error);
    res.status(500).json({ error: 'Unable to save staff shift.' });
  }
});

// Reviews Owner Reply & Complaints
app.post(
  '/api/admin/reviews/:id/reply',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const reply = String(req.body?.reply || '').trim();
      if (!reply) {
        return res.status(400).json({ error: 'Reply text is required.' });
      }
      const [updated] = await db
        .update(reviews)
        .set({ ownerReply: reply.slice(0, 600), ownerRepliedAt: new Date() })
        .where(eq(reviews.id, id))
        .returning();
      res.json({ review: updated });
    } catch (error) {
      console.error('Review reply failed:', error);
      res.status(500).json({ error: 'Unable to post reply.' });
    }
  }
);

app.get('/api/admin/complaints', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db.select().from(complaints).orderBy(desc(complaints.createdAt)).limit(50);
    const inquiries = await db.select().from(contactInquiries).orderBy(desc(contactInquiries.createdAt)).limit(50);
    res.json({ complaints: list, inquiries });
  } catch (error) {
    console.error('Complaints fetch failed:', error);
    res.status(500).json({ error: 'Unable to load complaints.' });
  }
});

app.patch('/api/admin/complaints/:id', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, resolutionNotes } = req.body || {};
    const [updated] = await db
      .update(complaints)
      .set({
        status: status || 'RESOLVED',
        resolutionNotes: String(resolutionNotes || ''),
      })
      .where(eq(complaints.id, id))
      .returning();
    res.json({ complaint: updated });
  } catch (error) {
    console.error('Complaint update failed:', error);
    res.status(500).json({ error: 'Unable to update complaint.' });
  }
});

// Coupons CRUD
app.get('/api/admin/coupons', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db.select().from(coupons).orderBy(coupons.id);
    res.json({ coupons: list });
  } catch (error) {
    console.error('Coupons fetch failed:', error);
    res.status(500).json({ error: 'Unable to load coupons.' });
  }
});

app.post('/api/admin/coupons', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req, res) => {
  try {
    const b = req.body || {};
    const [created] = await db
      .insert(coupons)
      .values({
        code: String(b.code || '').trim().toUpperCase(),
        description: String(b.description || ''),
        discountType: b.discountType === 'FLAT' ? 'FLAT' : 'PERCENT',
        discountValue: Number(b.discountValue || 10).toFixed(2),
        minOrderAmount: Number(b.minOrderAmount || 0).toFixed(2),
        maxDiscount: Number(b.maxDiscount || 200).toFixed(2),
        isActive: true,
      })
      .returning();
    res.status(201).json({ coupon: created });
  } catch (error) {
    console.error('Coupon create error:', error);
    res.status(500).json({ error: 'Unable to create coupon.' });
  }
});

// Verified Operational Analytics & Audit Logs (Real Database Figures ONLY — Owner & Manager ONLY)
app.get('/api/admin/analytics', requireAuth, requireRoles(MANAGEMENT_ROLES), async (_req, res) => {
  try {
    await ensureSeeded();
    const [
      allOrders,
      allOrderItems,
      allPayments,
      allTables,
      allIngredients,
      allReviews,
      allInventoryTx,
      allExpenses,
      recentAudits,
    ] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(payments),
      db.select().from(diningTables),
      db.select().from(ingredients),
      db.select().from(reviews),
      db.select().from(inventoryTransactions),
      db.select().from(expenses),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
    ]);

    const allWastage = allInventoryTx.filter((t) => t.type === 'WASTAGE');
    const allPurchases = allInventoryTx.filter((t) => t.type === 'PURCHASE' && Number(t.quantityDelta) > 0);

    const todayStr = new Date().toISOString().slice(0, 10);
    const nonCancelledOrders = allOrders.filter((o) => o.status !== 'CANCELLED');
    const todayOrders = nonCancelledOrders.filter(
      (o) => new Date(o.createdAt).toISOString().slice(0, 10) === todayStr
    );

    const verifiedPayments = allPayments.filter((p) => p.status === 'VERIFIED');
    const todayPayments = verifiedPayments.filter(
      (p) => new Date(p.paidAt).toISOString().slice(0, 10) === todayStr
    );

    const totalRevenue = verifiedPayments.reduce((s, p) => s + Number(p.amount), 0);
    const todaySales = todayPayments.reduce((s, p) => s + Number(p.amount), 0);
    const orderGrossValue = nonCancelledOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
    const averageOrderValue =
      nonCancelledOrders.length > 0 ? orderGrossValue / nonCancelledOrders.length : 0;

    // Real expenses = explicit operating expenses + recorded inventory purchases
    const operatingExpenseTotal = allExpenses.reduce((s, e) => s + Number(e.amount), 0);
    const purchaseExpenseTotal = allPurchases.reduce(
      (s, t) => s + Math.abs(Number(t.quantityDelta)) * Number(t.unitCost),
      0
    );
    const totalExpenses = operatingExpenseTotal + purchaseExpenseTotal;

    const todayOperatingExpenses = allExpenses
      .filter((e) => e.expenseDate === todayStr)
      .reduce((s, e) => s + Number(e.amount), 0);
    const todayPurchaseExpenses = allPurchases
      .filter((t) => new Date(t.createdAt).toISOString().slice(0, 10) === todayStr)
      .reduce((s, t) => s + Math.abs(Number(t.quantityDelta)) * Number(t.unitCost), 0);
    const todayExpenses = todayOperatingExpenses + todayPurchaseExpenses;

    const netProfit = totalRevenue - totalExpenses;
    const todayProfit = todaySales - todayExpenses;

    const pendingOrders = allOrders.filter((o) => ['NEW', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status));
    const completedOrders = allOrders.filter((o) => o.status === 'SERVED');
    const activeTables = allTables.filter((t) => t.status !== 'AVAILABLE' && t.status !== 'CLEANING');

    // Popular dishes from actual orderItems
    const dishMap = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const line of allOrderItems) {
      const prev = dishMap.get(line.itemName) || { name: line.itemName, quantity: 0, revenue: 0 };
      prev.quantity += line.quantity;
      prev.revenue += Number(line.lineTotal);
      dishMap.set(line.itemName, prev);
    }
    const popularDishes = Array.from(dishMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 8);

    // Hourly revenue buckets for today
    const hourlyBuckets = Array.from({ length: 16 }, (_, idx) => {
      const hour = idx + 7; // 07:00 to 22:00
      return {
        hour: `${String(hour).padStart(2, '0')}:00`,
        orders: 0,
        revenue: 0,
      };
    });
    for (const o of todayOrders) {
      const hr = new Date(o.createdAt).getHours();
      const bucket = hourlyBuckets.find((b) => Number(b.hour.slice(0, 2)) === hr);
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue = Number((bucket.revenue + Number(o.totalAmount)).toFixed(2));
      }
    }

    const lowStockAlerts = allIngredients
      .filter((i) => Number(i.currentStock) <= Number(i.reorderLevel))
      .map((i) => ({
        id: i.id,
        name: i.name,
        currentStock: Number(i.currentStock),
        reorderLevel: Number(i.reorderLevel),
        unit: i.unit,
      }));

    // Delayed order detection (> estimatedPrepMins + 5 mins while still preparing)
    const nowMs = Date.now();
    const delayedOrders = pendingOrders
      .filter((o) => {
        const elapsedMins = (nowMs - new Date(o.createdAt).getTime()) / 60_000;
        return elapsedMins > o.estimatedPrepMins + 5;
      })
      .map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        elapsedMins: Math.round((nowMs - new Date(o.createdAt).getTime()) / 60_000),
      }));

    const avgSatisfaction =
      allReviews.length > 0
        ? Number((allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length).toFixed(1))
        : null;

    const demoPaid = allPayments.filter((p) => p.status === 'DEMO_PAID');
    const demoFailed = allPayments.filter((p) => p.status === 'DEMO_FAILED');
    const demoPaidVolume = demoPaid.reduce((s, p) => s + Number(p.amount), 0);

    res.json({
      verifiedMetrics: {
        todaySales: Number(todaySales.toFixed(2)),
        totalVerifiedRevenue: Number(totalRevenue.toFixed(2)),
        totalExpenses: Number(totalExpenses.toFixed(2)),
        todayExpenses: Number(todayExpenses.toFixed(2)),
        netProfit: Number(netProfit.toFixed(2)),
        todayProfit: Number(todayProfit.toFixed(2)),
        orderGrossValue: Number(orderGrossValue.toFixed(2)),
        totalOrders: nonCancelledOrders.length,
        todayOrdersCount: todayOrders.length,
        activeTablesCount: activeTables.length,
        totalTablesCount: allTables.length,
        pendingOrdersCount: pendingOrders.length,
        completedOrdersCount: completedOrders.length,
        averageOrderValue: Number(averageOrderValue.toFixed(2)),
        avgSatisfaction,
        platformReviewsCount: allReviews.length,
        wastageIncidents: allWastage.length,
      },
      demoMetrics: {
        demoPaidCount: demoPaid.length,
        demoPaidVolume: Number(demoPaidVolume.toFixed(2)),
        demoFailedCount: demoFailed.length,
      },
      popularDishes,
      hourlyTrend: hourlyBuckets,
      lowStockAlerts,
      delayedOrders,
      auditLogs: recentAudits,
    });
  } catch (error) {
    console.error('Analytics fetch failed:', error);
    res.status(500).json({ error: 'Unable to load analytics.' });
  }
});

// Sales Reports & Financial Analytics (Daily / Weekly / Monthly — Owner & Manager ONLY)
app.get('/api/admin/reports', requireAuth, requireRoles(MANAGEMENT_ROLES), async (req, res) => {
  try {
    await ensureSeeded();
    const rawPeriod = String(req.query.period || 'daily').toLowerCase();
    const period: 'daily' | 'weekly' | 'monthly' =
      rawPeriod === 'weekly' ? 'weekly' : rawPeriod === 'monthly' ? 'monthly' : 'daily';

    const [allOrders, allOrderItems, allMenuItems, allCategories, allPayments, allExpenses, allPurchases] =
      await Promise.all([
        db.select().from(orders),
        db.select().from(orderItems),
        db.select().from(menuItems),
        db.select().from(menuCategories),
        db.select().from(payments),
        db.select().from(expenses),
        db.select().from(inventoryTransactions).where(eq(inventoryTransactions.type, 'PURCHASE')),
      ]);

    const now = new Date();
    type Bucket = {
      key: string;
      label: string;
      orders: number;
      liveRevenue: number;
      demoRevenue: number;
      expenses: number;
      profit: number;
    };

    const buckets: Bucket[] = [];
    const bucketIndex = new Map<string, Bucket>();

    if (period === 'daily') {
      // Last 14 days
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        const b: Bucket = { key, label, orders: 0, liveRevenue: 0, demoRevenue: 0, expenses: 0, profit: 0 };
        buckets.push(b);
        bucketIndex.set(key, b);
      }
    } else if (period === 'weekly') {
      // Last 8 weeks (Monday-based ISO week keys)
      const getWeekStart = (dt: Date) => {
        const copy = new Date(dt);
        const day = copy.getDay();
        const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
        copy.setDate(diff);
        return copy.toISOString().slice(0, 10);
      };
      for (let i = 7; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i * 7);
        const key = getWeekStart(d);
        const label = `Wk ${new Date(key).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`;
        const b: Bucket = { key, label, orders: 0, liveRevenue: 0, demoRevenue: 0, expenses: 0, profit: 0 };
        buckets.push(b);
        bucketIndex.set(key, b);
      }
    } else {
      // Last 6 months
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        const b: Bucket = { key, label, orders: 0, liveRevenue: 0, demoRevenue: 0, expenses: 0, profit: 0 };
        buckets.push(b);
        bucketIndex.set(key, b);
      }
    }

    const toBucketKey = (dt: Date | string): string => {
      const d = new Date(dt);
      if (period === 'daily') return d.toISOString().slice(0, 10);
      if (period === 'monthly') return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const copy = new Date(d);
      const day = copy.getDay();
      const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
      copy.setDate(diff);
      return copy.toISOString().slice(0, 10);
    };

    for (const o of allOrders) {
      if (o.status === 'CANCELLED') continue;
      const b = bucketIndex.get(toBucketKey(o.createdAt));
      if (b) b.orders += 1;
    }

    const methodMap = new Map<string, { method: string; liveAmount: number; demoAmount: number; count: number }>();
    for (const p of allPayments) {
      if (p.status !== 'VERIFIED' && p.status !== 'DEMO_PAID') continue;
      const b = bucketIndex.get(toBucketKey(p.paidAt));
      const amt = Number(p.amount);
      if (b) {
        if (p.status === 'VERIFIED') b.liveRevenue = Number((b.liveRevenue + amt).toFixed(2));
        if (p.status === 'DEMO_PAID') b.demoRevenue = Number((b.demoRevenue + amt).toFixed(2));
      }
      const m = methodMap.get(p.method) || { method: p.method, liveAmount: 0, demoAmount: 0, count: 0 };
      m.count += 1;
      if (p.status === 'VERIFIED') m.liveAmount = Number((m.liveAmount + amt).toFixed(2));
      if (p.status === 'DEMO_PAID') m.demoAmount = Number((m.demoAmount + amt).toFixed(2));
      methodMap.set(p.method, m);
    }

    for (const e of allExpenses) {
      const b = bucketIndex.get(toBucketKey(e.expenseDate));
      if (b) b.expenses = Number((b.expenses + Number(e.amount)).toFixed(2));
    }
    for (const t of allPurchases) {
      const cost = Math.abs(Number(t.quantityDelta)) * Number(t.unitCost);
      const b = bucketIndex.get(toBucketKey(t.createdAt));
      if (b) b.expenses = Number((b.expenses + cost).toFixed(2));
    }

    for (const b of buckets) {
      b.profit = Number((b.liveRevenue - b.expenses).toFixed(2));
    }

    // Category sales breakdown
    const catById = new Map(allCategories.map((c) => [c.id, c.name]));
    const itemCatMap = new Map(allMenuItems.map((m) => [m.id, catById.get(m.categoryId) || 'Other']));
    const catSalesMap = new Map<string, { category: string; quantity: number; revenue: number }>();
    for (const line of allOrderItems) {
      const cat = line.menuItemId ? itemCatMap.get(line.menuItemId) || 'Other' : 'Other';
      const prev = catSalesMap.get(cat) || { category: cat, quantity: 0, revenue: 0 };
      prev.quantity += line.quantity;
      prev.revenue = Number((prev.revenue + Number(line.lineTotal)).toFixed(2));
      catSalesMap.set(cat, prev);
    }

    const summary = {
      orders: buckets.reduce((s, b) => s + b.orders, 0),
      liveRevenue: Number(buckets.reduce((s, b) => s + b.liveRevenue, 0).toFixed(2)),
      demoRevenue: Number(buckets.reduce((s, b) => s + b.demoRevenue, 0).toFixed(2)),
      expenses: Number(buckets.reduce((s, b) => s + b.expenses, 0).toFixed(2)),
      profit: Number(buckets.reduce((s, b) => s + b.profit, 0).toFixed(2)),
    };

    res.json({
      period,
      summary,
      series: buckets,
      paymentMethods: Array.from(methodMap.values()).sort(
        (a, b) => b.liveAmount + b.demoAmount - (a.liveAmount + a.demoAmount)
      ),
      categorySales: Array.from(catSalesMap.values()).sort((a, b) => b.revenue - a.revenue),
    });
  } catch (error) {
    console.error('Reports generation failed:', error);
    res.status(500).json({ error: 'Unable to generate sales report.' });
  }
});

// AI Operational Forecasting (Strictly labeled separate from verified sales)
app.post(
  '/api/admin/ai-insights',
  requireAuth,
  requireRoles(MANAGEMENT_ROLES),
  async (_req, res) => {
    try {
      await ensureSeeded();
      const allOrders = await db.select().from(orders).where(ne(orders.status, 'CANCELLED'));
      const allOrderItems = await db.select().from(orderItems);
      const allIngredients = await db.select().from(ingredients);
      const allTables = await db.select().from(diningTables);
      const wastage = await db
        .select()
        .from(inventoryTransactions)
        .where(eq(inventoryTransactions.type, 'WASTAGE'));

      const dishMap = new Map<string, { name: string; quantity: number; revenue: number }>();
      for (const line of allOrderItems) {
        const prev = dishMap.get(line.itemName) || { name: line.itemName, quantity: 0, revenue: 0 };
        prev.quantity += line.quantity;
        prev.revenue += Number(line.lineTotal);
        dishMap.set(line.itemName, prev);
      }

      const insights = await getAiOperationalInsights({
        totalOrders: allOrders.length,
        totalRevenue: allOrders.reduce((s, o) => s + Number(o.totalAmount), 0),
        topDishes: Array.from(dishMap.values()).sort((a, b) => b.quantity - a.quantity).slice(0, 6),
        lowStockItems: allIngredients
          .filter((i) => Number(i.currentStock) <= Number(i.reorderLevel))
          .map((i) => ({
            name: i.name,
            currentStock: Number(i.currentStock),
            reorderLevel: Number(i.reorderLevel),
            unit: i.unit,
          })),
        activeTableCount: allTables.filter((t) => t.status !== 'AVAILABLE').length,
        totalTableCount: allTables.length,
        wastageCount: wastage.length,
      });

      res.json({
        label: 'AI_FORECAST_ESTIMATE',
        generatedAt: new Date().toISOString(),
        insights,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to generate AI operational insights.';
      console.error('AI insights error:', error);
      res.status(500).json({ error: msg });
    }
  }
);

// ==================== STATIC / VITE SERVING ====================

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.use(express.static(distPath, {
      maxAge: '1y',
      immutable: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Venkatgiri Restaurant Platform listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
