"use client";

import { useState } from "react";
import { ShieldCheck, Lock, MailCheck, RefreshCw } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { resendOtpApi } from "@/lib/api";
import {
  validateEmailClient,
  validateOtp6Client,
  validatePasswordClient,
} from "@/lib/validators";

export default function AuthGateCard({
  requiredRole,
  title,
  subtitle,
}: {
  requiredRole: "volunteer" | "shelter_manager";
  title: string;
  subtitle: string;
}) {
  const { user, login, register, verifyEmail, logout } = useAuth();
  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [email, setEmail] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [sandboxCode, setSandboxCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const isAuthorized =
    user &&
    (requiredRole === "volunteer"
      ? user.role === "volunteer" || user.role === "shelter_manager"
      : user.role === "shelter_manager");

  if (isAuthorized) return null;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const emailErr = validateEmailClient(email);
        if (emailErr) {
          setErr(emailErr);
          return;
        }
        await login(email.trim().toLowerCase(), password);
      } else if (mode === "register") {
        if (name.trim().length < 2) {
          setErr("Enter your full name (at least 2 characters).");
          return;
        }
        const emailErr = validateEmailClient(email);
        if (emailErr) {
          setErr(emailErr);
          return;
        }
        const pwErr = validatePasswordClient(password);
        if (pwErr) {
          setErr(pwErr);
          return;
        }
        if (!dpdpConsent) {
          setErr("Explicit DPDP Act 2023 consent is required to register.");
          return;
        }
        const challenge = await register({
          email: email.trim().toLowerCase(),
          name: name.trim(),
          password,
          role: "volunteer",
          dpdp_consent: dpdpConsent,
        });
        if (challenge.verification_required) {
          setPendingEmail(challenge.email);
          setOtpCode("");
          setSandboxCode(challenge.sandbox_preview_code || null);
          setInfoMsg(
            challenge.ses_status === "LOCAL_FALLBACK"
              ? `SES Sandbox preview active for ${challenge.email}. Use the 6-digit code below:`
              : `Verification code sent via ${challenge.delivery_channel} to ${challenge.email}. Check your inbox (or Spam folder).`
          );
          setMode("verify");
        }
      } else {
        const otpErr = validateOtp6Client(otpCode);
        if (otpErr) {
          setErr(otpErr);
          return;
        }
        await verifyEmail(pendingEmail, otpCode.trim());
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Authentication failed";
      if (msg.startsWith("EMAIL_NOT_VERIFIED:")) {
        setPendingEmail(email.trim().toLowerCase());
        setMode("verify");
        setInfoMsg("Your account email is pending verification. Enter your 6-digit OTP or click Resend Code.");
      } else {
        setErr(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setErr(null);
    setInfoMsg(null);
    setEmail(demoEmail);
    setPassword(demoPassword);
    setLoading(true);
    try {
      await login(demoEmail, demoPassword);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingEmail) return;
    setResending(true);
    setErr(null);
    try {
      const res = await resendOtpApi(pendingEmail);
      setSandboxCode(res.sandbox_preview_code || null);
      setInfoMsg(
        `A new 6-digit OTP was sent via ${res.delivery_channel || "Amazon SES"} to ${pendingEmail}.`
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to resend verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <section className="goo-capsule rounded-3xl p-5 sm:p-6 border border-plum/15 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-lilac flex items-center justify-center text-plum">
            {mode === "verify" ? <MailCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </div>
          <div>
            <h2 className="font-extrabold text-base text-plum">
              {mode === "verify" ? "Verify Your Email Address" : title}
            </h2>
            <p className="text-xs text-plum-muted">
              {mode === "verify"
                ? `Enter the 6-digit code sent to ${pendingEmail}`
                : subtitle}
            </p>
          </div>
        </div>
        {requiredRole === "volunteer" && mode !== "verify" && (
          <div className="flex rounded-full bg-lilac p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErr(null);
                setInfoMsg(null);
              }}
              className={`px-3 py-1 rounded-full ${mode === "login" ? "bg-white text-plum shadow-sm" : "text-plum-muted"}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setEmail("");
                setPassword("");
                setErr(null);
                setInfoMsg(null);
              }}
              className={`px-3 py-1 rounded-full ${mode === "register" ? "bg-white text-plum shadow-sm" : "text-plum-muted"}`}
            >
              New Volunteer
            </button>
          </div>
        )}
      </div>

      {user && !isAuthorized && (
        <div className="rounded-2xl bg-amber/15 border border-amber p-3 text-xs text-plum flex items-center justify-between gap-2">
          <span>
            Signed in as <strong>{user.name}</strong> ({user.role}), which lacks{" "}
            <strong>{requiredRole}</strong> access.
          </span>
          <button type="button" onClick={logout} className="underline font-bold">
            Sign Out
          </button>
        </div>
      )}

      {infoMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 space-y-1">
          <div className="font-bold">{infoMsg}</div>
          {sandboxCode && (
            <div className="text-[11px] text-emerald-800">
              Local SES Sandbox Verification Code:{" "}
              <span className="font-mono font-extrabold text-sm tracking-widest bg-white px-2 py-0.5 rounded-lg border border-emerald-200">
                {sandboxCode}
              </span>
            </div>
          )}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-3">
        {mode === "verify" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="email"
              disabled
              value={pendingEmail}
              className="rounded-2xl bg-lilac/40 border border-plum/10 px-3.5 py-2 text-sm text-plum-muted"
            />
            <input
              required
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="Enter 6-digit OTP code"
              className="rounded-2xl bg-white border border-plum/20 px-3.5 py-2 text-sm font-mono tracking-widest text-plum"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mode === "register" && (
              <input
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="rounded-2xl bg-white border border-plum/15 px-3.5 py-2 text-sm text-plum"
              />
            )}
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={requiredRole === "shelter_manager" ? "Shelter Manager Email" : "Email Address"}
              className="rounded-2xl bg-white border border-plum/15 px-3.5 py-2 text-sm text-plum"
            />
            <input
              required
              type="password"
              minLength={mode === "register" ? 8 : 6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "Password (8+ chars, letter + number)" : "Password"}
              className="rounded-2xl bg-white border border-plum/15 px-3.5 py-2 text-sm text-plum"
            />
          </div>
        )}

        {mode === "register" && (
          <label className="flex items-start gap-2 text-xs text-plum cursor-pointer">
            <input
              type="checkbox"
              checked={dpdpConsent}
              onChange={(e) => setDpdpConsent(e.target.checked)}
              className="mt-0.5 rounded border-plum/30"
            />
            <span>
              <strong>DPDP Act 2023 Consent:</strong> I consent to Kosa verifying my volunteer identity via email OTP strictly to coordinate shelter relief and record audit trails.
            </span>
          </label>
        )}

        {err && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-800">
            {err}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={loading}
            className="clean-btn goo-plum rounded-full px-5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {loading
              ? "Verifying..."
              : mode === "verify"
                ? "Verify OTP & Sign In"
                : mode === "login"
                  ? "Verify & Sign In"
                  : "Send Verification OTP"}
          </button>

          {requiredRole === "shelter_manager" && mode === "login" && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin("manager@kosa.in", "KosaMgr#2026")}
              className="clean-btn bg-white border border-plum/20 text-plum rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              Use Demo Manager (manager@kosa.in)
            </button>
          )}

          {requiredRole === "volunteer" && mode === "login" && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin("rohan@kosa.in", "KosaVol#2026")}
              className="clean-btn bg-white border border-plum/20 text-plum rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              Use Demo Volunteer (rohan@kosa.in)
            </button>
          )}

          {mode === "verify" && (
            <>
              <button
                type="button"
                disabled={resending}
                onClick={handleResendOtp}
                className="clean-btn bg-white border border-plum/20 text-plum rounded-full px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`} />
                {resending ? "Sending..." : "Resend Code"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErr(null);
                  setInfoMsg(null);
                }}
                className="text-xs font-bold text-plum-muted underline px-2 py-1"
              >
                Back to Sign In
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
