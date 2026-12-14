import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getRandomAvatarUrl } from "@/lib/avatarApi";
import { Eye, EyeOff, ArrowRight, ShieldCheck, CheckCircle2, Lock } from "lucide-react";

interface LoginPageProps {
  onLogin: () => void;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

const isValidTimePin = (input: string): boolean => {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== 4) return false;
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");

  if (digits === `${hh}${mm}`) return true;
  if (h >= 1 && h <= 9 && digits === `${h}${mm}0`) return true;
  return false;
};

const LoginPage = ({ onLogin }: LoginPageProps) => {
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<"signin" | "signup">("signin");

  // Sign In fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Sign Up fields
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const switchMode = (next: "signin" | "signup") => {
    setMode(next);
    setError("");
    setNotice("");
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed || !password) {
      setError("Enter your username or email and password.");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      let resolvedEmail = trimmed.toLowerCase();

      if (!trimmed.includes("@")) {
        const cleanUsername = trimmed.replace(/^@+/, "").toLowerCase();
        const { data: emailFromRpc, error: rpcErr } = await supabase.rpc(
          "resolve_login_email",
          { p_identifier: cleanUsername }
        );
        if (rpcErr) {
          setError("Unable to look up username. Verify database setup or sign in with your email.");
          setLoading(false);
          return;
        }
        if (!emailFromRpc) {
          setError("Invalid username or password.");
          setLoading(false);
          return;
        }
        resolvedEmail = emailFromRpc;
      }

      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });

      if (authErr) {
        setError(authErr.message || "Invalid credentials.");
        setLoading(false);
        return;
      }

      onLogin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanUsername = username.trim().replace(/^@+/, "").toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || cleanName.length < 2) {
      setError("Enter your full name (at least 2 characters).");
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setError("Username must be 3–24 characters using letters, numbers, or underscores.");
      return;
    }
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (signupPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      // Check username availability if profiles table is reachable
      const { data: existingEmail } = await supabase.rpc("resolve_login_email", {
        p_identifier: cleanUsername,
      });
      if (existingEmail) {
        setError("That username is already taken.");
        setLoading(false);
        return;
      }

      const randomAvatarUrl = getRandomAvatarUrl(cleanUsername);

      // 1. Try serverless instant signup (creates pre-confirmed account when SUPABASE_SERVICE_ROLE_KEY is configured)
      let createdViaServer = false;
      try {
        const apiRes = await fetch("/api/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: cleanName,
            username: cleanUsername,
            email: cleanEmail,
            password: signupPassword,
            avatar_url: randomAvatarUrl,
          }),
        });
        const apiData = await apiRes.json().catch(() => ({}));
        if (apiRes.ok && apiData?.ok) {
          createdViaServer = true;
        } else if (!apiData?.fallback && apiRes.status >= 400 && apiRes.status < 500 && apiData?.error) {
          setError(apiData.error);
          setLoading(false);
          return;
        }
      } catch {
        // Fall back to direct client signup below
      }

      if (createdViaServer) {
        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: signupPassword,
        });
        if (loginErr) {
          setError(loginErr.message || "Account created, please sign in.");
          setMode("signin");
          setIdentifier(cleanUsername);
          setLoading(false);
          return;
        }
        onLogin();
        return;
      }

      // 2. Standard client signup (works instantly when Confirm Email is disabled or auto-confirm SQL trigger is installed)
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password: signupPassword,
        options: {
          data: {
            username: cleanUsername,
            full_name: cleanName,
            avatar_url: randomAvatarUrl,
          },
        },
      });

      if (signUpErr) {
        setError(signUpErr.message || "Could not create account.");
        setLoading(false);
        return;
      }

      if (data.session) {
        onLogin();
        return;
      }

      // 3. Auto-sign-in immediately (succeeds when the auto-confirm SQL trigger confirmed the row on insert)
      const { error: autoLoginErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: signupPassword,
      });

      if (!autoLoginErr) {
        onLogin();
        return;
      }

      setError(
        autoLoginErr.message?.toLowerCase().includes("confirm")
          ? "Disable 'Confirm email' in Supabase Auth → Providers → Email (or run the auto-confirm SQL migration) for instant sign-up."
          : autoLoginErr.message || "Could not sign in automatically."
      );
      setLoading(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign up failed.");
      setLoading(false);
    }
  };

  const verifyPinCode = (code: string) => {
    if (isValidTimePin(code)) {
      setPinError(false);
      setPinUnlocked(true);
    } else {
      setPinError(true);
      setPin("");
      requestAnimationFrame(() => pinInputRef.current?.focus());
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyPinCode(pin);
  };

  if (!pinUnlocked) {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
        <div className="seamless-pattern" />

        <div className="w-full max-w-[360px] relative z-10">
          <div className="flex flex-col items-center text-center mb-8">
            <img
              src="/dyno-logo-full.svg"
              alt="Dyno"
              className="h-11 w-auto select-none"
              draggable={false}
            />
          </div>

          <form
            onSubmit={handlePinSubmit}
            className="bg-[#0a0a0a] border border-white/15 rounded-2xl p-6 sm:p-7 space-y-5"
          >
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                <Lock className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-base font-semibold tracking-tight text-white">
                Enter PIN
              </h1>
            </div>

            <div>
              <input
                ref={pinInputRef}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={pin}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                  setPin(digits);
                  setPinError(false);
                }}
                aria-label="PIN"
                className={`w-full px-4 py-3 text-center text-lg tracking-[0.4em] font-semibold rounded-xl bg-black border outline-none transition-colors ${
                  pinError
                    ? "border-red-500/60 focus:border-red-400"
                    : "border-white/15 focus:border-white"
                }`}
              />
            </div>

            {pinError && (
              <p className="text-center text-xs text-red-400" role="alert">
                Incorrect PIN
              </p>
            )}

            <button
              type="submit"
              disabled={pin.length < 4}
              className="w-full py-2.5 px-4 rounded-xl bg-white text-black font-semibold text-sm hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      <div className="seamless-pattern" />

      <div className="w-full max-w-[400px] relative z-10">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-8">
          <img
            src="/dyno-logo-full.svg"
            alt="Dyno"
            className="h-12 w-auto select-none mb-4"
            draggable={false}
          />
          <p className="text-sm text-neutral-400">
            Global real-time chat. Pure monochrome.
          </p>
        </div>

        {/* Auth card */}
        <div className="bg-[#0a0a0a] border border-white/15 rounded-2xl p-6 sm:p-7">
          {/* Segmented mode switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black border border-white/10 mb-6">
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === "signin"
                  ? "bg-white text-black"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === "signup"
                  ? "bg-white text-black"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>

          {notice && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-xs text-white flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400"
              role="alert"
            >
              {error}
            </div>
          )}

          {mode === "signin" ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Username or Email
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => { setIdentifier(e.target.value); setError(""); }}
                  placeholder="username or you@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(""); }}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-11 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-white text-black font-semibold text-sm hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              >
                {loading ? (
                  <span>Signing in...</span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Display Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => { setFullName(e.target.value); setError(""); }}
                  placeholder="Alex Rivera"
                  maxLength={40}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Username
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500 text-sm select-none">
                    @
                  </span>
                  <input
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""));
                      setError("");
                    }}
                    placeholder="alex_r"
                    maxLength={24}
                    className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Email
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(""); }}
                  placeholder="alex@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-neutral-400 mb-1.5 font-medium">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => { setSignupPassword(e.target.value); setError(""); }}
                    placeholder="At least 6 characters"
                    className="w-full px-3.5 py-2.5 pr-11 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-white text-black font-semibold text-sm hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              >
                {loading ? (
                  <span>Creating account...</span>
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <p className="text-[11px] text-neutral-500 flex items-center justify-center gap-1.5 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-neutral-400" />
                First registered account receives Admin access automatically.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
