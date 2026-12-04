import type { MechState } from "@/shared/types";
import { nearestDetent, requiredPlatePosition } from "../model/detents";
import { LOCK_CAPTURE, planHandles, stepMech } from "./physics";

export interface PlannedMove {
  handle: 0 | 1 | 2; // 2 = 两个把手一起
  toDetent: number;
  label: string;
}

export interface Plan {
  moves: PlannedMove[];
  finalPlate: number;
  /** 每一步结束后底板相对目标的偏差，用来解释齿隙吃合 */
  residuals: number[];
  reason: string;
}

interface QueueNode {
  state: MechState;
  depth: number;
  path: PlannedMove[];
}

const MAX_DEPTH = 6;
const SETTLE_STEPS = 1200;

function quantize(value: number) {
  return Math.round(value);
}

function stateKey(state: MechState) {
  return `${quantize(state.plate)}|${nearestDetent(state.handles[0])}|${nearestDetent(
    state.handles[1],
  )}`;
}

/** 从给定把手位置直接仿真到稳定（规划器内部使用，绕过把手巡航） */
function settleFrom(state: MechState, handles: [number, number]) {
  let current = {
    ...state,
    handles: [...handles] as [number, number],
    targets: [...handles] as [number, number],
  };
  for (let i = 0; i < SETTLE_STEPS; i++) {
    const result = stepMech(current, handles);
    current = result.state;
  }
  return current;
}

const HANDLE_NAMES = ["甲把手", "乙把手"];

/**
 * BFS 寻找从当前状态进入规定相位（底板落在 requiredRail 对应位置容差内）
 * 的最短操作序列。动作只允许把某个/两个把手切到某个挡。
 */
export function planMoves(
  start: MechState,
  requiredRail: number,
): Plan | null {
  const target = requiredPlatePosition(requiredRail);
  /** 目标：底板落在定位销捕获半径内、低速，且至少一段吃齿（能通过锁挡） */
  const goal = (state: MechState) =>
    Math.abs(state.plate - target) <= LOCK_CAPTURE &&
    Math.abs(state.plateV) <= 1 &&
    state.contacts.some((kind) => kind !== "free");

  if (goal(start)) {
    return {
      moves: [],
      finalPlate: start.plate,
      residuals: [start.plate - target],
      reason: "当前底板已在规定相位容差内，无需额外操作；直接做锁挡验证即可。",
    };
  }

  const actions: PlannedMove[] = [];
  for (const toDetent of [0, 1, 2]) {
    actions.push({ handle: 0, toDetent, label: `${HANDLE_NAMES[0]}切到${detentLabel(toDetent)}` });
    actions.push({ handle: 1, toDetent, label: `${HANDLE_NAMES[1]}切到${detentLabel(toDetent)}` });
    actions.push({ handle: 2, toDetent, label: `两把手一同切到${detentLabel(toDetent)}` });
  }

  const seen = new Set<string>([stateKey(start)]);
  const queue: QueueNode[] = [{ state: start, depth: 0, path: [] }];

  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node.depth >= MAX_DEPTH) continue;
    for (const action of actions) {
      const handles = planHandles(
        node.state.handles,
        action.handle,
        action.toDetent,
      );
      // 目标与现状完全相同的动作没有意义
      if (
        handles[0] === node.state.handles[0] &&
        handles[1] === node.state.handles[1]
      )
        continue;
      const next = settleFrom(node.state, handles);
      const key = stateKey(next);
      if (seen.has(key)) continue;
      seen.add(key);
      const path = [...node.path, action];
      if (goal(next)) {
        return {
          moves: path,
          finalPlate: next.plate,
          residuals: path.map((_, index) => {
            // 重放以取得每一步后的偏差
            let cursor = start;
            let residual = 0;
            for (let k = 0; k <= index; k++) {
              const h = planHandles(cursor.handles, path[k].handle, path[k].toDetent);
              cursor = settleFrom(cursor, h);
              residual = cursor.plate - target;
            }
            return residual;
          }),
          reason: explain(path, next, target, requiredRail),
        };
      }
      queue.push({ state: next, depth: node.depth + 1, path });
    }
  }
  return null;
}

function detentLabel(id: number) {
  return ["左挡", "中挡", "右挡"][id];
}

function explain(
  path: PlannedMove[],
  end: MechState,
  target: number,
  requiredRail: number,
) {
  const contact = end.contacts
    .map((kind, i) => (kind === "free" ? null : `${i === 0 ? "段甲" : "段乙"}${kind === "push" ? "正齿" : "反齿"}`))
    .filter(Boolean)
    .join("、");
  return `最短 ${path.length} 步即可把底板送进${detentLabel(
    requiredRail,
  )}相位（目标 ${target} 格，预计停在 ${end.plate.toFixed(1)} 格，偏差 ${(
    end.plate - target
  ).toFixed(1)} 格）；到位时由 ${contact || "齿隙"} 吃合定相位。换向动作会先吃掉对应段的空程再传力。`;
}
