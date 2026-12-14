import { useEffect, useState } from "react";
import { X, Shield } from "lucide-react";
import { AdminPortal, type AdminPortalProps } from "./AdminPortal";

interface MobileAdminModalProps extends AdminPortalProps {
  open: boolean;
  onClose: () => void;
  buttonRect: DOMRect | null;
}

export const MobileAdminModal = ({
  open,
  onClose,
  buttonRect,
  ...portalProps
}: MobileAdminModalProps) => {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [transformOrigin, setTransformOrigin] = useState("top right");

  useEffect(() => {
    if (open) {
      if (buttonRect) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const panelW = Math.min(vw * 0.92, 380);
        const panelH = Math.min(vh * 0.88, 560);
        const ox = Math.round(buttonRect.left + buttonRect.width / 2 - (vw - panelW) / 2);
        const oy = Math.round(buttonRect.top + buttonRect.height / 2 - (vh - panelH) / 2);
        setTransformOrigin(`${ox}px ${oy}px`);
      }
      setMounted(true);
      const t = setTimeout(() => setVisible(true), 16);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
      const t = setTimeout(() => setMounted(false), 300);
      return () => clearTimeout(t);
    }
  }, [open, buttonRect]);

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center sm:hidden"
      onClick={onClose}
    >
      <div
        className="absolute inset-0 bg-black/80 transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      />
      <div
        className="relative w-[92%] max-w-[380px] rounded-2xl z-10 max-h-[88vh] overflow-y-auto border border-white/15 bg-black shadow-2xl"
        style={{
          transformOrigin,
          transform: visible ? "scale(1)" : "scale(0.05)",
          opacity: visible ? 1 : 0,
          transition: visible
            ? "transform 260ms cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 200ms ease"
            : "transform 220ms cubic-bezier(0.4, 0, 1, 1), opacity 180ms ease",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 rounded-t-2xl bg-[#0a0a0a]">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-white text-black">
              <Shield className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-white tracking-wide">Admin Panel</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <AdminPortal {...portalProps} channelId="mobile" />
      </div>
    </div>
  );
};
