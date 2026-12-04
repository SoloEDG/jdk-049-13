import type { MechState, Point, Room } from "@/shared/types";
import { requiredPlatePosition } from "../model/detents";

/** 机械刻度尺单位 → 观察台世界像素 */
export const MECH_TO_WORLD = 0.27;

/**
 * 条纹中心只由底板实物位置决定，不由把手刻度决定。
 * 同刻度、不同趋近方向造成的半条纹差会在这里显形。
 */
export function patternCenter(room: Room, mech: MechState): Point {
  const reference = requiredPlatePosition(room.requiredRail);
  const delta = (mech.plate - reference) * MECH_TO_WORLD;
  return {
    x: room.target.x + delta,
    y: room.target.y,
  };
}

/** 相位偏差：底板离开规定相位时，条纹按莫尔周期比例漂移 */
export function phaseBias(room: Room, mech: MechState) {
  const reference = requiredPlatePosition(room.requiredRail);
  const error = mech.plate - reference;
  if (Math.abs(error) <= 0.001) return 0;
  // 一个齿隙量级的机械位移对应约 0.3 个条纹周期
  return (
    room.period *
    0.3 *
    Math.sign(error) *
    Math.min(1.5, Math.abs(error) / 10)
  );
}
