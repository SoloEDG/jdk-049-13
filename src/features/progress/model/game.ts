import type { Finding, GameSave, RoomRun } from "@/shared/types";
import { getRoom, rooms } from "./rooms";
import { defaultSegments, initialMech } from "@/features/mechanism";

export function freshRun(id: string): RoomRun {
  const mech = initialMech(defaultSegments());
  return {
    pose: { ...getRoom(id).initial },
    rail: 0,
    hints: 0,
    mech,
    lock: null,
    trail: [],
  };
}
export function freshGame(): GameSave {
  return { version: 2, active: rooms[0].id, rooms: {}, findings: [] };
}
export function hasFinding(game: GameSave, id: string) {
  return game.findings.some((f) => f.roomId === id);
}
export function isOpen(game: GameSave, id: string) {
  const index = rooms.findIndex((room) => room.id === id);
  return index === 0 || (index > 0 && hasFinding(game, rooms[index - 1].id));
}
export function currentRun(game: GameSave): RoomRun {
  const run = game.rooms[game.active];
  if (!run) return freshRun(game.active);
  return migrateRun(run, game.active);
}
/** 老存档（v1，没有 mech 字段）迁移：按当时挡位重建机械状态 */
function migrateRun(run: RoomRun, id: string): RoomRun {
  if (run.mech) return run;
  const fallback = freshRun(id);
  return { ...fallback, pose: run.pose, rail: run.rail, hints: run.hints };
}
export function updateRun(game: GameSave, patch: Partial<RoomRun>): GameSave {
  return {
    ...game,
    rooms: {
      ...game.rooms,
      [game.active]: { ...currentRun(game), ...patch },
    },
  };
}
export function collect(game: GameSave, finding: Finding): GameSave {
  if (finding.roomId !== game.active || hasFinding(game, finding.roomId))
    return game;
  return { ...game, findings: [...game.findings, finding] };
}
