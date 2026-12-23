import React, { useState, useEffect } from 'react';
import { Lock, Eye, EyeOff, ShieldCheck, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useShop } from '../context/ShopContext';
import { BRAND_CONFIG } from '../data/brandConfig';

export const AdminLoginPage: React.FC = () => {
  const { navigate } = useShop();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retryAfterSecs, setRetryAfterSecs] = useState(0);

  // Countdown timer for rate-limited lockout
  useEffect(() => {
    if (retryAfterSecs <= 0) return;
    const t = setInterval(() => {
      setRetryAfterSecs((s) => {
        if (s <= 1) { clearInterval(t); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [retryAfterSecs]);

  // If a valid token already exists in session, skip login and go straight to dashboard
  useEffect(() => {
    const token = sessionStorage.getItem('swl_admin_token');
    if (!token) return;
    fetch('/api/admin/verify-session', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.valid) navigate('admin_dashboard');
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (retryAfterSecs > 0) return;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      // Handle rate limiting
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '900', 10);
        setRetryAfterSecs(retryAfter);
        const mins = Math.ceil(retryAfter / 60);
        setError(`Too many failed attempts. Please try again in ${mins} minute${mins !== 1 ? 's' : ''}.`);
        setLoading(false);
        return;
      }

      const data = await res.json();

      if (res.ok && data.token) {
        sessionStorage.setItem('swl_admin_token', data.token);
        navigate('admin_dashboard');
      } else {
        setError(data.error || 'Invalid credentials. Please check your username and password.');
      }
    } catch {
      setError('Unable to connect to server. Please check that the development server is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex antialiased selection:bg-[#344036] selection:text-white">
      {/* ── Left Brand Panel (desktop only) ────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-1/2 xl:w-[56%] bg-[#181818] flex-col justify-between p-12 relative overflow-hidden">
        {/* Subtle decorative pattern */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `repeating-linear-gradient(
              45deg,
              #FAF8F5 0px,
              #FAF8F5 1px,
              transparent 1px,
              transparent 40px
            )`,
          }}
        />

        {/* Logo in panel */}
        <div className="relative z-10">
          <div className="bg-[#FAF8F5] rounded-xl p-3 inline-block shadow-lg">
            <img
              src="/src/assets/images/stitchwell_lane_logo.jpg"
              alt="StitchwellLane"
              className="h-14 w-auto object-contain"
            />
          </div>
        </div>

        {/* Center Brand Copy */}
        <div className="relative z-10 space-y-6">
          <div className="space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#889B8C]">
              Owner & Manager Portal
            </span>
            <h2 className="text-4xl xl:text-5xl font-editorial font-bold text-white leading-tight">
              Atelier<br />Management<br />Console
            </h2>
          </div>
          <p className="text-sm text-[#A8A196] leading-relaxed max-w-sm">
            Manage garment collections, live inventory, customer orders, INR pricing, and promotional campaigns for StitchwellLane Apparel.
          </p>

          {/* Feature list */}
          <div className="space-y-2.5 pt-4">
            {[
              'Product catalog & variant inventory',
              'Customer orders & courier dispatch',
              'Razorpay transaction audit',
              'Coupons & promotional pricing',
              'Client inquiry management',
            ].map((feat) => (
              <div key={feat} className="flex items-center gap-3 text-xs text-[#C5BBAA]">
                <div className="w-1.5 h-1.5 rounded-full bg-[#889B8C] shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom footer in brand panel */}
        <div className="relative z-10 text-[11px] text-[#736E66]">
          © 2026 StitchwellLane Apparel Pvt. Ltd. · {BRAND_CONFIG.seller.city}, {BRAND_CONFIG.seller.state}
        </div>
      </div>

      {/* ── Right Login Form Panel ───────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-16">
        {/* Top nav */}
        <div className="flex justify-between items-center">
          {/* Mobile logo */}
          <div className="lg:hidden">
            <BrandLogo size="sm" />
          </div>

          <button
            onClick={() => navigate('home')}
            className="ml-auto flex items-center gap-2 text-xs font-semibold text-[#524E47] hover:text-[#181818] transition-colors py-2 px-3 rounded-lg border border-[#E8E2D6] bg-white shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Storefront</span>
          </button>
        </div>

        {/* Login Card */}
        <div className="w-full max-w-md mx-auto">
          {/* Header */}
          <div className="mb-8 space-y-2">
            <div className="inline-flex p-2.5 rounded-xl bg-[#181818] text-white mb-3 shadow-md">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-3xl font-editorial font-bold text-[#181818]">
              Admin Portal
            </h1>
            <p className="text-sm text-[#666056]">
              Sign in to manage your store
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* Username */}
            <div>
              <label
                htmlFor="admin-username"
                className="block text-xs font-semibold uppercase tracking-wider text-[#524E47] mb-1.5"
              >
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={loading || retryAfterSecs > 0}
                placeholder="Enter your admin username"
                className="w-full px-4 py-3 bg-white border border-[#D5CBB9] rounded-xl text-sm text-[#181818] placeholder-[#A8A196] focus:outline-none focus:border-[#181818] focus:ring-2 focus:ring-[#181818]/10 transition-all disabled:bg-[#FAF8F5] disabled:cursor-not-allowed"
              />
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#524E47] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading || retryAfterSecs > 0}
                  placeholder="Enter your password"
                  className="w-full px-4 py-3 pr-12 bg-white border border-[#D5CBB9] rounded-xl text-sm text-[#181818] placeholder-[#A8A196] focus:outline-none focus:border-[#181818] focus:ring-2 focus:ring-[#181818]/10 transition-all disabled:bg-[#FAF8F5] disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#888073] hover:text-[#181818] transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                </button>
              </div>
            </div>

            {/* Error message */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{error}</p>
                  {retryAfterSecs > 0 && (
                    <p className="mt-1 text-rose-600">
                      Retry available in{' '}
                      <span className="font-mono font-bold">
                        {Math.floor(retryAfterSecs / 60)}:{String(retryAfterSecs % 60).padStart(2, '0')}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Submit button */}
            <button
              type="submit"
              disabled={loading || retryAfterSecs > 0 || !username.trim() || !password}
              className="w-full py-3.5 bg-[#181818] text-white text-sm font-semibold rounded-xl hover:bg-[#2C2C2C] disabled:bg-[#888073] disabled:cursor-not-allowed transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Authenticating…</span>
                </>
              ) : retryAfterSecs > 0 ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Locked — wait {Math.ceil(retryAfterSecs / 60)} min</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Sign In to Admin Portal</span>
                </>
              )}
            </button>
          </form>

          {/* Security notice */}
          <div className="mt-8 pt-6 border-t border-[#E8E2D6] space-y-1 text-center">
            <p className="text-[11px] text-[#A8A196]">
              Session protected with HMAC-SHA256 authentication tokens.
            </p>
            <p className="text-[11px] text-[#A8A196]">
              All admin activity is server-side verified. Tokens expire in 24 hours.
            </p>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="text-[11px] text-[#A8A196] text-center mt-6">
          © 2026 StitchwellLane Apparel Pvt. Ltd. · Authorised Personnel Only
        </div>
      </div>
    </div>
  );
};
