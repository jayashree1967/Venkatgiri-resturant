import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

interface CredentialAuthCardProps {
  portal: 'admin' | 'staff';
}

export const CredentialAuthCard: React.FC<CredentialAuthCardProps> = ({ portal }) => {
  const { signInWithCredentials, setupOwnerAccount } = useApp();

  const [checkingSetup, setCheckingSetup] = useState(portal === 'admin');
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false);

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run Owner setup form state
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerUsername, setOwnerUsername] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerConfirmPassword, setOwnerConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (portal !== 'admin') return;
    let active = true;
    fetch('/api/auth/setup-status')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setNeedsOwnerSetup(Boolean(data?.needsOwnerSetup));
      })
      .catch(() => {
        if (!active) return;
        setNeedsOwnerSetup(false);
      })
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, [portal]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Please enter your email or username and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithCredentials(identifier.trim(), password, portal);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!ownerName.trim() || !ownerEmail.trim()) {
      setError('Please enter the Restaurant Owner full name and email address.');
      return;
    }
    if (ownerPassword.length < 8) {
      setError('Owner password must be at least 8 characters long.');
      return;
    }
    if (ownerPassword !== ownerConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await setupOwnerAccount({
        displayName: ownerName.trim(),
        email: ownerEmail.trim(),
        username: ownerUsername.trim() || undefined,
        password: ownerPassword,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to configure Owner account.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingSetup) {
    return (
      <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center p-4 text-xs text-[#9C9186]">
        Checking Venkatgiri administration access...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0D0C0B] text-[#FAF7F2] flex items-center justify-center p-4">
      <div className="max-w-md w-full p-8 bg-[#161412] border border-[#2C2722] rounded-xl space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#C27832]/15 text-[#E2B072] flex items-center justify-center">
            {portal === 'admin' ? (
              needsOwnerSetup ? (
                <KeyRound className="w-6 h-6" />
              ) : (
                <BarChart3 className="w-6 h-6" />
              )
            ) : (
              <ShieldCheck className="w-6 h-6" />
            )}
          </div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#C27832]">
            {portal === 'admin'
              ? 'Venkatgiri Restaurant · Kalaburagi'
              : 'Venkatgiri Restaurant · Shift Portal'}
          </p>
          <h1 className="font-serif text-3xl font-semibold">
            {portal === 'admin'
              ? needsOwnerSetup
                ? 'Set Up Owner Account'
                : 'Owner & Admin Console'
              : 'Staff Dashboard'}
          </h1>
          <p className="text-xs text-[#9C9186] leading-relaxed">
            {portal === 'admin'
              ? needsOwnerSetup
                ? 'Create your Restaurant Owner login credentials once. After setup, you can sign in with your password and create credential accounts for your staff.'
                : 'Sign in with your Restaurant Owner or Manager email/username and password to access orders, menu, billing, staff, and financial reports.'
              : 'Sign in with the email or username and password assigned to you by the Restaurant Owner to access your shift duties.'}
          </p>
        </div>

        {error && (
          <div className="p-3 bg-[#2B1715] border border-[#5B2A25] rounded-lg flex items-start gap-2 text-xs text-[#F4ADA1]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {portal === 'admin' && needsOwnerSetup ? (
          <form onSubmit={handleOwnerSetup} className="space-y-3.5 text-xs">
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Owner Full Name</span>
              <input
                type="text"
                required
                autoComplete="name"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Venkatgiri"
                className="w-full px-3.5 py-2.5 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Owner Login Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@venkatgirirestaurant.in"
                className="w-full px-3.5 py-2.5 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Username (optional)</span>
              <input
                type="text"
                autoComplete="username"
                value={ownerUsername}
                onChange={(e) => setOwnerUsername(e.target.value)}
                placeholder="e.g. owner"
                className="w-full px-3.5 py-2.5 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white font-mono"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Password (min 8 characters)</span>
              <div className="relative">
                <input
                  type={showSetupPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9C9186] hover:text-white cursor-pointer"
                  aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                >
                  {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Confirm Password</span>
              <input
                type={showSetupPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={ownerConfirmPassword}
                onChange={(e) => setOwnerConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#C27832] text-[#141210] text-sm font-semibold rounded-lg hover:bg-[#D58B43] disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              <UserCheck className="w-4 h-4" />
              <span>{submitting ? 'Creating Owner Account...' : 'Create Owner Account & Enter Console'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Email or Username</span>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  portal === 'admin' ? 'owner@venkatgirirestaurant.in or username' : 'Assigned email or username'
                }
                className="w-full px-3.5 py-2.5 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[#C8BFA8]">Password</span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-[#100F0E] border border-[#302B26] focus:border-[#C27832] outline-none rounded-lg text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9C9186] hover:text-white cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#C27832] text-[#141210] text-sm font-semibold rounded-lg hover:bg-[#D58B43] disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Signing In...'
                  : portal === 'admin'
                    ? 'Sign In to Admin Console'
                    : 'Sign In to Staff Dashboard'}
              </span>
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-[#24201C] flex items-center justify-center gap-4 text-xs text-[#9C9186]">
          {portal === 'admin' ? (
            <Link to="/staff" className="hover:text-[#E2B072]">
              Staff Portal →
            </Link>
          ) : (
            <Link to="/admin" className="hover:text-[#E2B072]">
              Owner / Admin Login →
            </Link>
          )}
          <span>·</span>
          <Link to="/" className="hover:text-white">
            ← Public Website
          </Link>
        </div>
      </div>
    </div>
  );
};
