import { useState, useMemo } from "react";
import {
  VolumeX, Volume2 as VolumeOn, ShieldOff, ShieldCheck, Shield,
  Trash2, MessageSquareOff, Image, Film, Layers,
  Gamepad2, File as FileIcon, Database, Sparkles,
  Users, Search, KeyRound,
} from "lucide-react";
import { StorageIndicator } from "./MediaComponents";
import { UserAvatar } from "./UserAvatar";
import type { UserProfile } from "./types";

export interface AdminPortalProps {
  currentUserId: string;
  isMainAdmin: boolean;
  secondAdminUsernames: Set<string>;
  members: UserProfile[];
  onlineUserIds: Set<string>;
  lastActiveMap?: Record<string, string>;
  onSelectMember?: (member: UserProfile) => void;
  mutedUsers: Set<string>;
  bannedUsers: Set<string>;
  onMuteUser: (target: UserProfile) => void;
  onUnmuteUser: (target: UserProfile) => void;
  onBanUser: (target: UserProfile) => void;
  onUnbanUser: (target: UserProfile) => void;
  onToggleSecondAdmin?: (target: UserProfile, makeAdmin: boolean) => void;
  onResetPassword?: (target: UserProfile) => void;
  onClear: () => void;
  onClearImages: () => void;
  onClearVideos: () => void;
  onClearMedia: () => void;
  onClearGames: () => void;
  onClearFiles: () => void;
  onClearAi: () => void;
  channelId?: string;
}

const formatRelativeActive = (iso?: string): string | null => {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

export const AdminPortal = ({
  currentUserId,
  isMainAdmin,
  secondAdminUsernames,
  members,
  onlineUserIds,
  lastActiveMap,
  onSelectMember,
  mutedUsers,
  bannedUsers,
  onMuteUser,
  onUnmuteUser,
  onBanUser,
  onUnbanUser,
  onToggleSecondAdmin,
  onResetPassword,
  onClear,
  onClearImages,
  onClearVideos,
  onClearMedia,
  onClearGames,
  onClearFiles,
  onClearAi,
}: AdminPortalProps) => {
  const [memberQuery, setMemberQuery] = useState("");

  const otherMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return members
      .filter((m) => m.id !== currentUserId && !m.is_admin)
      .filter((m) =>
        !q ||
        m.username.toLowerCase().includes(q) ||
        m.full_name.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aRole = secondAdminUsernames.has(a.username.toLowerCase()) ? 1 : 0;
        const bRole = secondAdminUsernames.has(b.username.toLowerCase()) ? 1 : 0;
        if (aRole !== bRole) return bRole - aRole;
        const aOn = onlineUserIds.has(a.id) ? 1 : 0;
        const bOn = onlineUserIds.has(b.id) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return a.full_name.localeCompare(b.full_name);
      });
  }, [members, currentUserId, memberQuery, onlineUserIds, secondAdminUsernames]);

  return (
    <div className="flex flex-col divide-y divide-white/10 bg-black text-white">
      {/* ── Members Moderation ── */}
      <div className="px-3 py-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Users className="w-3 h-3 text-neutral-400" />
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
              Members ({otherMembers.length})
            </span>
          </div>
        </div>

        {members.length > 4 && (
          <div className="relative">
            <Search className="w-3 h-3 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder="Filter members..."
              className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-[#0a0a0a] border border-white/10 text-[11px] text-white placeholder:text-neutral-600 focus:border-white/40 outline-none"
            />
          </div>
        )}

        {otherMembers.length === 0 ? (
          <p className="text-[11px] text-neutral-500 py-1">
            No other members have joined yet.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-0.5">
            {otherMembers.map((member) => {
              const memberKey = member.username.toLowerCase();
              const isOnline = onlineUserIds.has(member.id);
              const isMuted = mutedUsers.has(memberKey);
              const isBanned = bannedUsers.has(memberKey);
              const isMemberSecondAdmin = secondAdminUsernames.has(memberKey);
              const canModerate = isMainAdmin || !isMemberSecondAdmin;
              const lastActiveLabel = !isOnline
                ? formatRelativeActive(lastActiveMap?.[memberKey])
                : null;
              return (
                <div
                  key={member.id}
                  className="p-2 rounded-xl bg-[#0a0a0a] border border-white/10 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectMember?.(member)}
                    className="w-full flex items-center gap-2 min-w-0 text-left rounded-lg hover:bg-white/5 p-0.5 -m-0.5 transition-colors cursor-pointer"
                    title="View profile & last active"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar name={member.full_name} avatarUrl={member.avatar_url} size="sm" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0a0a0a] ${
                          isOnline ? "bg-[#22c55e]" : "bg-neutral-700"
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <p className="text-[11px] font-semibold text-white truncate leading-tight">
                          {member.full_name}
                        </p>
                        {isMemberSecondAdmin && (
                          <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-white/10 border border-white/20 text-[8px] font-semibold uppercase tracking-wider text-white shrink-0 leading-none">
                            <Shield className="w-2 h-2" /> Admin
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-neutral-500 truncate leading-tight">
                        @{member.username}
                        {isBanned
                          ? " · banned"
                          : isMuted
                          ? " · muted"
                          : isOnline
                          ? " · Online"
                          : lastActiveLabel
                          ? ` · Active ${lastActiveLabel}`
                          : ""}
                      </p>
                    </div>
                  </button>
                  {canModerate && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {isMuted ? (
                        <button
                          onClick={() => onUnmuteUser(member)}
                          className="flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-semibold bg-white text-black hover:bg-neutral-200 transition-colors"
                        >
                          <VolumeOn className="w-3 h-3" /> Unmute
                        </button>
                      ) : (
                        <button
                          onClick={() => onMuteUser(member)}
                          className="flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
                        >
                          <VolumeX className="w-3 h-3" /> Mute
                        </button>
                      )}
                      {isBanned ? (
                        <button
                          onClick={() => onUnbanUser(member)}
                          className="flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-semibold bg-white text-black hover:bg-neutral-200 transition-colors"
                        >
                          <ShieldCheck className="w-3 h-3" /> Unban
                        </button>
                      ) : (
                        <button
                          onClick={() => onBanUser(member)}
                          className="flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-medium bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-colors"
                        >
                          <ShieldOff className="w-3 h-3" /> Ban
                        </button>
                      )}
                    </div>
                  )}
                  <div className={isMainAdmin && onToggleSecondAdmin ? "grid grid-cols-2 gap-1.5" : ""}>
                    {isMainAdmin && onToggleSecondAdmin && (
                      <button
                        type="button"
                        onClick={() => onToggleSecondAdmin(member, !isMemberSecondAdmin)}
                        className={`flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-medium transition-colors border ${
                          isMemberSecondAdmin
                            ? "bg-white text-black border-white hover:bg-neutral-200 font-semibold"
                            : "bg-white/5 hover:bg-white/10 text-neutral-200 border-white/15"
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        {isMemberSecondAdmin ? "Demote" : "Make Admin"}
                      </button>
                    )}
                    {onResetPassword && (
                      <button
                        type="button"
                        onClick={() => onResetPassword(member)}
                        className="w-full flex items-center justify-center gap-1 py-1 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-neutral-200 border border-white/15 transition-colors"
                      >
                        <KeyRound className="w-3 h-3" /> Password
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Clear Chat ── */}
      <div className="px-3 py-3 space-y-2">
        <div className="flex items-center gap-1.5">
          <Trash2 className="w-3 h-3 text-red-400/80" />
          <span className="text-[10px] font-bold text-red-400/80 uppercase tracking-wider">
            Clear Chat
          </span>
        </div>
        <button
          onClick={onClear}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-semibold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-colors"
        >
          <MessageSquareOff className="w-3.5 h-3.5" /> All Messages
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={onClearImages}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <Image className="w-3 h-3" /> Images
          </button>
          <button
            onClick={onClearVideos}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <Film className="w-3 h-3" /> Videos
          </button>
          <button
            onClick={onClearMedia}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <Layers className="w-3 h-3" /> All Media
          </button>
          <button
            onClick={onClearGames}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <Gamepad2 className="w-3 h-3" /> Games
          </button>
          <button
            onClick={onClearFiles}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <FileIcon className="w-3 h-3" /> Files
          </button>
          <button
            onClick={onClearAi}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-[#0a0a0a] hover:bg-white/10 text-neutral-300 border border-white/10 transition-colors"
          >
            <Sparkles className="w-3 h-3" /> AI
          </button>
        </div>
      </div>

      {/* ── Storage ── */}
      <div className="px-3 py-3 space-y-2">
        <div className="flex items-center gap-1.5">
          <Database className="w-3 h-3 text-neutral-400" />
          <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
            Storage
          </span>
        </div>
        <StorageIndicator inline={true} />
      </div>
    </div>
  );
};
