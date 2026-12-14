# Instagram-style message UX overhaul

Scope is purely UI/presentation in `src/components/ChatBox.tsx` — no schema or data changes.

## 1. Unified "You replied to X" preview for every bubble type

Today each bubble (text, image, video, file, audio, gif, sticker, game, etc.) renders its own ad-hoc reply pill — ~10 near-duplicate JSX blocks (lines 4665–4830). Several types (audio, video, sticker, gif) show only filename or nothing.

- Introduce one `<InstagramReplyPreview msg replyPreview isMine onJump />` component that renders the IG header line ("You replied to <name> 💀🤝") above the bubble, plus a small rounded "quoted card" that:
  - Text → 1–2 line text snippet
  - Image → small thumb + "Photo"
  - Video → thumb with play overlay + "Video"
  - GIF / sticker → square thumb + "GIF" / "Sticker"
  - Audio / voice → waveform icon + "Audio"
  - File → file icon + filename
  - Game / leaderboard → game icon + label
  - Hidden / invisible → "Hidden message"
- Use existing `getReplyPreview` (already returns `fileType`, `imageUrl`, `content`, `isInvisible`) — extend it to also return `senderId` so the header can decide "yourself" vs other name.
- Replace all ~10 inline `{replyPreview && msg.reply_to_id && (...)}` blocks with one render call so every message type matches the screenshots (image-8 / image-9).

## 2. Instagram-style 3-dot action menu per message

Currently the bubble exposes inline icon buttons (emoji, edit, reply) on hover. On mobile (long-press quick bar) Copy lives next to reactions.

- Replace the inline action row with a single vertical `MoreVertical` (3 dots) button that sits next to the bubble (left for "their" messages, right for "mine"), matching the attached screenshot.
- Tapping it opens a small floating menu, fixed-positioned from the button's `getBoundingClientRect()`, with:
  - Reply
  - Copy (text → clipboard; for media → copy caption/URL)
  - Edit (only `isMine && content`)
  - React (opens the existing `EmojiReactionPicker`)
  - View edit history (only if `edited_at`)
- Long-press on mobile keeps opening the quick reaction bar, and that bar also gets the same Copy + Edit items so the IG feel matches on touch.

## 3. Instagram-style emoji/reaction icon

The current `SmilePlus` lucide icon is replaced with an inline SVG matching IG's "smile with +" outline (white stroke, rounded). Used in:
- The new 3-dot menu's "React" row
- The bottom-left affordance under each bubble shown in the screenshot

## 4. Emoji picker + 3-dot menu anchored to the message on scroll

Today `emojiPickerState = { msgId, rect }` stores a one-time `DOMRect` and the picker is rendered `position: fixed` against that frozen rect. When the user scrolls, the picker stays glued to the viewport instead of following the bubble (the bug in the prompt). The 3-dot menu will have the same requirement.

- Replace the stored rect with a `msgId` + a ref to the originating button (or compute live rect each frame).
- Render the picker / menu in a portal but recompute position on every scroll/resize:
  - `useLayoutEffect` adds `scroll` (capture, passive) and `resize` listeners; also a `requestAnimationFrame` loop while open, OR an `IntersectionObserver` + scroll handler that reads `anchorEl.getBoundingClientRect()` and updates `style.top/left`.
  - Close automatically if the anchor scrolls fully out of view.
- Same hook reused for the new 3-dot floating menu so both follow the bubble exactly like Instagram.

## Technical notes

- All edits localized to `src/components/ChatBox.tsx` (plus possibly a tiny new file `src/components/instagram-icons.tsx` for the SVGs — optional).
- `EmojiReactionPicker` signature changes from `anchorRect: DOMRect` to `anchorEl: HTMLElement | (() => DOMRect | null)`; same for the new `MessageActionMenu`.
- `getReplyPreview` extended to return `senderId` / `senderName` so the header text "You replied to chota don 💀🤝" / "You replied to yourself" can be rendered exactly like the screenshots.
- No backend, RLS, or migration changes.
- No changes to message fetch/pagination, scroll-restore, or RunCat.

## Out of scope

- Adding new emoji reactions / data model
- Reordering bubble layout beyond what the IG screenshots show
- Deletion (the screenshots don't include it, and existing flow has no delete)

```text
[bubble row]
 ┌────────────────────────┐    ⋮   ← new 3-dot opener (anchored, scroll-follows)
 │  You replied to X 💀🤝 │
 │  ┌──────────────────┐  │
 │  │ quoted preview   │  │   ← unified IG preview component
 │  └──────────────────┘  │
 │  message bubble        │
 └────────────────────────┘
      ⋮   ↺   ☺(IG)        ← bottom row uses new IG smile icon
```
