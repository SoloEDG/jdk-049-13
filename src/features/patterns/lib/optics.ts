import type { MechState, Point, Pose, Room } from "@/shared/types";
import { localPoint } from "@/features/filter";
import { glyphInk } from "./glyph";
import { patternCenter, phaseBias } from "@/features/mechanism";

export function platePhase(
  room: Room,
  mech: MechState,
  point: Point,
) {
  const center = patternCenter(room, mech);
  const radians = (room.angle * Math.PI) / 180;
  const x = point.x - center.x;
  const y = point.y - center.y;
  const offset = glyphInk(room.glyph, { x, y }) ? room.period / 2 : 0;
  return (
    ((x * Math.cos(radians) +
      y * Math.sin(radians) +
      phaseBias(room, mech) +
      offset) *
      2 *
      Math.PI) /
    room.period
  );
}
export function filterPhase(room: Room, pose: Pose, point: Point) {
  return (localPoint(point, pose).x * 2 * Math.PI) / room.period;
}
export function alignment(room: Room, mech: MechState, pose: Pose) {
  const center = patternCenter(room, mech);
  const distance = Math.hypot(center.x - pose.x, center.y - pose.y);
  const angle = Math.abs(room.angle - pose.angle);
  const filter = filterPhase(room, pose, center);
  const plate = (phaseBias(room, mech) * 2 * Math.PI) / room.period;
  const contrast = Math.abs(Math.cos(plate - filter));
  return { center, distance, angle, contrast };
}
