import { useState, useMemo } from "react";
import {
  VolumeX, Volume2 as VolumeOn, ShieldOff, ShieldCheck,
  Trash2, MessageSquareOff, Image, Film, Layers,
  Gamepad2, File as FileIcon, Database, Sparkles,
  Users, CloudUpload, Search, Loader2,
} from "lucide-react";
import { StorageIndicator } from "./MediaComponents";
import { UserAvatar } from "./UserAvatar";
import type { UserProfile } from "./types";

export interface AdminPortalProps {
  currentUserId: string;
  members: UserProfile[];
  onlineUserIds: Set<string>;
  mutedUsers: Set<string>;
  bannedUsers: Set<string>;
  onMuteUser: (target: UserProfile) => void;
  onUnmuteUser: (target: UserProfile) => void;
  onBanUser: (target: UserProfile) => void;
  onUnbanUser: (target: UserProfile) => void;
  onBackupAllToDiscord: () => void;
  backupProgress: { active: boolean; current: number; total: number; status: string };
  onClear: () => void;
  onClearImages: () => void;
  onClearVideos: () => void;
  onClearMedia: () => void;
  onClearGames: () => void;
  onClearFiles: () => void;
  onClearAi: () => void;
  channelId?: string;
}

export const AdminPortal = ({
  currentUserId,
  members,
  onlineUserIds,
  mutedUsers,
  bannedUsers,
  onMuteUser,
  onUnmuteUser,
  onBanUser,
  onUnbanUser,
  onBackupAllToDiscord,
  backupProgress,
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
      .filter((m) => m.id !== currentUserId)
      .filter((m) =>
        !q ||
        m.username.toLowerCase().includes(q) ||
        m.full_name.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aOn = onlineUserIds.has(a.id) ? 1 : 0;
        const bOn = onlineUserIds.has(b.id) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return a.full_name.localeCompare(b.full_name);
      });
  }, [members, currentUserId, memberQuery, onlineUserIds]);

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
          <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-0.5">
            {otherMembers.map((member) => {
              const isOnline = onlineUserIds.has(member.id);
              const isMuted = mutedUsers.has(member.username.toLowerCase());
              const isBanned = bannedUsers.has(member.username.toLowerCase());
              return (
                <div
                  key={member.id}
                  className="p-2 rounded-xl bg-[#0a0a0a] border border-white/10 space-y-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="relative shrink-0">
                      <UserAvatar name={member.full_name} avatarUrl={member.avatar_url} size="sm" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0a0a0a] ${
                          isOnline ? "bg-white" : "bg-neutral-700"
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-white truncate leading-tight">
                        {member.full_name}
                      </p>
                      <p className="text-[10px] text-neutral-500 truncate leading-tight">
                        @{member.username}
                        {isBanned ? " · banned" : isMuted ? " · muted" : ""}
                      </p>
                    </div>
                  </div>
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Discord Backup ── */}
      <div className="px-3 py-3 space-y-2">
        <div className="flex items-center gap-1.5">
          <CloudUpload className="w-3 h-3 text-neutral-400" />
          <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
            Discord Backup
          </span>
        </div>
        <button
          onClick={onBackupAllToDiscord}
          disabled={backupProgress.active}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-semibold bg-white text-black hover:bg-neutral-200 disabled:opacity-50 transition-colors"
        >
          {backupProgress.active ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Backing up ({backupProgress.current}/{backupProgress.total})
            </>
          ) : (
            <>
              <CloudUpload className="w-3.5 h-3.5" />
              Backup All to Discord
            </>
          )}
        </button>
        {backupProgress.status && (
          <p className="text-[10px] text-neutral-400 leading-snug">{backupProgress.status}</p>
        )}
        <p className="text-[10px] text-neutral-500 leading-snug">
          New messages, images, videos, audio, and files also back up automatically when webhooks are set.
        </p>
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
