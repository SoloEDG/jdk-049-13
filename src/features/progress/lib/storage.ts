import type { GameSave, MechState } from "@/shared/types";
import { freshGame, isOpen } from "../model/game";
import { getRoom, rooms } from "../model/rooms";
import { initialMech } from "@/features/mechanism";
import { defaultSegments } from "@/features/mechanism";

const key = "jdk-049-fringe-archive-v2";
const legacyKey = "jdk-049-fringe-archive-v1";

function validMech(mech: unknown): mech is MechState {
  if (!mech || typeof mech !== "object") return false;
  const m = mech as Record<string, unknown>;
  return (
    Array.isArray(m.handles) &&
    m.handles.length === 2 &&
    typeof m.plate === "number" &&
    Number.isFinite(m.plate) &&
    Array.isArray(m.segments) &&
    m.segments.length === 2 &&
    Array.isArray(m.contacts) &&
    m.contacts.length === 2
  );
}

export function loadGame(): GameSave {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return migrateLegacy() ?? freshGame();
    const data = JSON.parse(raw) as GameSave;
    if (
      !data.rooms ||
      !Array.isArray(data.findings) ||
      !rooms.some((r) => r.id === data.active)
    )
      return freshGame();
    if (
      !data.findings.every(
        (f) =>
          typeof f.roomId === "string" &&
          f.token === getRoom(f.roomId).token &&
          f.pose &&
          Number.isFinite(f.pose.angle),
      )
    )
      return freshGame();
    for (const run of Object.values(data.rooms)) {
      if (
        !run.pose ||
        ![run.pose.x, run.pose.y, run.pose.angle, run.rail, run.hints].every(
          Number.isFinite,
        )
      )
        return freshGame();
      if (![0, 1, 2].includes(run.rail)) return freshGame();
      if (!validMech(run.mech)) return freshGame();
      if (!Array.isArray(run.trail)) return freshGame();
    }
    return isOpen(data, data.active) ? data : { ...data, active: rooms[0].id };
  } catch {
    return freshGame();
  }
}

/** v1 老存档：保留已采证印记与房间进度，机械状态按老挡位重建 */
function migrateLegacy(): GameSave | null {
  try {
    const raw = localStorage.getItem(legacyKey);
    if (!raw) return null;
    const old = JSON.parse(raw) as {
      active: string;
      rooms: Record<string, { rail: number; hints: number; pose: GameSave["rooms"][string]["pose"] }>;
      findings: GameSave["findings"];
    };
    const game = freshGame();
    game.active = old.active;
    game.findings = Array.isArray(old.findings) ? old.findings : [];
    for (const [id, run] of Object.entries(old.rooms ?? {})) {
      const mech = initialMech(defaultSegments());
      game.rooms[id] = {
        pose: run.pose,
        rail: run.rail,
        hints: run.hints,
        mech,
        lock: null,
        trail: [],
      };
    }
    return game;
  } catch {
    return null;
  }
}

export function saveGame(game: GameSave) {
  try {
    localStorage.setItem(key, JSON.stringify(game));
    return true;
  } catch {
    return false;
  }
}
