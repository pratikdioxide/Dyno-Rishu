import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getRandomAvatarUrl } from "@/lib/avatarApi";
import type { UserProfile } from "@/components/chat/types";
import type { User } from "@supabase/supabase-js";

const buildFallbackProfile = (u: User): UserProfile => {
  const email = (u.email || "").toLowerCase();
  const metaUsername =
    typeof u.user_metadata?.username === "string" && u.user_metadata.username.trim()
      ? u.user_metadata.username.trim().toLowerCase()
      : (email.split("@")[0] || `user_${u.id.slice(0, 6)}`).replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
  const metaFullName =
    typeof u.user_metadata?.full_name === "string" && u.user_metadata.full_name.trim()
      ? u.user_metadata.full_name.trim()
      : metaUsername;
  const metaAvatar =
    typeof u.user_metadata?.avatar_url === "string" && u.user_metadata.avatar_url.trim()
      ? u.user_metadata.avatar_url.trim()
      : getRandomAvatarUrl(metaUsername);

  return {
    id: u.id,
    username: metaUsername,
    full_name: metaFullName,
    email,
    avatar_url: metaAvatar,
    is_admin: false,
  };
};

interface BanInfo {
  reason?: string;
  banned_by?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  setProfile: (profile: UserProfile) => void;
  loading: boolean;
  isBanned: boolean;
  banInfo: BanInfo;
  isMainAdmin: boolean;
  isSecondAdmin: boolean;
  isAdmin: boolean;
  secondAdminUsernames: Set<string>;
  applySecondAdminChange: (username: string, enabled: boolean) => void;
  refreshAdminRoles: () => Promise<void>;
  handleLogout: () => Promise<void>;
  handleBanned: (info: BanInfo) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfileState] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [isBanned, setIsBanned] = useState(false);
  const [banInfo, setBanInfo] = useState<BanInfo>({});
  const [secondAdminUsernames, setSecondAdminUsernames] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        setProfileState(null);
        setIsBanned(false);
      }
      setAuthLoading(false);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setProfileState(null);
      setProfileLoading(false);
      return;
    }

    let cancelled = false;
    setProfileLoading(true);

    const loadProfile = async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle();

        if (!cancelled && data) {
          let loadedProfile = data as UserProfile;
          const explicitlyRemoved = user.user_metadata?.avatar_removed === true;
          if (!loadedProfile.avatar_url && !explicitlyRemoved) {
            const metaUrl =
              typeof user.user_metadata?.avatar_url === "string" &&
              user.user_metadata.avatar_url.trim()
                ? user.user_metadata.avatar_url.trim()
                : "";
            const assignedAvatar = metaUrl || getRandomAvatarUrl(loadedProfile.username);
            const { data: updatedProfile } = await supabase
              .from("profiles")
              .update({ avatar_url: assignedAvatar })
              .eq("id", user.id)
              .select("*")
              .maybeSingle();
            if (updatedProfile) {
              loadedProfile = updatedProfile as UserProfile;
            } else {
              loadedProfile = { ...loadedProfile, avatar_url: assignedAvatar };
            }
            if (!metaUrl) {
              supabase.auth
                .updateUser({ data: { avatar_url: assignedAvatar } })
                .catch(() => {});
            }
          }
          if (!cancelled) {
            setProfileState(loadedProfile);
            setProfileLoading(false);
          }
          return;
        }

        const fallback = buildFallbackProfile(user);
        if (!error) {
          const { data: inserted } = await supabase
            .from("profiles")
            .insert({
              id: fallback.id,
              username: fallback.username,
              full_name: fallback.full_name,
              email: fallback.email,
              avatar_url: fallback.avatar_url,
              is_admin: false,
            })
            .select("*")
            .maybeSingle();

          if (!cancelled) {
            setProfileState((inserted as UserProfile) || fallback);
            setProfileLoading(false);
            return;
          }
        }

        if (!cancelled) {
          setProfileState(fallback);
          setProfileLoading(false);
        }
      } catch {
        if (!cancelled) {
          setProfileState(buildFallbackProfile(user));
          setProfileLoading(false);
        }
      }
    };

    loadProfile();

    const channel = supabase
      .channel(`my-profile-${user.id}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${user.id}` },
        (payload) => {
          if (payload.new && !cancelled) {
            setProfileState(payload.new as UserProfile);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user]);

  const refreshAdminRoles = useCallback(async () => {
    try {
      const { data } = await supabase.from("admin_roles").select("user_name");
      if (data && Array.isArray(data)) {
        const next = new Set<string>();
        for (const r of data as Array<{ user_name?: string }>) {
          if (r?.user_name) next.add(r.user_name.toLowerCase());
        }
        setSecondAdminUsernames(next);
      }
    } catch {
      /* ignore if table isn't readable yet */
    }
  }, []);

  const applySecondAdminChange = useCallback((username: string, enabled: boolean) => {
    const key = username.trim().toLowerCase();
    if (!key) return;
    setSecondAdminUsernames((prev) => {
      const next = new Set(prev);
      if (enabled) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!user) {
      setSecondAdminUsernames(new Set());
      return;
    }

    refreshAdminRoles();

    const rolesChannel = supabase
      .channel("dyno-admin-roles-rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "admin_roles" },
        () => {
          void refreshAdminRoles();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(rolesChannel);
    };
  }, [user, refreshAdminRoles]);

  useEffect(() => {
    if (!profile) return;
    if (profile.is_admin) {
      setIsBanned(false);
      setBanInfo({});
      return;
    }

    const matchKeys = new Set(
      [profile.id.toLowerCase(), profile.username.toLowerCase(), profile.full_name.toLowerCase()].filter(Boolean)
    );

    const checkBanStatus = async () => {
      const { data: rows } = await supabase
        .from("banned_users")
        .select("*")
        .eq("is_banned", true);

      const match = (rows || []).find((r) =>
        matchKeys.has((r.banned_user || "").toLowerCase())
      );

      if (match) {
        setIsBanned(true);
        setBanInfo({
          reason: match.reason || "No reason provided",
          banned_by: match.banned_by,
        });
      } else {
        setIsBanned(false);
        setBanInfo({});
      }
    };

    checkBanStatus();

    const channel = supabase
      .channel("index-ban-rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "banned_users" },
        (payload) => {
          const row = payload.new as
            | { banned_user?: string; is_banned?: boolean; reason?: string; banned_by?: string }
            | undefined;
          if (row && row.banned_user && matchKeys.has(row.banned_user.toLowerCase())) {
            if (row.is_banned) {
              setIsBanned(true);
              setBanInfo({
                reason: row.reason || "No reason provided",
                banned_by: row.banned_by,
              });
            } else {
              setIsBanned(false);
              setBanInfo({});
            }
          }
        }
      )
      .subscribe();

    const modChannel = supabase
      .channel("dyno-moderation-rt")
      .on("broadcast", { event: "moderation" }, (payload) => {
        const evt = payload.payload as
          | {
              action?: string;
              targetUsername?: string;
              targetUserId?: string;
              reason?: string;
              actor?: string;
              isSecondAdmin?: boolean;
            }
          | undefined;
        if (!evt) return;
        if (evt.action === "role_updated" && evt.targetUsername && typeof evt.isSecondAdmin === "boolean") {
          applySecondAdminChange(evt.targetUsername, evt.isSecondAdmin);
          return;
        }
        const isMe =
          (evt.targetUserId && evt.targetUserId.toLowerCase() === profile.id.toLowerCase()) ||
          (evt.targetUsername && matchKeys.has(evt.targetUsername.toLowerCase()));
        if (!isMe) return;
        if (evt.action === "ban") {
          setIsBanned(true);
          setBanInfo({
            reason: evt.reason || "Banned by admin",
            banned_by: evt.actor,
          });
        } else if (evt.action === "unban") {
          setIsBanned(false);
          setBanInfo({});
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(modChannel);
    };
  }, [profile, applySecondAdminChange]);

  const handleLogout = useCallback(async () => {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("login_recorded_"))
      .forEach((k) => sessionStorage.removeItem(k));
    await supabase.auth.signOut();
    setUser(null);
    setProfileState(null);
    setSecondAdminUsernames(new Set());
    setIsBanned(false);
  }, []);

  const handleBanned = useCallback((info: BanInfo) => {
    setIsBanned(true);
    setBanInfo(info);
  }, []);

  const setProfile = useCallback((next: UserProfile) => {
    setProfileState(next);
  }, []);

  const isMainAdmin = Boolean(profile?.is_admin);
  const isSecondAdmin =
    Boolean(profile) &&
    !isMainAdmin &&
    secondAdminUsernames.has((profile?.username || "").toLowerCase());
  const isAdmin = isMainAdmin || isSecondAdmin;

  const loading = authLoading || (Boolean(user) && profileLoading && !profile);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        setProfile,
        loading,
        isBanned,
        banInfo,
        isMainAdmin,
        isSecondAdmin,
        isAdmin,
        secondAdminUsernames,
        applySecondAdminChange,
        refreshAdminRoles,
        handleLogout,
        handleBanned,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
};
