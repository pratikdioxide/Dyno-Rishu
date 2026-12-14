import { useState, useEffect } from "react";
import { getInitials } from "./constants";

interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: "xxs" | "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  inverted?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  xxs: "w-4 h-4 text-[7px]",
  xs: "w-5 h-5 text-[9px]",
  sm: "w-7 h-7 text-[10px]",
  md: "w-9 h-9 text-xs",
  lg: "w-12 h-12 text-sm",
  xl: "w-20 h-20 text-xl",
};

export const UserAvatar = ({
  name,
  avatarUrl,
  size = "md",
  className = "",
  inverted = false,
}: UserAvatarProps) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const sizeClass = SIZE_CLASSES[size];
  const validUrl =
    avatarUrl &&
    !imgError &&
    (avatarUrl.startsWith("https://") || avatarUrl.startsWith("http://") || avatarUrl.startsWith("data:image/"));

  if (validUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name || "User"}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-white/20 bg-neutral-900 select-none ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center font-semibold tracking-tight select-none border ${
        inverted
          ? "bg-white text-black border-white"
          : "bg-neutral-900 text-white border-white/20"
      } ${className}`}
      aria-label={name || "User"}
    >
      {getInitials(name)}
    </div>
  );
};
