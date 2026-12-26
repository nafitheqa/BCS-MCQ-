export type LudoColor = 'green' | 'gold' | 'blue' | 'red';

export interface GridCoord {
  r: number;
  c: number;
}

export interface LudoPlayer {
  id: LudoColor;
  name: string;
  isBot: boolean;
  tokens: number[]; // -1 = base, 0..50 = outer track rel offset, 51..55 = home stretch, 56 = home goal
  shields: number;
  fiftyFifties: number;
  streak: number;
  correctCount: number;
  askedCount: number;
  captures: number;
  finishedOrder: number | null; // 1, 2, 3, 4
}

export interface LudoColorTheme {
  labelBn: string;
  solid: string;
  tint: string;
  tokenBg: string;
  ring: string;
  startTrackIdx: number;
  homeStretch: GridCoord[];
  homeGoal: GridCoord;
  baseSlots: GridCoord[];
}

// Clockwise 52-cell outer loop on a 15x15 Ludo board
export const OUTER_TRACK: GridCoord[] = [
  // Green arm top row moving right (0..4)
  { r: 6, c: 1 }, { r: 6, c: 2 }, { r: 6, c: 3 }, { r: 6, c: 4 }, { r: 6, c: 5 },
  // Top arm left column moving up (5..10)
  { r: 5, c: 6 }, { r: 4, c: 6 }, { r: 3, c: 6 }, { r: 2, c: 6 }, { r: 1, c: 6 }, { r: 0, c: 6 },
  // Top turn (11..12)
  { r: 0, c: 7 }, { r: 0, c: 8 },
  // Top arm right column moving down (13..17) -> 13 is Gold start
  { r: 1, c: 8 }, { r: 2, c: 8 }, { r: 3, c: 8 }, { r: 4, c: 8 }, { r: 5, c: 8 },
  // Right arm top row moving right (18..23)
  { r: 6, c: 9 }, { r: 6, c: 10 }, { r: 6, c: 11 }, { r: 6, c: 12 }, { r: 6, c: 13 }, { r: 6, c: 14 },
  // Right turn (24..25)
  { r: 7, c: 14 }, { r: 8, c: 14 },
  // Right arm bottom row moving left (26..30) -> 26 is Blue start
  { r: 8, c: 13 }, { r: 8, c: 12 }, { r: 8, c: 11 }, { r: 8, c: 10 }, { r: 8, c: 9 },
  // Bottom arm right column moving down (31..36)
  { r: 9, c: 8 }, { r: 10, c: 8 }, { r: 11, c: 8 }, { r: 12, c: 8 }, { r: 13, c: 8 }, { r: 14, c: 8 },
  // Bottom turn (37..38)
  { r: 14, c: 7 }, { r: 14, c: 6 },
  // Bottom arm left column moving up (39..43) -> 39 is Red start
  { r: 13, c: 6 }, { r: 12, c: 6 }, { r: 11, c: 6 }, { r: 10, c: 6 }, { r: 9, c: 6 },
  // Left arm bottom row moving left (44..49)
  { r: 8, c: 5 }, { r: 8, c: 4 }, { r: 8, c: 3 }, { r: 8, c: 2 }, { r: 8, c: 1 }, { r: 8, c: 0 },
  // Left turn (50..51)
  { r: 7, c: 0 }, { r: 6, c: 0 },
];

export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);
export const BOOSTER_TRACK_INDICES = new Set<number>([4, 17, 30, 43]);

export const COLOR_THEMES: Record<LudoColor, LudoColorTheme> = {
  green: {
    labelBn: 'সবুজ',
    solid: '#0b4634',
    tint: '#d9efe6',
    tokenBg: '#107855',
    ring: '#0b4634',
    startTrackIdx: 0,
    homeStretch: [
      { r: 7, c: 1 }, { r: 7, c: 2 }, { r: 7, c: 3 }, { r: 7, c: 4 }, { r: 7, c: 5 },
    ],
    homeGoal: { r: 7, c: 6 },
    baseSlots: [
      { r: 1.6, c: 1.6 }, { r: 1.6, c: 3.4 }, { r: 3.4, c: 1.6 }, { r: 3.4, c: 3.4 },
    ],
  },
  gold: {
    labelBn: 'সোনালি',
    solid: '#b98218',
    tint: '#fbf0d4',
    tokenBg: '#d99b1e',
    ring: '#9e6d0d',
    startTrackIdx: 13,
    homeStretch: [
      { r: 1, c: 7 }, { r: 2, c: 7 }, { r: 3, c: 7 }, { r: 4, c: 7 }, { r: 5, c: 7 },
    ],
    homeGoal: { r: 6, c: 7 },
    baseSlots: [
      { r: 1.6, c: 10.6 }, { r: 1.6, c: 12.4 }, { r: 3.4, c: 10.6 }, { r: 3.4, c: 12.4 },
    ],
  },
  blue: {
    labelBn: 'নীল',
    solid: '#1f5f8b',
    tint: '#dceefa',
    tokenBg: '#2776ab',
    ring: '#1a5278',
    startTrackIdx: 26,
    homeStretch: [
      { r: 7, c: 13 }, { r: 7, c: 12 }, { r: 7, c: 11 }, { r: 7, c: 10 }, { r: 7, c: 9 },
    ],
    homeGoal: { r: 7, c: 8 },
    baseSlots: [
      { r: 10.6, c: 10.6 }, { r: 10.6, c: 12.4 }, { r: 12.4, c: 10.6 }, { r: 12.4, c: 12.4 },
    ],
  },
  red: {
    labelBn: 'লাল',
    solid: '#b43427',
    tint: '#fbe2df',
    tokenBg: '#cf3e2f',
    ring: '#992a1e',
    startTrackIdx: 39,
    homeStretch: [
      { r: 13, c: 7 }, { r: 12, c: 7 }, { r: 11, c: 7 }, { r: 10, c: 7 }, { r: 9, c: 7 },
    ],
    homeGoal: { r: 8, c: 7 },
    baseSlots: [
      { r: 10.6, c: 1.6 }, { r: 10.6, c: 3.4 }, { r: 12.4, c: 1.6 }, { r: 12.4, c: 3.4 },
    ],
  },
};

export function getGlobalTrackIndex(color: LudoColor, relPos: number): number | null {
  if (relPos < 0 || relPos > 50) return null;
  return (COLOR_THEMES[color].startTrackIdx + relPos) % 52;
}

export function getTokenBoardCoord(
  color: LudoColor,
  relPos: number,
  tokenIndex: number,
): GridCoord {
  const theme = COLOR_THEMES[color];
  if (relPos < 0) {
    return theme.baseSlots[tokenIndex % 4]!;
  }
  if (relPos <= 50) {
    const idx = (theme.startTrackIdx + relPos) % 52;
    return OUTER_TRACK[idx]!;
  }
  if (relPos <= 55) {
    return theme.homeStretch[relPos - 51]!;
  }
  return theme.homeGoal;
}

export function canTokenMove(relPos: number, dice: number): boolean {
  if (relPos === 56) return false;
  if (relPos === -1) return dice === 6;
  return relPos + dice <= 56;
}

export function getValidTokenIndices(tokens: number[], dice: number): number[] {
  const valid: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (canTokenMove(tokens[i]!, dice)) {
      valid.push(i);
    }
  }
  return valid;
}

export function getNextPosition(relPos: number, dice: number): number {
  if (relPos === -1 && dice === 6) return 0;
  return Math.min(56, relPos + dice);
}

export function willMoveHitEnemy(
  moverColor: LudoColor,
  nextRelPos: number,
  allPlayers: LudoPlayer[],
): boolean {
  if (nextRelPos < 0 || nextRelPos > 50) return false;
  const globalIdx = getGlobalTrackIndex(moverColor, nextRelPos);
  if (globalIdx === null || SAFE_TRACK_INDICES.has(globalIdx)) return false;
  return allPlayers.some(
    (p) =>
      p.id !== moverColor &&
      p.tokens.some((t) => getGlobalTrackIndex(p.id, t) === globalIdx),
  );
}

export function chooseBestBotToken(
  bot: LudoPlayer,
  dice: number,
  allPlayers: LudoPlayer[],
): number | null {
  const valid = getValidTokenIndices(bot.tokens, dice);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0]!;

  let bestIdx = valid[0]!;
  let bestScore = -999;

  for (const idx of valid) {
    const cur = bot.tokens[idx]!;
    const next = getNextPosition(cur, dice);
    let score = next;

    // Prioritize reaching home goal
    if (next === 56) score += 200;
    // Prioritize capturing an opponent
    if (willMoveHitEnemy(bot.id, next, allPlayers)) score += 150;
    // Prioritize deploying from base on 6
    if (cur === -1 && next === 0) score += 90;
    // Prioritize safe star or lightning booster
    const gIdx = getGlobalTrackIndex(bot.id, next);
    if (gIdx !== null) {
      if (SAFE_TRACK_INDICES.has(gIdx)) score += 45;
      if (BOOSTER_TRACK_INDICES.has(gIdx)) score += 55;
    }
    // Slight caution if leaving a safe square
    const curGIdx = getGlobalTrackIndex(bot.id, cur);
    if (curGIdx !== null && SAFE_TRACK_INDICES.has(curGIdx)) score -= 12;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

export interface LudoLocalStats {
  gamesPlayed: number;
  wins: number;
  totalCorrect: number;
  totalAsked: number;
  bestStreak: number;
}

const STATS_KEY = 'pragga_ludo_stats_v1';

export function loadLudoStats(): LudoLocalStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) {
      return { gamesPlayed: 0, wins: 0, totalCorrect: 0, totalAsked: 0, bestStreak: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<LudoLocalStats>;
    return {
      gamesPlayed: Number(parsed.gamesPlayed) || 0,
      wins: Number(parsed.wins) || 0,
      totalCorrect: Number(parsed.totalCorrect) || 0,
      totalAsked: Number(parsed.totalAsked) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
    };
  } catch {
    return { gamesPlayed: 0, wins: 0, totalCorrect: 0, totalAsked: 0, bestStreak: 0 };
  }
}

export function saveLudoStats(next: LudoLocalStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
}

// Clear, crisp Web Audio API sound effects (zero external audio files)
let audioCtx: AudioContext | null = null;

function getOrCreateAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function unlockLudoAudio(): void {
  try {
    const ctx = getOrCreateAudioCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore audio context restriction errors
  }
}

export type LudoSfxKind =
  | 'roll'
  | 'step'
  | 'correct'
  | 'wrong'
  | 'capture'
  | 'win'
  | 'boost'
  | 'toggle';

export function playLudoSfx(kind: LudoSfxKind, muted: boolean): void {
  if (muted || typeof window === 'undefined') return;

  const run = async () => {
    try {
      const ctx = getOrCreateAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') return;

      const now = ctx.currentTime + 0.01;

      const tone = (
        freq: number,
        start: number,
        dur: number,
        type: OscillatorType = 'sine',
        gainVal = 0.24,
        endFreq?: number,
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        if (endFreq !== undefined) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + start + dur);
        }
        gain.gain.setValueAtTime(0.001, now + start);
        gain.gain.linearRampToValueAtTime(gainVal, now + start + Math.min(0.012, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };

      if (kind === 'roll') {
        // Multi-tap dice rattle matching the tumble animation
        [0, 0.065, 0.13, 0.2, 0.28].forEach((offset, idx) => {
          const baseFreq = 260 + (idx % 3) * 75;
          tone(baseFreq, offset, 0.048, 'triangle', 0.22, baseFreq * 0.72);
        });
      } else if (kind === 'step') {
        tone(420, 0, 0.065, 'triangle', 0.24, 680);
      } else if (kind === 'toggle') {
        tone(620, 0, 0.06, 'sine', 0.18, 780);
      } else if (kind === 'correct') {
        tone(523.25, 0, 0.09, 'triangle', 0.24);
        tone(659.25, 0.08, 0.1, 'triangle', 0.24);
        tone(783.99, 0.17, 0.16, 'triangle', 0.26);
      } else if (kind === 'wrong') {
        tone(250, 0, 0.12, 'sawtooth', 0.14, 200);
        tone(190, 0.12, 0.18, 'sawtooth', 0.13, 145);
      } else if (kind === 'capture') {
        tone(587.33, 0, 0.075, 'triangle', 0.26);
        tone(783.99, 0.075, 0.09, 'triangle', 0.27);
        tone(1046.5, 0.16, 0.18, 'triangle', 0.28);
      } else if (kind === 'boost') {
        tone(659.25, 0, 0.08, 'sine', 0.24);
        tone(880, 0.075, 0.09, 'sine', 0.25);
        tone(1174.66, 0.15, 0.16, 'sine', 0.25);
      } else if (kind === 'win') {
        tone(523.25, 0, 0.11, 'triangle', 0.26);
        tone(659.25, 0.11, 0.11, 'triangle', 0.26);
        tone(783.99, 0.22, 0.13, 'triangle', 0.27);
        tone(1046.5, 0.35, 0.32, 'triangle', 0.3);
      }
    } catch {
      // Ignore audio context restriction errors
    }
  };

  void run();
}

