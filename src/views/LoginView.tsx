import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Radar,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DEMO_CREDENTIALS } from '../data/constants';
import { useAppContext } from '../providers/AppDataProvider';
import { ToastContainer } from '../components/ToastContainer';

export const LoginView: React.FC = () => {
  const { isDark, toggleTheme, signIn } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/overview';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [resetMessage, setResetMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setResetMessage('');

    const trimmedEmail = email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid municipal email address.');
      return;
    }
    if (password.length < 4) {
      setErrorMessage('Password must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(trimmedEmail, password, rememberMe);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Left Split: Civic Brand Hero (CSS pattern, no SVG map) */}
      <section className="lg:col-span-7 relative bg-light-primary dark:bg-dark-surface-container-lowest text-light-on-primary dark:text-dark-on-surface flex flex-col justify-between p-6 lg:p-10 overflow-hidden min-h-[320px] lg:min-h-screen">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(160, 201, 255, 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(160, 201, 255, 0.35) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-accent-teal/20 blur-3xl pointer-events-none"
        />

        {/* Top Brand Mark */}
        <header className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded bg-accent-teal text-light-on-primary shadow-sm">
              <Radar className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <span className="font-title text-[18px] font-semibold tracking-tight block">
                RoadSense
              </span>
              <span className="font-label text-[12px] font-medium text-light-primary-container">
                Municipal GIS Platform
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-bright/10 hover:bg-light-surface-bright/20 text-light-on-primary transition-colors"
          >
            {isDark ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </header>

        {/* Bottom Tagline & Legend */}
        <div className="relative z-10 max-w-xl space-y-5 pt-14 lg:pt-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-primary/90 dark:bg-dark-surface/90 border border-light-surface-bright/25">
            <span className="w-2 h-2 rounded-full bg-accent-teal" aria-hidden="true" />
            <span className="font-label text-[12px] font-medium text-light-primary-container">
              Automated Transit-Corridor Road Inspection
            </span>
          </div>
          <h1 className="font-display text-[28px] leading-[36px] lg:text-[36px] lg:leading-[44px] font-bold tracking-tight text-balance">
            Every bus is a road inspector
          </h1>
          <p className="font-body text-[15px] leading-[22px] text-light-primary-container/90 text-pretty">
            Onboard edge AI detects potholes and pavement cracks along daily public transit routes,
            storing GPS-tagged evidence offline and syncing batches so engineering teams can verify
            and prioritise municipal repairs.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-severity-high-fill border border-light-on-primary" aria-hidden="true" />
              <span className="font-label text-[12px] font-medium text-light-primary-container">
                High severity
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-severity-medium-fill border border-light-on-primary" aria-hidden="true" />
              <span className="font-label text-[12px] font-medium text-light-primary-container">
                Medium severity
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-severity-low-fill border border-light-on-primary" aria-hidden="true" />
              <span className="font-label text-[12px] font-medium text-light-primary-container">
                Low severity
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Right Split: Sign-in Card */}
      <main className="lg:col-span-5 flex flex-col items-center justify-center p-6 lg:p-8 bg-light-background dark:bg-dark-background">
        <div className="w-full max-w-md space-y-5">
          <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-6 lg:p-8 shadow-sm space-y-5">
            <header className="space-y-1">
              <h2 className="font-headline text-[24px] leading-[32px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Sign in to RoadSense
              </h2>
              <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Access Pune & Chakan MIDC road inspection workspace
              </p>
            </header>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block font-label text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface"
                >
                  Email address
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-3 flex items-center text-light-outline dark:text-dark-outline pointer-events-none">
                    <Mail className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="arjun.mehta@roadsense.gov.in"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full pl-9 pr-3 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-[14px] focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block font-label text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface"
                >
                  Password
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-3 flex items-center text-light-outline dark:text-dark-outline pointer-events-none">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full pl-9 pr-10 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-[14px] focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-3 flex items-center text-light-outline dark:text-dark-outline hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-light-outline text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Remember me
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setResetMessage(
                      `Simulated: password reset requires municipal SSO backend (${email || 'enter email above'}).`
                    )
                  }
                  className="font-label text-[12px] font-medium text-light-primary dark:text-dark-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="text-[12px] px-3 py-2 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {resetMessage && (
                <p
                  role="status"
                  className="text-[12px] px-3 py-2 rounded bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
                >
                  {resetMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[14px] font-medium hover:opacity-95 transition-opacity shadow-sm disabled:opacity-50"
              >
                <span>{submitting ? 'Verifying...' : 'Sign in'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            {/* Demo Credentials Reference Note */}
            <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-label font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <ShieldCheck className="w-3.5 h-3.5 text-accent-teal" aria-hidden="true" />
                <span>Demo accounts (click to autofill):</span>
              </div>
              <div className="space-y-1.5">
                {DEMO_CREDENTIALS.map((cred) => (
                  <button
                    key={cred.email}
                    type="button"
                    onClick={() => {
                      setEmail(cred.email);
                      setPassword(cred.password);
                      setErrorMessage('');
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low hover:bg-light-primary-container/40 dark:hover:bg-dark-primary-container/40 transition-colors flex items-center justify-between gap-2 text-[12px]"
                  >
                    <span className="font-mono truncate">{cred.email}</span>
                    <span className="font-label text-[11px] font-semibold text-light-primary dark:text-dark-primary shrink-0">
                      {cred.role}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Passwords: roadsense-admin / roadsense-engineer / roadsense-viewer
              </p>
            </div>
          </div>

          <footer className="text-center">
            <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              For municipal authorities and road maintenance teams
            </p>
          </footer>
        </div>
      </main>
      <ToastContainer />
    </div>
  );
};
