import { useState, useEffect, useMemo } from "react";
import { X, KeyRound, Eye, EyeOff, RefreshCw, Copy, Check, Loader2, Shield } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { UserAvatar } from "./UserAvatar";
import type { UserProfile } from "./types";

interface AdminPasswordModalProps {
  target: UserProfile | null;
  isTargetSecondAdmin: boolean;
  onClose: () => void;
  onSuccess?: (target: UserProfile) => void;
}

function generateStrongPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*-_";
  const all = upper + lower + digits + symbols;

  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);

  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle with crypto entropy
  const shuffleBytes = new Uint32Array(length);
  crypto.getRandomValues(shuffleBytes);
  for (let i = length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function scorePassword(pwd: string): { score: number; label: string } {
  if (!pwd) return { score: 0, label: "" };
  let score = 0;
  if (pwd.length >= 6) score++;
  if (pwd.length >= 10) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score++;
  const labels = ["", "Weak", "Fair", "Good", "Strong"];
  return { score, label: labels[score] || "Weak" };
}

export const AdminPasswordModal = ({
  target,
  isTargetSecondAdmin,
  onClose,
  onSuccess,
}: AdminPasswordModalProps) => {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNewPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setSaving(false);
    setError(null);
    setDone(false);
    setCopied(false);
  }, [target?.id]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, saving, onClose]);

  const strength = useMemo(() => scorePassword(newPassword), [newPassword]);
  const passwordsMatch = confirmPassword.length === 0 || newPassword === confirmPassword;
  const canSubmit =
    !saving &&
    newPassword.length >= 6 &&
    newPassword.length <= 128 &&
    confirmPassword === newPassword;

  if (!target) return null;

  const handleGenerate = () => {
    const generated = generateStrongPassword(14);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    setError(null);
    setDone(false);
  };

  const handleCopy = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard failures */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword.length > 128) {
      setError("Password must be 128 characters or fewer.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        setError("Your session expired. Please sign in again.");
        setSaving(false);
        return;
      }

      const res = await fetch("/api/admin-reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          targetUserId: target.id,
          newPassword,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not update password.");
        setSaving(false);
        return;
      }

      setDone(true);
      onSuccess?.(target);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[99996] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-[380px] bg-[#0a0a0a] border border-white/15 rounded-2xl shadow-2xl overflow-hidden animate-message-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white text-black flex items-center justify-center shrink-0">
              <KeyRound className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white leading-tight">
                Change Password
              </h3>
              <p className="text-[11px] text-neutral-500 leading-tight mt-0.5">
                No current password required
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !saving && onClose()}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close password modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target user summary */}
        <div className="px-4 py-3 bg-white/[0.03] border-b border-white/10 flex items-center gap-3">
          <UserAvatar name={target.full_name} avatarUrl={target.avatar_url} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-sm font-semibold text-white truncate">{target.full_name}</p>
              {isTargetSecondAdmin && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-[9px] font-semibold uppercase tracking-wider text-white shrink-0">
                  <Shield className="w-2.5 h-2.5" /> Co-Admin
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-400 truncate">@{target.username}</p>
          </div>
        </div>

        {done ? (
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-white/[0.05] border border-white/15">
              <div className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                <Check className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white leading-tight">Password updated</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  @{target.username} can now sign in with the new password.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy Password"}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl bg-white text-black hover:bg-neutral-200 text-xs font-semibold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            {/* Utility bar */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-neutral-400">New credentials</span>
              <div className="flex items-center gap-1.5">
                {newPassword && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-300 transition-colors"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium bg-white/10 hover:bg-white/15 border border-white/15 text-white transition-colors"
                >
                  <RefreshCw className="w-3 h-3" /> Generate
                </button>
              </div>
            </div>

            {/* New password input */}
            <div className="space-y-1.5">
              <label htmlFor="admin-new-pwd" className="text-xs font-medium text-neutral-300 block">
                New Password
              </label>
              <div className="relative">
                <input
                  id="admin-new-pwd"
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
                  autoFocus
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white/50 outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-white transition-colors"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Strength meter */}
              {newPassword && (
                <div className="flex items-center gap-2 pt-0.5">
                  <div className="flex-1 grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`h-1 rounded-full transition-colors ${
                          level <= strength.score ? "bg-white" : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-medium text-neutral-400 w-11 text-right">
                    {strength.label}
                  </span>
                </div>
              )}
            </div>

            {/* Confirm password input */}
            <div className="space-y-1.5">
              <label htmlFor="admin-confirm-pwd" className="text-xs font-medium text-neutral-300 block">
                Confirm New Password
              </label>
              <input
                id="admin-confirm-pwd"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                className={`w-full px-3.5 py-2.5 rounded-xl bg-black border text-sm text-white placeholder:text-neutral-600 outline-none transition-colors ${
                  passwordsMatch
                    ? "border-white/15 focus:border-white/50"
                    : "border-red-500/60 focus:border-red-400"
                }`}
              />
              {!passwordsMatch && (
                <p className="text-[11px] text-red-400">Passwords do not match.</p>
              )}
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-400">
                {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white text-black hover:bg-neutral-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{saving ? "Updating..." : "Set Password"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
