import { Gamepad2, Trophy } from "lucide-react";
import { format } from "date-fns";
import type { GameSession, GameScore } from "./types";

// ─── Rock Paper Scissors ──────────────────────────────────────────────────────
export type RPSChoice = "rock" | "paper" | "scissors";
export const RPS_EMOJIS: Record<RPSChoice, string> = { rock: "🪨", paper: "📄", scissors: "✂️" };
const RPS_CHOICES: RPSChoice[] = ["rock", "paper", "scissors"];

export const getRPSWinner = (a: RPSChoice, b: RPSChoice): "a" | "b" | "draw" => {
  if (a === b) return "draw";
  if ((a === "rock" && b === "scissors") || (a === "paper" && b === "rock") || (a === "scissors" && b === "paper")) return "a";
  return "b";
};

export interface RPSState { player1: string; player2: string | null; choice1: RPSChoice | null; choice2: RPSChoice | null; result: string | null; }

export const RPSGame = ({ session, userDisplayName, otherDisplayName, onMove }: {
  session: GameSession; isMine: boolean; userDisplayName: string; otherDisplayName: string; onMove: (choice: RPSChoice) => void;
}) => {
  const state = session.state as unknown as RPSState;
  const isPlayer1 = state.player1 === userDisplayName;
  const isPlayer2 = state.player2 === userDisplayName;
  const myChoice = isPlayer1 ? state.choice1 : isPlayer2 ? state.choice2 : null;
  const theirChoice = isPlayer1 ? state.choice2 : state.choice1;
  const opponentLabel = isPlayer1 ? (state.player2 || otherDisplayName) : state.player1;
  const isFinished = session.status === "finished";
  const isSpectator = !isPlayer1 && !!state.player2 && !isPlayer2;

  const getResultText = () => {
    if (!state.result) return null;
    if (state.result === "draw") return "Draw!";
    const winnerName = state.result === "player1" ? state.player1 : (state.player2 || otherDisplayName);
    return winnerName === userDisplayName ? "You win!" : `${winnerName} wins!`;
  };

  return (
    <div className="game-box p-3 min-w-[220px] text-white">
      <div className="flex items-center gap-1.5 mb-2 justify-center">
        <Gamepad2 className="w-3.5 h-3.5 text-white/75" />
        <span className="text-xs font-semibold text-white">Rock Paper Scissors</span>
      </div>
      {isFinished ? (
        <div className="text-center space-y-1.5">
          <div className="flex justify-center items-center gap-3 text-2xl">
            <div className="text-center">
              <div>{state.choice1 ? RPS_EMOJIS[state.choice1] : "❓"}</div>
              <div className="text-[10px] text-white/60 mt-0.5 truncate max-w-[80px]">{state.player1}</div>
            </div>
            <span className="text-[10px] uppercase tracking-wider text-white/40">vs</span>
            <div className="text-center">
              <div>{state.choice2 ? RPS_EMOJIS[state.choice2] : "❓"}</div>
              <div className="text-[10px] text-white/60 mt-0.5 truncate max-w-[80px]">{state.player2 || otherDisplayName}</div>
            </div>
          </div>
          <p className="text-xs font-semibold text-white">{getResultText()}</p>
        </div>
      ) : isSpectator ? (
        <div className="text-center py-1">
          <p className="text-[11px] text-white/60">{state.player1} vs {state.player2}</p>
          <p className="text-[10px] text-white/40 mt-0.5">Match in progress…</p>
        </div>
      ) : myChoice ? (
        <div className="text-center">
          <p className="text-2xl">{RPS_EMOJIS[myChoice]}</p>
          <p className="text-[11px] text-white/60 mt-1">Waiting for {opponentLabel}…</p>
        </div>
      ) : (
        <div>
          <p className="text-[10px] text-center text-white/60 mb-2">
            {isPlayer1 ? "Pick your move:" : `Join ${state.player1} — pick your move:`}
          </p>
          <div className="flex gap-2 justify-center">
            {RPS_CHOICES.map((c) => (
              <button
                key={c}
                onClick={(e) => { e.stopPropagation(); onMove(c); }}
                className="text-2xl hover:scale-125 transition-transform p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10"
                title={c}
              >
                {RPS_EMOJIS[c]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Tic-Tac-Toe ──────────────────────────────────────────────────────────────
type TTTBoard = (string | null)[];

export const checkTTTWinner = (board: TTTBoard): string | null => {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
};

export interface TTTState {
  board: TTTBoard;
  player1: string;
  player2: string | null;
  currentTurn: string;
  startingPlayer: string;
  startMessage: string;
}

export const TTTGame = ({ session, userDisplayName, otherDisplayName, onMove }: {
  session: GameSession; isMine: boolean; userDisplayName: string; otherDisplayName: string; onMove: (index: number) => void;
}) => {
  const state = session.state as unknown as TTTState;
  const board = state.board || Array(9).fill(null);
  const isPlayer1 = state.player1 === userDisplayName;
  const isPlayer2 = state.player2 === userDisplayName;
  const mySymbol = isPlayer1 ? "X" : "O";
  const isMyTurn = state.currentTurn === userDisplayName && (isPlayer1 || isPlayer2);
  const isFinished = session.status === "finished";
  const winner = checkTTTWinner(board);
  const isDraw = !winner && board.every(Boolean);

  const isP2NotJoined = !state.player2 && !isPlayer1;
  const canClick = (cell: string | null) => !cell && !isFinished && (isMyTurn || isP2NotJoined);

  const getStatusText = () => {
    if (isFinished) {
      if (isDraw || session.winner === "draw") return "Draw!";
      return session.winner === userDisplayName ? "You win!" : `${session.winner} wins!`;
    }
    if (isP2NotJoined) return "Tap any square to join as O";
    if (!isPlayer1 && !isPlayer2) return `${state.currentTurn}'s turn…`;
    return isMyTurn
      ? `Your turn (${mySymbol})`
      : `${state.currentTurn === state.player1 ? state.player1 : (state.player2 || otherDisplayName)}'s turn…`;
  };

  return (
    <div className="game-box p-3 text-white">
      <div className="flex items-center gap-1.5 mb-2 justify-center">
        <Gamepad2 className="w-3.5 h-3.5 text-white/75" />
        <span className="text-xs font-semibold text-white">Tic-Tac-Toe</span>
      </div>
      {state.startMessage && (
        <div className="text-center mb-2 text-[10px] text-white/80 font-medium bg-white/5 border border-white/10 rounded-lg px-2 py-1">
          {state.startMessage}
        </div>
      )}
      <div className="flex justify-center gap-3 mb-2 text-[10px] text-white/55">
        <span className={state.currentTurn === state.player1 && !isFinished ? "text-white font-bold underline underline-offset-2" : ""}>
          {state.player1}: X
        </span>
        <span className={state.currentTurn === (state.player2 || otherDisplayName) && !isFinished ? "text-white font-bold underline underline-offset-2" : ""}>
          {state.player2 || "Open"}: O
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 w-fit mx-auto">
        {board.map((cell, i) => (
          <button
            key={i}
            onClick={(e) => { e.stopPropagation(); if (canClick(cell)) onMove(i); }}
            disabled={!canClick(cell)}
            className={`w-12 h-12 flex items-center justify-center text-lg font-bold rounded-lg border transition-all
              ${cell === "X" ? "text-black bg-white border-white" :
                cell === "O" ? "text-white bg-white/10 border-white/50" :
                canClick(cell) ? "border-white/25 bg-white/5 hover:bg-white/15 cursor-pointer" :
                "border-white/10 bg-black/50 cursor-not-allowed opacity-50"}`}
          >
            {cell}
          </button>
        ))}
      </div>
      <p className={`text-[10px] text-center mt-2 font-medium ${isFinished ? "text-white" : isMyTurn || isP2NotJoined ? "text-white" : "text-white/55"}`}>
        {getStatusText()}
      </p>
    </div>
  );
};

// ─── Multi-User Leaderboard Message ──────────────────────────────────────────
export const LeaderboardMessage = ({ scores }: { scores: GameScore[] }) => {
  const gameTypes = ["rps", "ttt", "chess"] as const;
  const gameLabels: Record<(typeof gameTypes)[number], string> = {
    rps: "Rock Paper Scissors",
    ttt: "Tic-Tac-Toe",
    chess: "Chess",
  };

  const hasAnyScores = scores.length > 0;

  return (
    <div className="game-box p-3.5 min-w-[260px] max-w-[300px] text-white">
      <div className="flex items-center gap-1.5 mb-3 justify-center">
        <Trophy className="w-4 h-4 text-white" />
        <span className="text-sm font-bold text-white">Game Leaderboard</span>
      </div>

      {!hasAnyScores ? (
        <p className="text-xs text-white/50 text-center py-3">
          No games played yet. Start a match with /rps, /ttt, or /chess.
        </p>
      ) : (
        <div className="space-y-3">
          {gameTypes.map((game) => {
            const gameScores = scores
              .filter((s) => s.game_type === game)
              .sort((a, b) => (b.wins - a.wins) || (b.draws - a.draws) || (a.losses - b.losses))
              .slice(0, 5);

            if (gameScores.length === 0) return null;

            return (
              <div key={game} className="text-xs">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/50 mb-1.5">
                  {gameLabels[game]}
                </div>
                <div className="space-y-1">
                  {gameScores.map((s, idx) => (
                    <div
                      key={`${game}-${s.player_name}`}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                        idx === 0 && s.wins > 0
                          ? "bg-white text-black border-white font-semibold"
                          : "bg-white/5 text-white border-white/10"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`text-[10px] font-mono w-4 shrink-0 ${idx === 0 && s.wins > 0 ? "text-black/60" : "text-white/40"}`}>
                          #{idx + 1}
                        </span>
                        <span className="truncate">{s.player_name}</span>
                      </div>
                      <span className={`text-[10px] font-mono shrink-0 ${idx === 0 && s.wins > 0 ? "text-black/75" : "text-white/60"}`}>
                        {s.wins}W {s.losses}L {s.draws}D
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ─── Call Message Bubble ──────────────────────────────────────────────────────
interface CallMessageBubbleProps {
  content: string;
  isMine: boolean;
  senderName: string;
  createdAt: string;
  otherDisplayName: string;
}

export const CallMessageBubble = ({ content, isMine, createdAt }: CallMessageBubbleProps) => {
  const isStarted = content.startsWith("__CALL_STARTED__:");
  const label = isStarted ? "Started a video call" : "Joined the video call";

  return (
    <div
      className={`rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 min-w-[180px] ${
        isMine
          ? "rounded-br-md bg-white text-black border border-white/20"
          : "rounded-bl-md bg-[#111111] text-white border border-white/15"
      }`}
    >
      <div
        className={`shrink-0 flex items-center justify-center w-8 h-8 rounded-full ${
          isMine ? "bg-black/10 text-black" : "bg-white/10 text-white"
        }`}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.26a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
        </svg>
      </div>
      <div className="flex flex-col min-w-0">
        <span className="text-xs font-semibold leading-tight">{label}</span>
        <span className={`text-[10px] mt-0.5 ${isMine ? "text-black/60" : "text-white/50"}`}>
          {format(new Date(createdAt), "h:mm a")}
        </span>
      </div>
    </div>
  );
};
