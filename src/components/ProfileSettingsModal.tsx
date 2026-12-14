import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { UserProfile } from "@/components/chat/types";
import { UserAvatar } from "@/components/chat/UserAvatar";
import {
  X,
  Camera,
  User,
  Mail,
  Lock,
  Check,
  Loader2,
  Trash2,
  LogOut,
  Shield,
  Eye,
  EyeOff,
} from "lucide-react";

interface ProfileSettingsModalProps {
  profile: UserProfile;
  onClose: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onLogout: () => void;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export const ProfileSettingsModal = ({
  profile,
  onClose,
  onProfileUpdated,
  onLogout,
}: ProfileSettingsModalProps) => {
  const [fullName, setFullName] = useState(profile.full_name || "");
  const [username, setUsername] = useState(profile.username || "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || "");
  const [email, setEmail] = useState(profile.email || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [profileStatus, setProfileStatus] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [emailStatus, setEmailStatus] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [passwordStatus, setPasswordStatus] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setProfileStatus({ type: "err", msg: "Please select a valid image file (PNG, JPG, WebP, GIF)." });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setProfileStatus({ type: "err", msg: "Profile image must be 5 MB or smaller." });
      return;
    }

    setUploadingAvatar(true);
    setProfileStatus(null);

    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const filePath = `${profile.id}/${Date.now()}.${ext}`;

      let publicUrl = "";
      const { error: avatarBucketErr } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true, contentType: file.type });

      if (!avatarBucketErr) {
        const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
        publicUrl = data.publicUrl;
      } else {
        // Fallback to chat-images bucket if avatars bucket hasn't been created yet
        const fallbackPath = `avatars/${filePath}`;
        const { error: fallbackErr } = await supabase.storage
          .from("chat-images")
          .upload(fallbackPath, file, { upsert: true, contentType: file.type });
        if (fallbackErr) throw fallbackErr;
        const { data } = supabase.storage.from("chat-images").getPublicUrl(fallbackPath);
        publicUrl = data.publicUrl;
      }

      setAvatarUrl(publicUrl);

      const { data: updated, error: updateErr } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", profile.id)
        .select("*")
        .single();

      if (updateErr) throw updateErr;
      onProfileUpdated(updated as UserProfile);
      setProfileStatus({ type: "ok", msg: "Profile picture updated." });
    } catch (err: unknown) {
      setProfileStatus({
        type: "err",
        msg: err instanceof Error ? err.message : "Failed to upload avatar.",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    setProfileStatus(null);
    try {
      const { data: updated, error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", profile.id)
        .select("*")
        .single();
      if (error) throw error;
      setAvatarUrl("");
      onProfileUpdated(updated as UserProfile);
      setProfileStatus({ type: "ok", msg: "Profile picture removed." });
    } catch (err: unknown) {
      setProfileStatus({
        type: "err",
        msg: err instanceof Error ? err.message : "Failed to remove avatar.",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanUsername = username.trim().replace(/^@+/, "").toLowerCase();
    const cleanAvatarUrl = avatarUrl.trim();

    if (cleanName.length < 2) {
      setProfileStatus({ type: "err", msg: "Display name must be at least 2 characters." });
      return;
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setProfileStatus({
        type: "err",
        msg: "Username must be 3–24 characters (letters, numbers, underscores).",
      });
      return;
    }
    if (cleanAvatarUrl && !/^https?:\/\//i.test(cleanAvatarUrl)) {
      setProfileStatus({ type: "err", msg: "Avatar URL must start with https:// or http://." });
      return;
    }

    setSavingProfile(true);
    setProfileStatus(null);

    try {
      const { data: updated, error } = await supabase
        .from("profiles")
        .update({
          full_name: cleanName,
          username: cleanUsername,
          avatar_url: cleanAvatarUrl || null,
        })
        .eq("id", profile.id)
        .select("*")
        .single();

      if (error) {
        if (error.code === "23505") {
          setProfileStatus({ type: "err", msg: "That username is already taken." });
        } else {
          setProfileStatus({ type: "err", msg: error.message });
        }
        setSavingProfile(false);
        return;
      }

      // Sync auth user metadata best-effort
      supabase.auth.updateUser({
        data: { username: cleanUsername, full_name: cleanName, avatar_url: cleanAvatarUrl || null },
      }).catch(() => {});

      onProfileUpdated(updated as UserProfile);
      setProfileStatus({ type: "ok", msg: "Profile details saved." });
    } catch (err: unknown) {
      setProfileStatus({
        type: "err",
        msg: err instanceof Error ? err.message : "Failed to save profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setEmailStatus({ type: "err", msg: "Enter a valid email address." });
      return;
    }
    if (cleanEmail === profile.email.toLowerCase()) {
      setEmailStatus({ type: "err", msg: "That is already your current email." });
      return;
    }

    setSavingEmail(true);
    setEmailStatus(null);

    try {
      const { data, error } = await supabase.auth.updateUser({ email: cleanEmail });
      if (error) throw error;

      // Update profile email when immediately changed; otherwise Supabase sends confirmation link
      if (data.user?.email?.toLowerCase() === cleanEmail) {
        const { data: updated } = await supabase
          .from("profiles")
          .update({ email: cleanEmail })
          .eq("id", profile.id)
          .select("*")
          .single();
        if (updated) onProfileUpdated(updated as UserProfile);
        setEmailStatus({ type: "ok", msg: "Email address updated." });
      } else {
        setEmailStatus({
          type: "ok",
          msg: "Confirmation link sent to your new email. Confirm it to complete the change.",
        });
      }
    } catch (err: unknown) {
      setEmailStatus({
        type: "err",
        msg: err instanceof Error ? err.message : "Failed to update email.",
      });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setPasswordStatus({ type: "err", msg: "Password must be at least 6 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: "err", msg: "Passwords do not match." });
      return;
    }

    setSavingPassword(true);
    setPasswordStatus(null);

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus({ type: "ok", msg: "Password updated successfully." });
    } catch (err: unknown) {
      setPasswordStatus({
        type: "err",
        msg: err instanceof Error ? err.message : "Failed to update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#0a0a0a] border border-white/15 rounded-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <User className="w-4 h-4 text-white" />
            <h2 className="text-sm font-semibold text-white">Profile & Account Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Avatar & Identity Header */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-white/10">
            <div className="relative shrink-0 w-fit">
              <UserAvatar name={fullName || username} avatarUrl={avatarUrl} size="xl" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white text-black flex items-center justify-center border-2 border-[#0a0a0a] hover:bg-neutral-200 transition-colors disabled:opacity-50"
                title="Upload profile picture"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-semibold text-white truncate">
                  {profile.full_name}
                </h3>
                {profile.is_admin && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-white text-black">
                    <Shield className="w-3 h-3" />
                    Admin
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">@{profile.username}</p>
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-medium text-white hover:bg-white/15 transition-colors disabled:opacity-50"
                >
                  {uploadingAvatar ? "Uploading..." : "Upload photo"}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={uploadingAvatar}
                    className="px-3 py-1.5 rounded-lg border border-white/10 text-xs font-medium text-neutral-400 hover:text-white hover:border-white/25 transition-colors inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Profile Info Form */}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
              <User className="w-3.5 h-3.5" />
              Public Profile
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">Display Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">Username</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 text-sm">
                    @
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                    maxLength={24}
                    className="w-full pl-7 pr-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
                    required
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">
                Profile Picture URL (optional)
              </label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
              />
            </div>

            {profileStatus && (
              <p
                className={`text-xs ${
                  profileStatus.type === "ok" ? "text-white" : "text-red-400"
                }`}
              >
                {profileStatus.msg}
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40 transition-colors inline-flex items-center gap-1.5"
            >
              {savingProfile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Save Profile
            </button>
          </form>

          {/* Email Form */}
          <form onSubmit={handleSaveEmail} className="space-y-3.5 pt-5 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
              <Mail className="w-3.5 h-3.5" />
              Email Address
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="flex-1 px-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
                required
              />
              <button
                type="submit"
                disabled={savingEmail}
                className="px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white hover:text-black disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                {savingEmail && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Update Email
              </button>
            </div>

            {emailStatus && (
              <p className={`text-xs ${emailStatus.type === "ok" ? "text-white" : "text-red-400"}`}>
                {emailStatus.msg}
              </p>
            )}
          </form>

          {/* Password Form */}
          <form onSubmit={handleSavePassword} className="space-y-3.5 pt-5 border-t border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
                <Lock className="w-3.5 h-3.5" />
                Change Password
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="text-[11px] text-neutral-400 hover:text-white inline-flex items-center gap-1"
              >
                {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showPasswords ? "Hide" : "Show"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type={showPasswords ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
              />
              <input
                type={showPasswords ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                autoComplete="new-password"
                className="w-full px-3 py-2 rounded-xl bg-black border border-white/15 text-sm text-white placeholder:text-neutral-600 focus:border-white outline-none"
              />
            </div>

            {passwordStatus && (
              <p
                className={`text-xs ${
                  passwordStatus.type === "ok" ? "text-white" : "text-red-400"
                }`}
              >
                {passwordStatus.msg}
              </p>
            )}

            <button
              type="submit"
              disabled={savingPassword || !newPassword}
              className="px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white hover:text-black disabled:opacity-40 transition-colors inline-flex items-center gap-1.5"
            >
              {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Update Password
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-black flex items-center justify-between shrink-0">
          <span className="text-[11px] text-neutral-500">
            Role: {profile.is_admin ? "Founder (Admin)" : "Member"}
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/15 text-xs font-medium transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
