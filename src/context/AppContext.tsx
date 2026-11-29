import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { Language, TRANSLATIONS, TranslationDict } from '../i18n/translations';
import { MenuCategory, MenuItem, RestaurantProfile, StaffUser } from '../types';

export interface WsMessage {
  event: string;
  payload?: unknown;
  timestamp?: string;
}

type WsListener = (msg: WsMessage) => void;

export interface OwnerSetupPayload {
  displayName: string;
  email: string;
  username?: string;
  password: string;
}

interface AppContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: TranslationDict;
  restaurant: RestaurantProfile | null;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  loadingBootstrap: boolean;
  refreshBootstrap: () => Promise<void>;
  firebaseUser: FirebaseUser | null;
  dbUser: StaffUser | null;
  authLoading: boolean;
  signInWithCredentials: (
    identifier: string,
    password: string,
    portal: 'admin' | 'staff'
  ) => Promise<StaffUser>;
  setupOwnerAccount: (payload: OwnerSetupPayload) => Promise<StaffUser>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshUser: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  subscribeWs: (listener: WsListener) => () => void;
  wsConnected: boolean;
  openQrModal: () => void;
  closeQrModal: () => void;
  qrModalOpen: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguage] = useState<Language>('en');
  const [restaurant, setRestaurant] = useState<RestaurantProfile | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUser] = useState<StaffUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Store auth tokens strictly in memory (never localStorage or sessionStorage)
  const sessionTokenRef = useRef<string | null>(null);
  const firebaseTokenRef = useRef<string | null>(null);
  const wsListenersRef = useRef<Set<WsListener>>(new Set());

  const apiFetch = useCallback(async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    if (sessionTokenRef.current) {
      headers.set('Authorization', `Bearer ${sessionTokenRef.current}`);
    } else if (auth.currentUser) {
      const freshToken = await auth.currentUser.getIdToken();
      firebaseTokenRef.current = freshToken;
      headers.set('Authorization', `Bearer ${freshToken}`);
    } else if (firebaseTokenRef.current) {
      headers.set('Authorization', `Bearer ${firebaseTokenRef.current}`);
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const [restRes, menuRes] = await Promise.all([
        fetch('/api/restaurant').then((r) => r.json()),
        fetch('/api/menu').then((r) => r.json()),
      ]);
      if (restRes && restRes.name) setRestaurant(restRes);
      if (menuRes && Array.isArray(menuRes.categories)) setCategories(menuRes.categories);
      if (menuRes && Array.isArray(menuRes.items)) setMenuItems(menuRes.items);
    } catch (err) {
      console.error('Bootstrap fetch error:', err);
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  // Customer Firebase Auth listener (never overwrites an active Owner/Staff credential session)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (sessionTokenRef.current) {
        setAuthLoading(false);
        return;
      }
      if (!user) {
        firebaseTokenRef.current = null;
        setDbUser(null);
        setAuthLoading(false);
        return;
      }
      try {
        const token = await user.getIdToken();
        firebaseTokenRef.current = token;
        const data = await apiFetch<{ user: StaffUser }>('/api/auth/me');
        if (!sessionTokenRef.current) {
          setDbUser(data.user);
        }
      } catch (err) {
        console.error('Failed to sync DB user profile:', err);
        if (!sessionTokenRef.current) {
          setDbUser(null);
        }
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, [apiFetch]);

  // Real-time WebSocket connection with automatic reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      try {
        ws = new WebSocket(url);
        ws.onopen = () => setWsConnected(true);
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data) as WsMessage;
            wsListenersRef.current.forEach((fn) => fn(parsed));
          } catch {
            // ignore non-json frames
          }
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (!unmounted) {
            reconnectTimer = window.setTimeout(connect, 3500);
          }
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const subscribeWs = useCallback((listener: WsListener) => {
    wsListenersRef.current.add(listener);
    return () => {
      wsListenersRef.current.delete(listener);
    };
  }, []);

  const signInWithCredentials = useCallback(
    async (identifier: string, password: string, portal: 'admin' | 'staff'): Promise<StaffUser> => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, portal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Invalid credentials.');
      }
      sessionTokenRef.current = data.token;
      setDbUser(data.user);
      setAuthLoading(false);
      return data.user as StaffUser;
    },
    []
  );

  const setupOwnerAccount = useCallback(async (payload: OwnerSetupPayload): Promise<StaffUser> => {
    const res = await fetch('/api/auth/setup-owner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Unable to set up owner account.');
    }
    sessionTokenRef.current = data.token;
    setDbUser(data.user);
    setAuthLoading(false);
    return data.user as StaffUser;
  }, []);

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      const data = await apiFetch<{ success: boolean; token?: string; user?: StaffUser }>(
        '/api/auth/change-password',
        {
          method: 'PATCH',
          body: JSON.stringify({ currentPassword, newPassword }),
        }
      );
      if (data.token) {
        sessionTokenRef.current = data.token;
      }
      if (data.user) {
        setDbUser(data.user);
      }
    },
    [apiFetch]
  );

  const signOutUser = useCallback(async () => {
    const activeToken = sessionTokenRef.current;
    sessionTokenRef.current = null;
    firebaseTokenRef.current = null;
    setDbUser(null);

    if (activeToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      } catch {
        // Ignore network errors on logout cleanup
      }
    }

    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore Firebase sign-out cleanup error
      }
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!sessionTokenRef.current && !auth.currentUser) return;
    const data = await apiFetch<{ user: StaffUser }>('/api/auth/me');
    setDbUser(data.user);
  }, [apiFetch]);

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        t: TRANSLATIONS[language],
        restaurant,
        categories,
        menuItems,
        loadingBootstrap,
        refreshBootstrap,
        firebaseUser,
        dbUser,
        authLoading,
        signInWithCredentials,
        setupOwnerAccount,
        changeOwnPassword,
        signOutUser,
        refreshUser,
        apiFetch,
        subscribeWs,
        wsConnected,
        openQrModal: () => setQrModalOpen(true),
        closeQrModal: () => setQrModalOpen(false),
        qrModalOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
