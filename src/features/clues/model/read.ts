import type {
  Finding,
  LayerMode,
  MechEvent,
  MechState,
  Point,
  Room,
  RoomRun,
} from "@/shared/types";
import { alignment } from "@/features/patterns";
import { hitFilter } from "@/features/filter";
import { requiredPlatePosition } from "@/features/mechanism";

export function inspect(room: Room, run: RoomRun, mode: LayerMode) {
  const mech = run.mech;
  const { center, distance, angle, contrast } = alignment(
    room,
    mech,
    run.pose,
  );
  const lock = run.lock;
  const seated = lock?.pass === true;
  const ready =
    mode === "combined" &&
    seated &&
    distance <= 28 &&
    angle <= 0.85 &&
    contrast >= 0.8 &&
    hitFilter(center, run.pose);
  const quality = Math.round(
    Math.min(
      1,
      Math.exp(-distance / 132 - angle / 19) *
        (seated ? 1 : 0.62) *
        (0.5 + 0.5 * contrast),
    ) * 100,
  );
  return { center, ready, quality };
}

/** 采证：以按下瞬间的实际读数为准，之后张力松开也不改变已采证据 */
export function scan(
  room: Room,
  run: RoomRun,
  mode: LayerMode,
  point?: Point,
): Finding | null {
  const reading = inspect(room, run, mode);
  if (!reading.ready || !run.lock?.pass) return null;
  if (
    point &&
    Math.hypot(point.x - reading.center.x, point.y - reading.center.y) > 87
  )
    return null;
  const mech = run.mech;
  return {
    roomId: room.id,
    token: room.token,
    pose: { ...run.pose },
    rail: nearestDetentOf(mech),
    reading: {
      plate: mech.plate,
      handles: [...mech.handles] as [number, number],
      contacts: [
        ...mech.contacts,
      ] as [typeof mech.contacts[0], typeof mech.contacts[1]],
      forces: run.lock.forces,
      quality: reading.quality,
    },
    // 档案保留当时完成的实际背隙轨迹
    trail:
      run.trail.length > 0 ? run.trail : lastEngagementTrail(mech.log),
  };
}

function nearestDetentOf(mech: MechState) {
  const average = (mech.handles[0] + mech.handles[1]) / 2;
  return [0, 1, 2].reduce((best, id) =>
    Math.abs(average - requiredPlatePosition(id)) <
    Math.abs(average - requiredPlatePosition(best))
      ? id
      : best,
  );
}

/** 没留下完整轨迹时，至少从机械日志里截取最近一段吃齿记录 */
function lastEngagementTrail(log: MechEvent[]): MechEvent[] {
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].type === "engage" || log[i].type === "lock") {
      return log.slice(Math.max(0, i - 6));
    }
  }
  return log.slice(-8);
}
