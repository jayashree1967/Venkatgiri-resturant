import crypto from 'crypto';
import { promisify } from 'util';
import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { authSessions, users } from '../db/schema.ts';

const scryptAsync = promisify(crypto.scrypt);

export type UserRole =
  | 'OWNER'
  | 'MANAGER'
  | 'CHEF'
  | 'WAITER'
  | 'INVENTORY_STAFF'
  | 'CASHIER'
  | 'CUSTOMER';

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: 'Restaurant Owner',
  MANAGER: 'Restaurant Manager',
  CHEF: 'Kitchen Staff',
  WAITER: 'Waiter / Service Staff',
  INVENTORY_STAFF: 'Inventory Staff',
  CASHIER: 'Billing Cashier',
  CUSTOMER: 'Customer',
};

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  username: string | null;
  mustChangePassword: boolean;
  displayName: string;
  role: string;
  phone: string | null;
  assignedSection: string | null;
  loyaltyPoints: number;
  membershipTier: string;
  favoriteItemIds: number[];
  isActive: boolean;
  createdAt?: Date | string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
  sessionToken?: string;
}

export const SESSION_TOKEN_PREFIX = 'vg_';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function sanitizeUser(row: typeof users.$inferSelect): DbUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    username: row.username ?? null,
    mustChangePassword: Boolean(row.mustChangePassword),
    displayName: row.displayName,
    role: row.role,
    phone: row.phone ?? '',
    assignedSection: row.assignedSection ?? '',
    loyaltyPoints: row.loyaltyPoints,
    membershipTier: row.membershipTier,
    favoriteItemIds: row.favoriteItemIds || [],
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derived = (await scryptAsync(password, salt, expectedBuf.length)) as Buffer;
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSessionToken(userId: number): Promise<string> {
  const rawToken = `${SESSION_TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authSessions).values({
    tokenHash,
    userId,
    expiresAt,
  });

  return rawToken;
}

export async function revokeSessionToken(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
}

export async function revokeAllUserSessions(userId: number): Promise<void> {
  await db.delete(authSessions).where(eq(authSessions.userId, userId));
}

export async function verifyCredentialSessionToken(rawToken: string): Promise<DbUser | null> {
  if (!rawToken || !rawToken.startsWith(SESSION_TOKEN_PREFIX)) return null;
  const tokenHash = hashSessionToken(rawToken);
  const rows = await db
    .select({
      session: authSessions,
      user: users,
    })
    .from(authSessions)
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(eq(authSessions.tokenHash, tokenHash))
    .limit(1);

  if (rows.length === 0) return null;
  const { session, user } = rows[0];

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await db.delete(authSessions).where(eq(authSessions.id, session.id));
    return null;
  }

  return sanitizeUser(user);
}

// Customer-only Firebase helper (never grants staff or owner privileges automatically)
export async function getOrCreateFirebaseCustomer(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email || '').trim().toLowerCase();
  const displayName = decoded.name || email.split('@')[0] || 'Guest';

  const existingByUid = await db
    .select()
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  if (existingByUid.length > 0) {
    return sanitizeUser(existingByUid[0]);
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      displayName,
      role: 'CUSTOMER',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        displayName,
      },
    })
    .returning();

  return sanitizeUser(created);
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice(7).trim();
  if (!token) return next();

  try {
    if (token.startsWith(SESSION_TOKEN_PREFIX)) {
      const user = await verifyCredentialSessionToken(token);
      if (user && user.isActive) {
        req.dbUser = user;
        req.sessionToken = token;
      }
      return next();
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const customer = await getOrCreateFirebaseCustomer(decoded);
    if (customer.isActive) {
      req.dbUser = customer;
    }
  } catch {
    // Ignore invalid optional tokens
  }
  return next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    if (token.startsWith(SESSION_TOKEN_PREFIX)) {
      const user = await verifyCredentialSessionToken(token);
      if (!user) {
        return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
      }
      if (!user.isActive) {
        return res.status(403).json({ error: 'Your account has been deactivated.' });
      }
      req.dbUser = user;
      req.sessionToken = token;
      return next();
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.dbUser = await getOrCreateFirebaseCustomer(decoded);
    if (!req.dbUser.isActive) {
      return res.status(403).json({ error: 'Your account has been deactivated.' });
    }
    return next();
  } catch (error) {
    console.error('Error verifying authentication token:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRoles = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.dbUser.role as UserRole)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(', ')}.`,
      });
    }
    return next();
  };
};
