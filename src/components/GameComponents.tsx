import React, { useState, useCallback, useMemo, useRef } from "react";
import { Gamepad2, Flag, RotateCcw, List } from "lucide-react";
import { Chess, type Square } from "chess.js";

// ─── Shared Types ─────────────────────────────────────────────────────────────
export interface GameSession {
  id: string;
  message_id: string;
  game_type: "rps" | "ttt" | "chess";
  created_by: string;
  state: Record<string, unknown>;
  status: "waiting" | "active" | "finished";
  winner: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Chess ────────────────────────────────────────────────────────────────────
export interface ChessState {
  fen: string;
  player1: string;
  player2: string | null;
  moves: string[];
}

export const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

interface ChessGameProps {
  session: GameSession;
  isMine: boolean;
  userDisplayName: string;
  otherDisplayName: string;
  onMove: (from: string, to: string, promotion?: string) => void;
  onResign: () => void;
  onNewGame: () => void;
}

const PIECE_SYMBOLS: Record<string, string> = {
  wK: "♔", wQ: "♕", wR: "♖", wB: "♗", wN: "♘", wP: "♙",
  bK: "♚", bQ: "♛", bR: "♜", bB: "♝", bN: "♞", bP: "♟",
};

const FILES = ["a","b","c","d","e","f","g","h"];
const RANKS = [8,7,6,5,4,3,2,1];

const PROMOTION_PIECES = [
  { piece: "q", label: "♛", name: "Queen" },
  { piece: "r", label: "♜", name: "Rook" },
  { piece: "b", label: "♝", name: "Bishop" },
  { piece: "n", label: "♞", name: "Knight" },
];

const PromotionDialog = ({ color, onSelect, onCancel }: { color: "white" | "black"; onSelect: (piece: string) => void; onCancel: () => void; }) => (
  <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 rounded-lg" onClick={(e) => { e.stopPropagation(); onCancel(); }}>
    <div className="bg-[#0a0a0a] border border-white/25 rounded-xl p-3 flex flex-col items-center gap-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <p className="text-[10px] text-white font-semibold">Promote pawn to:</p>
      <div className="flex gap-2">
        {PROMOTION_PIECES.map(({ piece, label, name }) => (
          <button
            key={piece}
            onClick={(e) => { e.stopPropagation(); onSelect(piece); }}
            title={name}
            className={`w-10 h-10 rounded-lg flex items-center justify-center text-2xl transition-all hover:scale-110 active:scale-95 border ${
              color === "white"
                ? "bg-white text-black border-white hover:bg-neutral-200"
                : "bg-[#1a1a1a] text-white border-white/25 hover:bg-[#2a2a2a]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <button onClick={(e) => { e.stopPropagation(); onCancel(); }} className="text-[10px] text-white/60 hover:text-white mt-1">
        Cancel
      </button>
    </div>
  </div>
);

const BOARD_SIZE = 320;
const SQ_SIZE = BOARD_SIZE / 8;

interface CustomBoardProps {
  game: Chess;
  orientation: "white" | "black";
  isMyTurn: boolean;
  lastFrom: string | null;
  lastTo: string | null;
  checkSquare: string | null;
  onMove: (from: string, to: string) => void;
}

const CustomChessBoard = ({ game, orientation, isMyTurn, lastFrom, lastTo, checkSquare, onMove }: CustomBoardProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const ranks = orientation === "white" ? RANKS : [...RANKS].reverse();
  const files = orientation === "white" ? FILES : [...FILES].reverse();

  const legalTargets = useMemo(() => {
    if (!selected) return [];
    return game.moves({ square: selected as Square, verbose: true }).map((m) => m.to);
  }, [selected, game]);

  const clickableSquares = useMemo(() => {
    if (!isMyTurn) return new Set<string>();
    const myColor = game.turn();
    const squares = new Set<string>();
    const board = game.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.color === myColor) {
          const sq = `${FILES[c]}${8 - r}`;
          if (game.moves({ square: sq as Square, verbose: true }).length > 0) squares.add(sq);
        }
      }
    }
    return squares;
  }, [isMyTurn, game]);

  const handleSquareClick = (sq: string) => {
    if (!isMyTurn) return;
    if (selected) {
      if (legalTargets.includes(sq as Square)) {
        onMove(selected, sq as Square);
        setSelected(null);
      } else {
        const piece = game.get(sq as Square);
        const myColor = game.turn();
        if (piece && piece.color === myColor) setSelected(sq);
        else setSelected(null);
      }
    } else {
      const piece = game.get(sq as Square);
      const myColor = game.turn();
      if (piece && piece.color === myColor) setSelected(sq);
    }
  };

  const board = game.board();
  return (
    <div
      ref={boardRef}
      className="relative rounded-lg overflow-hidden select-none border border-white/20 mx-auto"
      style={{ width: BOARD_SIZE, height: BOARD_SIZE }}
      onClick={(e) => e.stopPropagation()}
    >
      {ranks.map((rank, ri) => files.map((file, fi) => {
        const sq = `${file}${rank}`;
        const isLight = (ri + fi) % 2 === 0;
        const boardRow = 8 - rank;
        const boardCol = orientation === "white" ? fi : 7 - fi;
        const piece = board[boardRow]?.[boardCol];
        const pieceKey = piece ? `${piece.color}${piece.type.toUpperCase()}` : null;
        const isSelected = selected === sq;
        const isLegal = legalTargets.includes(sq as Square);
        const isLastFrom = lastFrom === sq;
        const isLastTo = lastTo === sq;
        const isCheck = checkSquare === sq;
        const isClickable = clickableSquares.has(sq);

        let bg = isLight ? "#e5e5e5" : "#383838";
        if (isLastFrom || isLastTo) bg = isLight ? "#c4c4c4" : "#595959";
        if (isSelected) bg = "#9e9e9e";
        if (isCheck) bg = "rgba(239,68,68,0.72)";

        return (
          <div
            key={sq}
            style={{
              position: "absolute",
              left: fi * SQ_SIZE,
              top: ri * SQ_SIZE,
              width: SQ_SIZE,
              height: SQ_SIZE,
              backgroundColor: bg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: isClickable || isLegal ? "pointer" : "default",
              boxSizing: "border-box",
              border: isSelected ? "2px solid #ffffff" : "none",
              transition: "background-color 0.15s ease",
            }}
            onClick={() => handleSquareClick(sq)}
          >
            {isLegal && !piece && (
              <div
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: isLight ? "rgba(0,0,0,0.32)" : "rgba(255,255,255,0.45)",
                  pointerEvents: "none",
                }}
              />
            )}
            {isLegal && piece && (
              <div
                style={{
                  position: "absolute",
                  inset: 3,
                  border: `2.5px solid ${isLight ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.65)"}`,
                  borderRadius: 4,
                  pointerEvents: "none",
                }}
              />
            )}
            {pieceKey && (
              <span
                style={{
                  fontSize: 27,
                  lineHeight: 1,
                  cursor: isClickable ? "pointer" : "default",
                  userSelect: "none",
                  filter: piece?.color === "w"
                    ? "drop-shadow(0 1px 2px rgba(0,0,0,0.85))"
                    : "drop-shadow(0 0 1.5px rgba(255,255,255,0.55))",
                  color: piece?.color === "w" ? "#ffffff" : "#0a0a0a",
                  transform: isSelected ? "scale(1.1)" : "scale(1)",
                }}
              >
                {PIECE_SYMBOLS[pieceKey]}
              </span>
            )}
            {ri === 7 && (
              <span
                style={{
                  position: "absolute",
                  bottom: 2,
                  right: 3,
                  fontSize: 9,
                  fontWeight: 700,
                  color: isLight ? "#525252" : "#b5b5b5",
                  lineHeight: 1,
                  pointerEvents: "none",
                }}
              >
                {file}
              </span>
            )}
            {fi === 0 && (
              <span
                style={{
                  position: "absolute",
                  top: 2,
                  left: 3,
                  fontSize: 9,
                  fontWeight: 700,
                  color: isLight ? "#525252" : "#b5b5b5",
                  lineHeight: 1,
                  pointerEvents: "none",
                }}
              >
                {rank}
              </span>
            )}
          </div>
        );
      }))}
    </div>
  );
};

export const ChessGame = ({ session, userDisplayName, otherDisplayName, onMove, onResign, onNewGame }: ChessGameProps) => {
  const state = session.state as unknown as ChessState;
  const fen = state.fen || INITIAL_FEN;
  const isFinished = session.status === "finished";
  const isPlayer1 = state.player1 === userDisplayName;
  const isPlayer2 = state.player2 === userDisplayName;
  const myColor: "white" | "black" = isPlayer1 ? "white" : "black";
  const [showMoveHistory, setShowMoveHistory] = useState(false);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);
  const game = useMemo(() => new Chess(fen), [fen]);
  const currentTurn = game.turn() === "w" ? "white" : "black";
  const isParticipant = isPlayer1 || isPlayer2;
  const isMyTurn = isParticipant && currentTurn === myColor && !!state.player2 && !isFinished;
  const isJoinPhase = !state.player2 && !isPlayer1;
  const isInCheck = game.isCheck();
  const isMyKingInCheck = isParticipant && isInCheck && currentTurn === myColor;
  const isOppKingInCheck = isInCheck && (!isParticipant || currentTurn !== myColor);

  const lastMoveInfo = useMemo(() => {
    const moves = state.moves || [];
    if (moves.length === 0) return { from: null, to: null };
    try {
      const tmpGame = new Chess();
      for (const san of moves) tmpGame.move(san);
      const history = tmpGame.history({ verbose: true });
      const last = history[history.length - 1];
      if (!last) return { from: null, to: null };
      return { from: last.from, to: last.to };
    } catch { return { from: null, to: null }; }
  }, [state.moves]);

  const checkSquare = useMemo(() => {
    if (!isInCheck || isFinished) return null;
    const turnColor = game.turn();
    const board = game.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (sq && sq.type === "k" && sq.color === turnColor) return `${FILES[c]}${8 - r}`;
      }
    }
    return null;
  }, [isInCheck, isFinished, game]);

  const handleBoardMove = useCallback((from: string, to: string) => {
    if (!isMyTurn || pendingPromotion) return;
    const sq = game.get(from as Square);
    if (!sq) return;
    const isPromotion = sq.type === "p" && ((sq.color === "w" && to[1] === "8") || (sq.color === "b" && to[1] === "1"));
    try {
      const testGame = new Chess(fen);
      const mv = testGame.move({ from, to, promotion: "q" });
      if (!mv) return;
    } catch { return; }
    if (isPromotion) { setPendingPromotion({ from, to }); return; }
    onMove(from, to, undefined);
  }, [isMyTurn, pendingPromotion, game, fen, onMove]);

  const handlePromotionSelect = useCallback((piece: string) => {
    if (!pendingPromotion) return;
    onMove(pendingPromotion.from, pendingPromotion.to, piece);
    setPendingPromotion(null);
  }, [pendingPromotion, onMove]);

  const opponentLabel = isPlayer1 ? (state.player2 || otherDisplayName) : state.player1;

  const getStatusText = () => {
    if (isFinished) {
      if (session.winner === "stalemate" || session.winner === "draw") return "Draw!";
      if (session.winner === userDisplayName) return "You win!";
      if (session.winner?.includes("resigned")) return session.winner;
      return `${session.winner} wins!`;
    }
    if (!state.player2) return isPlayer1 ? "Waiting for an opponent…" : "Join as Black to play";
    if (!isParticipant) return `${currentTurn === "white" ? state.player1 : state.player2}'s turn`;
    if (isMyKingInCheck) return "Check! Your king is in danger!";
    if (isOppKingInCheck) return `${opponentLabel} is in check!`;
    return isMyTurn ? `Your turn (${myColor === "white" ? "White ♔" : "Black ♚"})` : `${opponentLabel}'s turn…`;
  };

  const moves = state.moves || [];
  const movePairs: string[][] = [];
  for (let i = 0; i < moves.length; i += 2) movePairs.push(moves.slice(i, i + 2));

  const whiteName = state.player1;
  const blackName = state.player2 || (isJoinPhase ? "Open" : "Waiting…");
  const topLabel = isPlayer1 ? blackName : whiteName;
  const bottomLabel = isPlayer1 ? whiteName : (state.player2 || userDisplayName);
  const topSymbol = myColor === "white" ? "♚" : "♔";
  const bottomSymbol = myColor === "white" ? "♔" : "♚";

  return (
    <div className="game-box p-3 min-w-[280px] text-white">
      <div className="flex items-center gap-1.5 mb-2 justify-center">
        <Gamepad2 className="w-3.5 h-3.5 text-white/75" />
        <span className="text-xs font-semibold text-white">Chess</span>
      </div>
      {isJoinPhase && (
        <button
          onClick={(e) => { e.stopPropagation(); onMove("join", "join"); }}
          className="w-full mb-2 px-3 py-1.5 bg-white hover:bg-neutral-200 text-black rounded-lg text-xs font-semibold transition-all"
        >
          Join as Black &amp; Play
        </button>
      )}
      <div className="flex items-center justify-between mb-1 px-1">
        <span className="text-[10px] font-semibold text-white/70">{topLabel} {topSymbol}</span>
        {isOppKingInCheck && !isFinished && <span className="text-[10px] text-red-400 font-bold">CHECK!</span>}
      </div>
      <div className="relative" onClick={(e) => e.stopPropagation()}>
        <CustomChessBoard
          game={game}
          orientation={myColor}
          isMyTurn={isMyTurn && !pendingPromotion}
          lastFrom={lastMoveInfo.from}
          lastTo={lastMoveInfo.to}
          checkSquare={checkSquare}
          onMove={handleBoardMove}
        />
        {pendingPromotion && (
          <PromotionDialog
            color={myColor}
            onSelect={handlePromotionSelect}
            onCancel={() => setPendingPromotion(null)}
          />
        )}
      </div>
      <div className="flex items-center justify-between mt-1 px-1">
        <span className="text-[10px] font-semibold text-white">{bottomLabel} {bottomSymbol}</span>
        {isMyKingInCheck && !isFinished && <span className="text-[10px] text-red-400 font-bold">CHECK!</span>}
      </div>
      <p className={`text-[10px] text-center mt-1.5 font-medium ${isMyKingInCheck ? "text-red-400" : isFinished || isMyTurn ? "text-white" : "text-white/55"}`}>
        {getStatusText()}
      </p>
      <div className="flex items-center justify-center gap-2 mt-2">
        {!isFinished && state.player2 && isParticipant && (
          <button
            onClick={(e) => { e.stopPropagation(); onResign(); }}
            className="flex items-center gap-1 px-2.5 py-1 bg-red-600/80 hover:bg-red-500 text-white rounded-lg text-[10px] font-semibold transition-all"
          >
            <Flag className="w-3 h-3" /> Resign
          </button>
        )}
        {isFinished && (
          <button
            onClick={(e) => { e.stopPropagation(); onNewGame(); }}
            className="flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-neutral-200 text-black rounded-lg text-[10px] font-semibold transition-all"
          >
            <RotateCcw className="w-3 h-3" /> New Game
          </button>
        )}
        {moves.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowMoveHistory(!showMoveHistory); }}
            className="flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white border border-white/15 rounded-lg text-[10px] font-semibold transition-all"
          >
            <List className="w-3 h-3" /> Moves ({moves.length})
          </button>
        )}
      </div>
      {showMoveHistory && moves.length > 0 && (
        <div className="mt-2 max-h-32 overflow-y-auto bg-black/70 border border-white/10 rounded-lg p-2 text-[10px] font-mono text-white/80">
          {movePairs.map((pair, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-white/40 w-5">{i + 1}.</span>
              <span className="w-12">{pair[0]}</span>
              {pair[1] && <span className="w-12">{pair[1]}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
