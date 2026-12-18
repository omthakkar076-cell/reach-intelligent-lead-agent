import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
} from "lucide-react";
import { api, getApiBaseUrl, setApiBaseUrl, type ApiRequestError } from "../api";
import type { ClientAuthStatus, ClientUser, SignupOtpRequestResponse } from "../types";

interface AuthGateProps {
  initialStatus?: ClientAuthStatus | null;
  onAuthenticated: (user: ClientUser) => void;
}

type AuthMode = "login" | "signup";

export function AuthGate({ initialStatus, onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [authStatus, setAuthStatus] = useState<ClientAuthStatus | null>(initialStatus || null);
  const [statusLoading, setStatusLoading] = useState(!initialStatus);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [noProfilePrompt, setNoProfilePrompt] = useState(false);

  // Sign Up state
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [mobile, setMobile] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [showSignupPw, setShowSignupPw] = useState(false);

  // Dual OTP verification state
  const [otpChallenge, setOtpChallenge] = useState<SignupOtpRequestResponse | null>(null);
  const [emailOtp, setEmailOtp] = useState("");
  const [mobileOtp, setMobileOtp] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [missingSetup, setMissingSetup] = useState<string[]>([]);

  // Optional Backend API URL switcher for hybrid local/cloud testing
  const [showBackendInput, setShowBackendInput] = useState(false);
  const [backendUrlInput, setBackendUrlInput] = useState(getApiBaseUrl());

  const refreshStatus = async () => {
    setStatusLoading(true);
    try {
      const s = await api.getClientAuthStatus();
      setAuthStatus(s);
    } catch {
      // ignore; user will see error on submit if offline
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    if (!initialStatus) {
      refreshStatus();
    }
  }, [initialStatus]);

  useEffect(() => {
    if (otpSecondsLeft <= 0) return;
    const t = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [otpSecondsLeft]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setNoProfilePrompt(false);
    setMissingSetup([]);
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError("Enter both Email ID and Password.");
      return;
    }
    setLoginLoading(true);
    try {
      const res = await api.loginClient({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      onAuthenticated(res.user);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      if (apiErr.code === "NO_PROFILE_FOUND" || apiErr.status === 404) {
        setNoProfilePrompt(true);
        setLoginError(apiErr.message || "No profile found for this Email ID. Please sign up first.");
      } else {
        setLoginError(apiErr.message || "Unable to sign in.");
        if (apiErr.missing_setup?.length) setMissingSetup(apiErr.missing_setup);
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const switchToSignupFromNoProfile = () => {
    if (loginEmail.trim()) setSignupEmail(loginEmail.trim());
    setSignupError(null);
    setNoProfilePrompt(false);
    setOtpChallenge(null);
    setMode("signup");
  };

  const handleRequestOtps = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSignupError(null);
    setMissingSetup([]);

    if (!name.trim() || !companyName.trim() || !mobile.trim() || !signupEmail.trim() || !signupPassword) {
      setSignupError("Please complete all required fields: Name, Company Name, Mobile Number, Email ID, and Password.");
      return;
    }
    if (signupPassword.length < 8) {
      setSignupError("Password must be at least 8 characters long.");
      return;
    }

    setSignupLoading(true);
    try {
      const res = await api.requestSignupOtps({
        name: name.trim(),
        company_name: companyName.trim(),
        mobile: mobile.trim(),
        email: signupEmail.trim(),
        password: signupPassword,
      });
      setOtpChallenge(res);
      setEmailOtp("");
      setMobileOtp("");
      setOtpSecondsLeft(res.expires_in_seconds || 600);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setSignupError(apiErr.message || "Failed to send verification OTPs.");
      if (apiErr.missing_setup?.length) setMissingSetup(apiErr.missing_setup);
    } finally {
      setSignupLoading(false);
    }
  };

  const handleVerifyOtps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setSignupError(null);
    if (emailOtp.trim().length !== 6 || mobileOtp.trim().length !== 6) {
      setSignupError("Enter both 6-digit OTP codes sent to your Email ID and Mobile Number.");
      return;
    }
    setSignupLoading(true);
    try {
      const res = await api.verifySignupOtps({
        challenge_id: otpChallenge.challenge_id,
        email_otp: emailOtp.trim(),
        mobile_otp: mobileOtp.trim(),
      });
      onAuthenticated(res.user);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setSignupError(apiErr.message || "OTP verification failed.");
    } finally {
      setSignupLoading(false);
    }
  };

  const saveBackendUrl = () => {
    setApiBaseUrl(backendUrlInput);
    setShowBackendInput(false);
    refreshStatus();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const effectiveMissing = missingSetup.length ? missingSetup : authStatus?.missing_setup || [];

  return (
    <div className="min-h-screen bg-[#07080d] text-zinc-100 flex flex-col justify-between relative overflow-hidden">
      {/* Subtle architectural grid & ambient glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 18% 15%, rgba(99,102,241,0.22), transparent 42%), radial-gradient(circle at 85% 80%, rgba(16,185,129,0.14), transparent 40%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 100% 100%, 48px 48px, 48px 48px",
        }}
      />

      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Brand & Security Pillar Panel */}
          <div className="lg:col-span-5 rounded-3xl border border-zinc-800/80 bg-zinc-900/60 backdrop-blur-xl p-7 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-7">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300 shadow-lg shadow-indigo-500/10">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-white">Reach Intelligence</h1>
                  <p className="text-xs text-zinc-400">Client Workspace Gateway</p>
                </div>
              </div>

              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight mb-3">
                Research Anything.
                <br />
                <span className="text-indigo-400">Verified Client Access.</span>
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed mb-7">
                Sign in with your verified corporate credentials, or register a new client profile protected by dual Email &amp; Mobile OTP verification.
              </p>

              <div className="space-y-3.5 text-xs">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950/60 border border-zinc-800/70">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-zinc-200">Dual-Channel OTP Verification</p>
                    <p className="text-zinc-400 mt-0.5">
                      Every new account verifies both Email ID and Mobile Number with 6-digit single-use codes.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-zinc-950/60 border border-zinc-800/70">
                  <Database className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-zinc-200">Permanent Encrypted Vault</p>
                    <p className="text-zinc-400 mt-0.5">
                      Name, company, contact details, and scrypt password hashes are stored permanently on the backend.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Backend Readiness Status */}
            <div className="mt-7 pt-5 border-t border-zinc-800/80">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                  Backend Security Services
                </span>
                <button
                  type="button"
                  onClick={refreshStatus}
                  disabled={statusLoading}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${statusLoading ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>

              {authStatus ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Profile Database</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        authStatus.storage_configured ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          authStatus.storage_configured ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                      />
                      {authStatus.storage_configured
                        ? authStatus.storage_backend === "vercel_private_blob"
                          ? "Vercel Private Blob (Active)"
                          : authStatus.storage_backend
                        : "Setup Required"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Email OTP</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        authStatus.email_otp_configured ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          authStatus.email_otp_configured ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                      />
                      {authStatus.email_otp_configured ? authStatus.email_otp_provider : "Not Configured"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Mobile OTP</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        authStatus.mobile_otp_configured ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          authStatus.mobile_otp_configured ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                      />
                      {authStatus.mobile_otp_configured ? authStatus.mobile_otp_provider : "Not Configured"}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">Checking backend auth providers...</p>
              )}
            </div>
          </div>

          {/* Right Interactive Auth Card */}
          <div className="lg:col-span-7 rounded-3xl border border-zinc-800 bg-zinc-900/90 backdrop-blur-xl p-7 sm:p-9 shadow-2xl flex flex-col justify-between">
            <div>
              {/* Segmented Tab Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-2xl bg-zinc-950 border border-zinc-800 mb-7">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setLoginError(null);
                    setNoProfilePrompt(false);
                  }}
                  className={`py-2.5 px-4 rounded-xl text-sm font-medium transition flex items-center justify-center gap-2 ${
                    mode === "login"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Lock className="w-4 h-4" />
                  Client Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setSignupError(null);
                  }}
                  className={`py-2.5 px-4 rounded-xl text-sm font-medium transition flex items-center justify-center gap-2 ${
                    mode === "signup"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  New Client Sign Up
                </button>
              </div>

              {mode === "login" ? (
                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <h3 className="text-xl font-semibold text-white">Welcome back</h3>
                    <p className="text-sm text-zinc-400 mt-1">
                      Enter your registered Email ID and Password to open your workspace.
                    </p>
                  </div>

                  {loginError && (
                    <div
                      className={`p-4 rounded-2xl border text-sm ${
                        noProfilePrompt
                          ? "bg-amber-500/10 border-amber-500/40 text-amber-200"
                          : "bg-rose-500/10 border-rose-500/40 text-rose-200"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <p className="font-medium">{loginError}</p>
                          {noProfilePrompt && (
                            <button
                              type="button"
                              onClick={switchToSignupFromNoProfile}
                              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 text-zinc-950 font-semibold text-xs hover:bg-amber-300 transition"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              Sign Up with {loginEmail.trim() || "this Email"}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email ID</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="founder@company.com"
                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Password</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showLoginPw ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-11 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                        aria-label={showLoginPw ? "Hide password" : "Show password"}
                      >
                        {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                  >
                    {loginLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Verifying profile...
                      </>
                    ) : (
                      <>
                        Sign In to Workspace
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <p className="text-center text-xs text-zinc-400 pt-1">
                    Don&apos;t have a client profile yet?{" "}
                    <button
                      type="button"
                      onClick={switchToSignupFromNoProfile}
                      className="text-indigo-400 hover:text-indigo-300 font-medium"
                    >
                      Create verified account
                    </button>
                  </p>
                </form>
              ) : !otpChallenge ? (
                <form onSubmit={handleRequestOtps} className="space-y-4">
                  <div>
                    <h3 className="text-xl font-semibold text-white">Create Client Account</h3>
                    <p className="text-sm text-zinc-400 mt-1">
                      Step 1 of 2: Enter your profile details. We will send 6-digit OTPs to both your Email ID and Mobile Number.
                    </p>
                  </div>

                  {signupError && (
                    <div className="p-3.5 rounded-2xl border bg-rose-500/10 border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{signupError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Full Name</label>
                      <div className="relative">
                        <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Om Thakkar"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Company Name</label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Acme Growth Labs"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Mobile Number <span className="text-zinc-500">(with country code)</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          required
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="+919876543210"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email ID</label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={signupEmail}
                          onChange={(e) => setSignupEmail(e.target.value)}
                          placeholder="founder@company.com"
                          className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Create Password <span className="text-zinc-500">(min 8 characters)</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showSignupPw ? "text" : "password"}
                        required
                        minLength={8}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                      >
                        {showSignupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={signupLoading}
                    className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                  >
                    {signupLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Sending Email &amp; Mobile OTPs...
                      </>
                    ) : (
                      <>
                        Send Dual OTP Codes
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtps} className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xl font-semibold text-white">Verify Email &amp; Mobile OTPs</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Step 2 of 2: Enter both 6-digit verification codes to activate your permanent client profile.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-indigo-300 shrink-0">
                      {formatTimer(otpSecondsLeft)}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>{otpChallenge.message}</span>
                    </div>
                    <p className="text-emerald-300/80 pl-5">
                      Email ({otpChallenge.email}) via <span className="font-mono">{otpChallenge.email_sent_via}</span> &bull;
                      Mobile ({otpChallenge.mobile}) via <span className="font-mono">{otpChallenge.mobile_sent_via}</span>
                    </p>
                  </div>

                  {signupError && (
                    <div className="p-3.5 rounded-2xl border bg-rose-500/10 border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{signupError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Email Verification OTP</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={emailOtp}
                        onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="6-digit Email OTP"
                        className="w-full px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-center text-lg font-mono tracking-[0.35em] text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Mobile Verification OTP</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={mobileOtp}
                        onChange={(e) => setMobileOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="6-digit SMS OTP"
                        className="w-full px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-center text-lg font-mono tracking-[0.35em] text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={signupLoading}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
                  >
                    {signupLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Verifying OTPs &amp; Creating Profile...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        Verify &amp; Complete Sign Up
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpChallenge(null);
                        setSignupError(null);
                      }}
                      className="text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Edit details
                    </button>
                    <button
                      type="button"
                      disabled={signupLoading}
                      onClick={() => handleRequestOtps()}
                      className="text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1 font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Resend Both OTPs
                    </button>
                  </div>
                </form>
              )}

              {/* Honest missing setup requirements banner if server reports unconfigured DB or OTP providers */}
              {effectiveMissing.length > 0 && (
                <div className="mt-5 p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 text-xs text-amber-200/90">
                  <p className="font-semibold text-amber-300 mb-1">Server Setup Required for Live Client Auth:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-zinc-300">
                    {effectiveMissing.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Footer Backend Switcher */}
            <div className="mt-6 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
              <span>Protected by scrypt + HMAC-SHA256 OTP + HttpOnly session</span>
              <button
                type="button"
                onClick={() => setShowBackendInput((v) => !v)}
                className="text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
              >
                {showBackendInput ? "Hide API Server URL" : "Backend URL"}
              </button>
            </div>

            {showBackendInput && (
              <div className="mt-3 flex gap-2">
                <input
                  type="url"
                  value={backendUrlInput}
                  onChange={(e) => setBackendUrlInput(e.target.value)}
                  placeholder="http://127.0.0.1:8787 (blank = Vercel Cloud)"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={saveBackendUrl}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
