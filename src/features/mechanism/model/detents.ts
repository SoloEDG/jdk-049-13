export const detents = [
  { id: 0, label: "左挡" },
  { id: 1, label: "中挡" },
  { id: 2, label: "右挡" },
];
/** 三挡在刻度尺上的位置（世界单位，与底板条纹位移同尺度） */
export const DETENT_POSITIONS = [0, 120, 240] as const;
/** 条纹对齐所需的目标底板位置，由房间 requiredRail 映射 */
export function requiredPlatePosition(requiredRail: number) {
  return DETENT_POSITIONS[requiredRail] ?? 0;
}
/** 最近挡 id（把手刻度读数） */
export function nearestDetent(value: number) {
  let best = 0;
  let bestDistance = Infinity;
  DETENT_POSITIONS.forEach((position, id) => {
    const distance = Math.abs(position - value);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  });
  return best;
}
