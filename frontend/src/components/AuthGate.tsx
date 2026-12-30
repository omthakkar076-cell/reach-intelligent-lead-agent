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
import { api, type ApiRequestError } from "../api";
import { getRecaptchaToken, setRecaptchaBadgeVisible } from "../lib/recaptcha";
import type { ClientAuthStatus, ClientUser, SignupOtpRequestResponse } from "../types";

interface AuthGateProps {
  initialStatus?: ClientAuthStatus | null;
  onAuthenticated: (user: ClientUser) => void;
}

type AuthMode = "login" | "signup" | "forgot";

const SECURITY_QUESTIONS_LIST = [
  "What was the name of your first school?",
  "What is your childhood nickname?",
  "What was the name of your first pet?",
  "In which city were you born?",
  "Who was your favorite school teacher?",
  "What was your first job or internship city?",
  "What is the title of your favorite book?",
  "What was the model of your first phone or bike?",
  "What is your favorite childhood dish?",
  "What street did you grow up on?",
];

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [resetSuccessBanner, setResetSuccessBanner] = useState<string | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [noProfilePrompt, setNoProfilePrompt] = useState(false);
  const [loginOtpChallenge, setLoginOtpChallenge] = useState<{
    challenge_id: string;
    email: string;
    message: string;
  } | null>(null);
  const [loginOtpCode, setLoginOtpCode] = useState("");
  const [loginOtpTimer, setLoginOtpTimer] = useState(0);
  const [googleOtpMode, setGoogleOtpMode] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const gCid = params.get("google_otp_cid");
    const gEmail = params.get("google_email") || "";
    const gErr = params.get("google_auth_error");
    if (gCid) {
      setMode("login");
      setGoogleOtpMode(true);
      setLoginOtpChallenge({
        challenge_id: gCid,
        email: gEmail,
        message: `Google account verified. Enter the 6-digit OTP sent to ${gEmail} to continue.`,
      });
      setLoginOtpCode("");
      setLoginOtpTimer(600);
      window.history.replaceState({}, "", window.location.pathname);
    } else if (gErr) {
      setMode("login");
      setLoginError(gErr);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  // Sign Up state
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [mobile, setMobile] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [showSignupPw, setShowSignupPw] = useState(false);

  // Email OTP verification state
  const [otpChallenge, setOtpChallenge] = useState<SignupOtpRequestResponse | null>(null);
  const [emailOtp, setEmailOtp] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [securityQuestions, setSecurityQuestions] = useState<Array<{ question: string; answer: string }>>(
    SECURITY_QUESTIONS_LIST.slice(0, 5).map((q) => ({ question: q, answer: "" }))
  );

  // Forgot Password state (2 random security questions + Email OTP + reCAPTCHA v3)
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotChallenge, setForgotChallenge] = useState<{
    challenge_id: string;
    email: string;
    questions: Array<{ index: number; question: string }>;
  } | null>(null);
  const [forgotOtp, setForgotOtp] = useState("");
  const [forgotAns1, setForgotAns1] = useState("");
  const [forgotAns2, setForgotAns2] = useState("");
  const [forgotNewPw, setForgotNewPw] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    setRecaptchaBadgeVisible(true);
    return () => {
      setRecaptchaBadgeVisible(false);
    };
  }, []);

  useEffect(() => {
    if (otpSecondsLeft <= 0) return;
    const t = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [otpSecondsLeft]);

  useEffect(() => {
    if (loginOtpTimer <= 0) return;
    const t = setInterval(() => setLoginOtpTimer((p) => (p > 0 ? p - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [loginOtpTimer]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setNoProfilePrompt(false);
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError("Enter both Email ID and Password.");
      return;
    }
    setLoginLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("login");
      const res = await api.loginClient({
        email: loginEmail.trim(),
        password: loginPassword,
        recaptcha_token,
      });
      if ("otp_required" in res && res.otp_required) {
        setLoginOtpChallenge({
          challenge_id: res.challenge_id,
          email: res.email,
          message: res.message,
        });
        setLoginOtpCode("");
        setLoginOtpTimer(res.expires_in_seconds || 600);
        return;
      }
      if ("user" in res) {
        onAuthenticated(res.user);
        setRecaptchaBadgeVisible(false);
      }
    } catch (err) {
      const apiErr = err as ApiRequestError;
      if (apiErr.code === "NO_PROFILE_FOUND" || apiErr.status === 404) {
        setNoProfilePrompt(true);
        setLoginError(apiErr.message || "No profile found for this Email ID. Please sign up first.");
      } else {
        setLoginError(apiErr.message || "Unable to sign in right now. Please try again.");
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleVerifyLoginOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginOtpChallenge) return;
    setLoginError(null);
    if (loginOtpCode.trim().length !== 6) {
      setLoginError("Enter the 6-digit login OTP sent to your Email ID.");
      return;
    }
    setLoginLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("verify_otp");
      const res = googleOtpMode
        ? await api.verifyGoogleOtp({
            challenge_id: loginOtpChallenge.challenge_id,
            email_otp: loginOtpCode.trim(),
            recaptcha_token,
          })
        : await api.verifyLoginOtp({
            challenge_id: loginOtpChallenge.challenge_id,
            email_otp: loginOtpCode.trim(),
            recaptcha_token,
          });
      setLoginOtpChallenge(null);
      setGoogleOtpMode(false);
      onAuthenticated(res.user);
      setRecaptchaBadgeVisible(false);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setLoginError(apiErr.message || "Login OTP verification failed.");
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

    if (!name.trim() || !companyName.trim() || !mobile.trim() || !signupEmail.trim() || !signupPassword) {
      setSignupError("Please complete all required fields: Name, Company Name, Mobile Number, Email ID, and Password.");
      return;
    }
    if (signupPassword.length < 8) {
      setSignupError("Password must be at least 8 characters long.");
      return;
    }
    const qSet = new Set(securityQuestions.map((s) => s.question.trim().toLowerCase()));
    if (qSet.size !== 5) {
      setSignupError("Please choose 5 different security questions.");
      return;
    }
    if (securityQuestions.some((s) => s.answer.trim().length < 2)) {
      setSignupError("Please answer all 5 security questions (at least 2 characters each).");
      return;
    }

    setSignupLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("send_otp");
      const res = await api.requestSignupOtps({
        name: name.trim(),
        company_name: companyName.trim(),
        mobile: mobile.trim(),
        email: signupEmail.trim(),
        password: signupPassword,
        security_questions: securityQuestions.map((s) => ({ question: s.question, answer: s.answer.trim() })),
        recaptcha_token,
      });
      setOtpChallenge(res);
      setEmailOtp("");
      setOtpSecondsLeft(res.expires_in_seconds || 600);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setSignupError(apiErr.message || "Unable to send verification Email OTP right now. Please try again.");
    } finally {
      setSignupLoading(false);
    }
  };

  const handleVerifyOtps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setSignupError(null);
    if (emailOtp.trim().length !== 6) {
      setSignupError("Enter the 6-digit OTP code sent to your Email ID.");
      return;
    }
    setSignupLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("verify_otp");
      const res = await api.verifySignupOtps({
        challenge_id: otpChallenge.challenge_id,
        email_otp: emailOtp.trim(),
        recaptcha_token,
      });
      onAuthenticated(res.user);
      setRecaptchaBadgeVisible(false);
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setSignupError(apiErr.message || "OTP verification failed.");
    } finally {
      setSignupLoading(false);
    }
  };

  const handleForgotStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    if (!forgotEmail.trim()) {
      setForgotError("Enter your registered Email ID.");
      return;
    }
    setForgotLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("forgot_password");
      const res = await api.startPasswordReset({ email: forgotEmail.trim(), recaptcha_token });
      setForgotChallenge({ challenge_id: res.challenge_id, email: res.email, questions: res.questions });
      setForgotOtp("");
      setForgotAns1("");
      setForgotAns2("");
      setForgotNewPw("");
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setForgotError(apiErr.message || "Unable to start password reset right now.");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleForgotVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotChallenge) return;
    setForgotError(null);
    if (forgotOtp.trim().length !== 6) {
      setForgotError("Enter the 6-digit Email OTP.");
      return;
    }
    if (forgotAns1.trim().length < 2 || forgotAns2.trim().length < 2) {
      setForgotError("Answer both security questions.");
      return;
    }
    if (forgotNewPw.length < 8) {
      setForgotError("New password must be at least 8 characters.");
      return;
    }
    setForgotLoading(true);
    try {
      const recaptcha_token = await getRecaptchaToken("reset_password");
      const res = await api.verifyPasswordReset({
        challenge_id: forgotChallenge.challenge_id,
        email_otp: forgotOtp.trim(),
        answers: [forgotAns1.trim(), forgotAns2.trim()],
        new_password: forgotNewPw,
        recaptcha_token,
      });
      setResetSuccessBanner(res.message || "Password reset successful. Please sign in.");
      setLoginEmail(forgotChallenge.email);
      setForgotChallenge(null);
      setMode("login");
    } catch (err) {
      const apiErr = err as ApiRequestError;
      setForgotError(apiErr.message || "Password reset verification failed.");
    } finally {
      setForgotLoading(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-[#04050a] text-zinc-100 flex flex-col justify-between relative overflow-hidden">
      {/* 2027 Animated Cyber-Grid & Aurora Mesh */}
      <div className="cyber-grid-bg" />
      <div className="ambient-mesh">
        <div className="ambient-orb-1" />
        <div className="ambient-orb-2" />
      </div>

      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left 2027 Motion Graphics Hero */}
          <div className="lg:col-span-6 space-y-7 px-2 py-4">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-indigo-400/35 bg-indigo-500/10 px-4 py-1.5 text-xs font-semibold text-indigo-200 backdrop-blur-xl">
              <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,1)] animate-pulse" />
              Reach Intelligence · AI Growth OS 2027
            </div>

            {/* Orbiting AI Core Motion Graphic */}
            <div className="relative flex items-center gap-6">
              <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
                <div className="orbit-ring absolute inset-0 rounded-full border border-dashed border-cyan-400/45" />
                <div className="orbit-ring-reverse absolute inset-2 rounded-full border border-violet-400/50" />
                <div className="live-halo flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 text-white shadow-[0_0_32px_rgba(99,102,241,0.8)]">
                  <Sparkles className="h-7 w-7" />
                </div>
              </div>
              <div>
                <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.05]">
                  <span className="text-white">Research</span>
                  <br />
                  <span className="text-kinetic">Everything.</span>
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-lg">
              One autonomous workspace to scrape verified B2B leads, outrank rivals with AI SEO, launch Content DNA campaigns, and dissect competitors in real time.
            </p>

            {/* Floating Animated Capability Cards */}
            <div className="grid grid-cols-2 gap-3 max-w-lg">
              <div className="float-slow rounded-2xl border border-cyan-400/25 bg-zinc-900/65 p-3.5 backdrop-blur-xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                  5-Tier Lead Engine
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">DNS/MX verified B2B leads & 1-click outreach.</p>
              </div>
              <div className="float-med rounded-2xl border border-fuchsia-400/25 bg-zinc-900/65 p-3.5 backdrop-blur-xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
                  14-Agent Social AI
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">Motion reels, carousels & Content DNA copy.</p>
              </div>
              <div className="float-fast rounded-2xl border border-emerald-400/25 bg-zinc-900/65 p-3.5 backdrop-blur-xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  8-Stage SEO Writer
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">GEO/AEO audits, GSC sync & 15-FAQ blogs.</p>
              </div>
              <div className="float-slow rounded-2xl border border-indigo-400/25 bg-zinc-900/65 p-3.5 backdrop-blur-xl">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                  Isolated & Encrypted
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">Email OTP gated, private per-brand vault.</p>
              </div>
            </div>
          </div>

          {/* Right Rotating Border-Beam Login Card */}
          <div className="lg:col-span-6 beam-card">
            <div className="beam-card-inner p-7 sm:p-9 flex flex-col justify-between">
            <div>
              {/* Segmented Tab Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-2xl bg-zinc-950/90 border border-white/[0.08] mb-7">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setLoginError(null);
                    setNoProfilePrompt(false);
                  }}
                  className={`py-2.5 px-4 rounded-xl text-sm font-medium transition-all duration-200 flex items-center justify-center gap-2 ${
                    mode === "login"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/30"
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
                  className={`py-2.5 px-4 rounded-xl text-sm font-medium transition-all duration-200 flex items-center justify-center gap-2 ${
                    mode === "signup"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/30"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  New Client Sign Up
                </button>
              </div>

              {mode === "login" ? (
                loginOtpChallenge ? (
                  <form onSubmit={handleVerifyLoginOtp} className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-2xl font-semibold text-white">Verify Login OTP</h3>
                        <p className="text-sm text-zinc-400 mt-1">
                          Enter the 6-digit code sent to {loginOtpChallenge.email} to complete sign in.
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-indigo-300 shrink-0">
                        {formatTimer(loginOtpTimer)}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                      <span>{loginOtpChallenge.message}</span>
                    </div>
                    {loginError && (
                      <div className="rounded-xl p-3.5 text-xs border bg-rose-500/10 border-rose-500/40 text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{loginError}</span>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">6-Digit Login OTP</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={loginOtpCode}
                        onChange={(e) => setLoginOtpCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="123456"
                        className="w-full px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 text-center text-lg tracking-[0.4em] text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loginLoading}
                      className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
                    >
                      {loginLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                      Verify &amp; Enter Workspace
                    </button>
                    <button
                      type="button"
                      onClick={() => { setLoginOtpChallenge(null); setLoginError(null); }}
                      className="w-full text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                    </button>
                  </form>
                ) : (
                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <h3 className="text-xl font-semibold text-white">Welcome back</h3>
                    <p className="text-sm text-zinc-400 mt-1">
                      Enter your registered Email ID and Password to open your workspace.
                    </p>
                  </div>

                  {resetSuccessBanner && (
                    <div className="rounded-xl p-3.5 text-xs border bg-emerald-500/10 border-emerald-500/40 text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{resetSuccessBanner}</span>
                    </div>
                  )}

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
                    <div className="flex justify-end mt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(loginEmail.trim());
                          setForgotError(null);
                          setForgotChallenge(null);
                          setResetSuccessBanner(null);
                          setMode("forgot");
                        }}
                        className="text-xs text-indigo-400 hover:text-indigo-300 transition"
                      >
                        Forgot password?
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

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-800" /></div>
                    <div className="relative flex justify-center text-[11px] uppercase tracking-wider"><span className="bg-zinc-900 px-2.5 text-zinc-500">or</span></div>
                  </div>

                  <a
                    href="/api/auth/google/start"
                    className="w-full py-2.5 px-4 rounded-xl border border-zinc-700 bg-zinc-950 hover:bg-zinc-800/80 text-white font-medium text-sm transition flex items-center justify-center gap-2.5"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
                      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                    </svg>
                    Continue with Google
                  </a>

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
                )
              ) : mode === "signup" && !otpChallenge ? (
                <form onSubmit={handleRequestOtps} className="space-y-4">
                  <div>
                    <h3 className="text-xl font-semibold text-white">Create Client Account</h3>
                    <p className="text-sm text-zinc-400 mt-1">
                      Step 1 of 2: Enter your profile details. We will send a 6-digit verification OTP to your Email ID.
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
                          placeholder="Your Name"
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
                          placeholder="Your Company Name"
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
                          placeholder="+91 98765 43210"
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
                          placeholder="you@company.com"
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

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-300">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      5 Security Questions (2 random asked on password reset)
                    </div>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {securityQuestions.map((item, idx) => (
                        <div key={idx} className="space-y-1">
                          <select
                            value={item.question}
                            onChange={(e) => {
                              const next = [...securityQuestions];
                              next[idx] = { ...next[idx], question: e.target.value };
                              setSecurityQuestions(next);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200 focus:outline-none focus:border-indigo-500"
                          >
                            {SECURITY_QUESTIONS_LIST.map((q) => (
                              <option key={q} value={q}>
                                {idx + 1}. {q}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            required
                            value={item.answer}
                            onChange={(e) => {
                              const next = [...securityQuestions];
                              next[idx] = { ...next[idx], answer: e.target.value };
                              setSecurityQuestions(next);
                            }}
                            placeholder={`Your answer #${idx + 1}`}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      ))}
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
                        Sending Email OTP...
                      </>
                    ) : (
                      <>
                        Send Email Verification OTP
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-zinc-800" /></div>
                    <div className="relative flex justify-center text-[11px] uppercase tracking-wider"><span className="bg-zinc-900 px-2.5 text-zinc-500">or</span></div>
                  </div>

                  <a
                    href="/api/auth/google/start"
                    className="w-full py-2.5 px-4 rounded-xl border border-zinc-700 bg-zinc-950 hover:bg-zinc-800/80 text-white font-medium text-sm transition flex items-center justify-center gap-2.5"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/>
                      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/>
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                    </svg>
                    Sign Up with Google
                  </a>
                </form>
              ) : mode === "forgot" ? (
                !forgotChallenge ? (
                  <form onSubmit={handleForgotStart} className="space-y-4">
                    <div>
                      <h3 className="text-xl font-semibold text-white">Reset Password</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Enter your Email ID. We will send a 6-digit Email OTP and ask 2 random security questions.
                      </p>
                    </div>
                    {forgotError && (
                      <div className="rounded-xl p-3 text-xs border bg-rose-500/10 border-rose-500/40 text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{forgotError}</span>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Registered Email ID</label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@company.com"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      {forgotLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                      Send Reset OTP &amp; Load Security Questions
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode("login")}
                      className="w-full text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleForgotVerify} className="space-y-3.5">
                    <div>
                      <h3 className="text-xl font-semibold text-white">Security Check &amp; Reset</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Answer both security questions and enter the 6-digit OTP sent to {forgotChallenge.email}.
                      </p>
                    </div>
                    {forgotError && (
                      <div className="rounded-xl p-3 text-xs border bg-rose-500/10 border-rose-500/40 text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{forgotError}</span>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">1. {forgotChallenge.questions[0]?.question}</label>
                      <input
                        type="text"
                        required
                        value={forgotAns1}
                        onChange={(e) => setForgotAns1(e.target.value)}
                        placeholder="Enter your answer"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">2. {forgotChallenge.questions[1]?.question}</label>
                      <input
                        type="text"
                        required
                        value={forgotAns2}
                        onChange={(e) => setForgotAns2(e.target.value)}
                        placeholder="Enter your answer"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">6-Digit Email OTP</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={forgotOtp}
                        onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ""))}
                        placeholder="123456"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm tracking-widest text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">New Password (min 8 characters)</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={forgotNewPw}
                        onChange={(e) => setForgotNewPw(e.target.value)}
                        placeholder="Create a new strong password"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      {forgotLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                      Verify &amp; Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => { setForgotChallenge(null); setMode("login"); }}
                      className="w-full text-xs text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                    </button>
                  </form>
                )
              ) : otpChallenge ? (
                <form onSubmit={handleVerifyOtps} className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xl font-semibold text-white">Verify Email OTP</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Step 2 of 2: Enter the 6-digit verification code sent to your Email ID to activate your permanent client profile.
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
                      Verification code sent to {otpChallenge.email}
                    </p>
                  </div>

                  {signupError && (
                    <div className="p-3.5 rounded-2xl border bg-rose-500/10 border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{signupError}</span>
                    </div>
                  )}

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

                  <button
                    type="submit"
                    disabled={signupLoading}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
                  >
                    {signupLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Verifying Email OTP &amp; Creating Profile...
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
                      Resend Email OTP
                    </button>
                  </div>
                </form>
              ) : null}
            </div>

            {/* Clean Non-Technical Footer */}
            <div className="mt-6 pt-4 border-t border-zinc-800/80 flex flex-col gap-1 text-[11px] text-zinc-500">
              <span>Verified Email OTP Access · Private Workspace Isolation</span>
              <span>
                Protected by reCAPTCHA ·{" "}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">
                  Privacy
                </a>{" "}
                &amp;{" "}
                <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">
                  Terms
                </a>
              </span>
            </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
