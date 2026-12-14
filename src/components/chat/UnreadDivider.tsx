interface UnreadDividerProps {
  count: number;
}

export const UnreadDivider = ({ count }: UnreadDividerProps) => {
  if (count <= 0) return null;
  return (
    <div className="flex items-center gap-3 my-4 px-2" aria-label={`${count} unread messages`}>
      <div className="flex-1 h-px bg-white/20" />
      <span className="text-[11px] font-semibold uppercase tracking-wider text-white px-2.5 py-1 rounded-full bg-white/10 border border-white/20">
        {count} unread message{count === 1 ? "" : "s"}
      </span>
      <div className="flex-1 h-px bg-white/20" />
    </div>
  );
};
