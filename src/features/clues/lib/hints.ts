import type { Room } from "@/shared/types";
export function hintFor(room: Room, count: number) {
  const detent = ["左挡", "中挡", "右挡"][room.requiredRail];
  if (count < 1) return null;
  if (count === 1)
    return "切到叠合视图，用短操作搜索把底板送进规定相位，观察条纹在哪段吃齿后汇合。";
  if (count === 2)
    return `两把手同到${detent}刻度，注意换向要先吃光程；滤片转角约为 ${room.angle}°，最后必须通过锁挡验证。`;
  return `${detent} · 横向 ${room.target.x} · 纵向 ${room.target.y} · 转角 ${room.angle}° · 锁挡需实物位置与受力同时稳定`;
}
