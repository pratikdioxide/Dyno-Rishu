import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import LoginPage from "@/components/LoginPage";
import ChatBox from "@/components/ChatBox";
import BannedPage from "@/components/BannedPage";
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
    typeof u.user_metadata?.avatar_url === "string" ? u.user_metadata.avatar_url : null;

  return {
    id: u.id,
    username: metaUsername,
    full_name: metaFullName,
    email,
    avatar_url: metaAvatar,
    is_admin: false,
  };
};

const Index = () => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [isBanned, setIsBanned] = useState(false);
  const [banInfo, setBanInfo] = useState<{ reason?: string; banned_by?: string }>({});

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        setProfile(null);
        setIsBanned(false);
      }
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Load (or ensure) user's profile row
  useEffect(() => {
    if (!user) {
      setProfile(null);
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
          setProfile(data as UserProfile);
          setProfileLoading(false);
          return;
        }

        // If profile row doesn't exist yet (e.g. legacy auth user created before trigger),
        // create it via insert with fallback profile data.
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
            setProfile((inserted as UserProfile) || fallback);
            setProfileLoading(false);
            return;
          }
        }

        if (!cancelled) {
          setProfile(fallback);
          setProfileLoading(false);
        }
      } catch {
        if (!cancelled) {
          setProfile(buildFallbackProfile(user));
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
            setProfile(payload.new as UserProfile);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Check ban status + realtime ban subscription
  useEffect(() => {
    if (!profile) return;

    const matchKeys = new Set(
      [profile.id, profile.username.toLowerCase(), profile.full_name.toLowerCase()].filter(Boolean)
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

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile]);

  const handleLogout = useCallback(async () => {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("login_recorded_"))
      .forEach((k) => sessionStorage.removeItem(k));
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setIsBanned(false);
  }, []);

  const handleBanned = useCallback((info: { reason?: string; banned_by?: string }) => {
    setIsBanned(true);
    setBanInfo(info);
  }, []);

  if (loading || (user && profileLoading && !profile)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-black">
        <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user || !profile) {
    return <LoginPage onLogin={() => {}} />;
  }

  if (isBanned) {
    return (
      <BannedPage
        userDisplayName={`${profile.full_name} (@${profile.username})`}
        reason={banInfo.reason}
        bannedBy={banInfo.banned_by}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <ChatBox
      profile={profile}
      onProfileUpdated={setProfile}
      onLogout={handleLogout}
      onBanned={handleBanned}
    />
  );
};

export default Index;
