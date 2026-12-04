/* 物理模型验证脚本（不进应用包，由 esbuild 临时打包运行） */
import {
  defaultSegments,
  initialMech,
  stepMech,
  commandHandle,
  commandBoth,
  engageLock,
  releaseTension,
  planMoves,
  requiredPlatePosition,
  DETENT_POSITIONS,
  nearestDetent,
  planHandles,
  contactText,
} from "../src/features/mechanism/index";
import type { MechState } from "../src/shared/types";

function settle(state: MechState, maxSteps = 3600): MechState {
  let current = state;
  let stableCount = 0;
  for (let i = 0; i < maxSteps; i++) {
    const r = stepMech(current);
    current = r.state;
    const atTarget =
      Math.abs(current.handles[0] - current.targets[0]) <= 0.8 &&
      Math.abs(current.handles[1] - current.targets[1]) <= 0.8;
    if (atTarget && r.settled) {
      stableCount++;
      if (stableCount >= 90) break;
    } else {
      stableCount = 0;
    }
  }
  return current;
}

let failures = 0;
function check(name: string, condition: boolean, detail: string) {
  console.log(`${condition ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!condition) failures++;
}

// 1. 同刻度、相反趋近方向 → 底板停在齿隙两侧，位置不同（半条纹来源）
{
  const fromLeft = settle(
    commandBoth(initialMech(defaultSegments()), 1, false),
  );
  const base = settle(
    commandBoth(initialMech(defaultSegments()), 2, false),
  );
  const fromRight = settle(commandBoth(base, 1, false));
  const gap = Math.abs(fromLeft.plate - fromRight.plate);
  check(
    "同挡异向差半条纹",
    gap > 2 && fromLeft.handles[0] === fromRight.handles[0],
    `同到中挡刻度 ${fromLeft.handles[0]}，左趋近停 ${fromLeft.plate.toFixed(2)}，右趋近停 ${fromRight.plate.toFixed(2)}，相差 ${gap.toFixed(2)} 格`,
  );
}

// 2. 快速拉动：先压紧一处，另一处暂时脱开
{
  let state = commandBoth(
    initialMech(defaultSegments()),
    2,
    true,
  );
  let sawOneFree = false;
  for (let i = 0; i < 600; i++) {
    const r = stepMech(state);
    state = r.state;
    if (
      state.contacts.some((c) => c === "free") &&
      state.contacts.some((c) => c !== "free")
    )
      sawOneFree = true;
    if (r.settled) break;
  }
  check(
    "快拉时一处压紧一处暂时脱开",
    sawOneFree,
    sawOneFree
      ? "过程中出现单段吃合/单段空程的瞬间"
      : "未观察到单段脱开",
  );
}

// 3. 换向后先吃空程，再重新传力（逐段看：施力段脱开走空程后重新吃齿）
{
  let state = settle(
    commandBoth(initialMech(defaultSegments()), 2, false),
  );
  state = commandBoth(state, 0, false);
  const sawFree: [boolean, boolean] = [false, false];
  const reEngaged: [boolean, boolean] = [false, false];
  const wasContact: [boolean, boolean] = [
    state.contacts[0] !== "free",
    state.contacts[1] !== "free",
  ];
  let reversing = false;
  let lastHandle = state.handles[0];
  for (let i = 0; i < 1500; i++) {
    const r = stepMech(state);
    state = r.state;
    if (!reversing && state.handles[0] !== lastHandle) reversing = true;
    lastHandle = state.handles[0];
    if (reversing) {
      for (const i2 of [0, 1] as const) {
        if (state.contacts[i2] === "free" && wasContact[i2]) sawFree[i2] = true;
        if (state.contacts[i2] !== "free" && sawFree[i2]) reEngaged[i2] = true;
        if (state.contacts[i2] !== "free") wasContact[i2] = true;
      }
    }
    if (r.settled && reversing) break;
  }
  const segmentsThatAtePlay = [0, 1].filter((i2) => sawFree[i2] && reEngaged[i2]).length;
  check(
    "换向先空程后吃齿",
    segmentsThatAtePlay >= 1,
    `换向后 ${segmentsThatAtePlay} 段经历“脱开吃空程 → 重新吃齿传力”（甲:${sawFree[0] ? "空程" : "未脱"}→${reEngaged[0] ? "重咬" : "–"}，乙:${sawFree[1] ? "空程" : "未脱"}→${reEngaged[1] ? "重咬" : "–"}）`,
  );
}

// 4. BFS 短操作 → 执行 → 锁挡通过
{
  const start = initialMech(defaultSegments());
  const plan = planMoves(start, 1);
  check(
    "规划器给出短操作",
    !!plan && plan.moves.length >= 1 && plan.moves.length <= 3,
    plan
      ? `${plan.moves.length} 步：${plan.moves.map((m) => m.label).join(" → ")}；预计停 ${plan.finalPlate.toFixed(1)} 格（目标 ${requiredPlatePosition(1)}）`
      : "未找到方案",
  );
  if (plan) {
    let state = start;
    for (const move of plan.moves) {
      const handles = planHandles(state.handles, move.handle, move.toDetent);
      state = {
        ...state,
        handles,
        targets: [...handles] as [number, number],
      };
      state = settle(state);
    }
    const before = state.plate;
    const { report, state: locked } = engageLock(state, 1);
    check(
      "规划执行后锁挡通过且精确落座",
      report.pass && locked.plate === requiredPlatePosition(1),
      `落座前 ${before.toFixed(1)} 格 → 销住于 ${locked.plate} 格；` +
        report.checks.map((c) => `${c.label}:${c.pass ? "✓" : "✕"}`).join(" "),
    );
  }
}

// 5. 锁挡能拦住假就位（运动中/把手不同挡）
{
  const moving = commandBoth(
    initialMech(defaultSegments()),
    1,
    true,
  );
  const report = engageLock(moving, 1).report;
  check(
    "锁挡拒绝未稳定状态",
    !report.pass,
    `运动中锁挡被拒，未通过项：${report.checks
      .filter((c) => !c.pass)
      .map((c) => c.label)
      .join("、")}`,
  );
}

// 6. 张力松开：力归零、接触全脱；底板可在后续仿真中漂移
{
  let state = settle(
    commandBoth(initialMech(defaultSegments()), 1, false),
  );
  const before = { plate: state.plate, contacts: [...state.contacts] };
  const { state: released, event } = releaseTension(state);
  const allFree = released.contacts.every((c) => c === "free");
  // 给底板一个残余速度模拟松开瞬间的回弹，验证无张力约束下会漂走
  let drifted = { ...released, plateV: 6 };
  for (let i = 0; i < 300; i++) drifted = stepMech(drifted).state;
  const moved = Math.abs(drifted.plate - before.plate);
  check(
    "张力松开后接触全脱、底板可漂移",
    allFree && event.type === "tension" && moved > 1,
    `松开前底板 ${before.plate.toFixed(1)} 格（${before.contacts
      .map(contactText)
      .join("/")}），松开后全脱开，带残余速度滑行 ${moved.toFixed(2)} 格`,
  );
}

// 7. 超负载打滑
{
  const segs = defaultSegments();
  segs[0] = { ...segs[0], loadPos: 40 };
  let state = commandBoth(initialMech(segs), 2, false);
  let sawSlip = false;
  for (let i = 0; i < 1500; i++) {
    const r = stepMech(state);
    state = r.state;
    if (r.events.some((e) => e.type === "slip")) sawSlip = true;
    if (r.settled) break;
  }
  check(
    "超过正向负载触发打滑",
    sawSlip,
    sawSlip ? "段甲记录到 slip 事件" : "未触发",
  );
}

// 8. 新把手命令自动解锁
{
  let state = settle(
    commandBoth(initialMech(defaultSegments()), 1, false),
  );
  state = engageLock(state, 1).state;
  const lockedAfter = state.locked;
  state = commandHandle(state, 0, 2);
  for (let i = 0; i < 60; i++) state = stepMech(state).state;
  check(
    "锁挡后新操作自动脱销",
    lockedAfter && !state.locked,
    `入槽后 locked=${lockedAfter}，移动把手后 locked=${state.locked}`,
  );
}

console.log(failures === 0 ? "\n全部验证通过" : `\n${failures} 项失败`);
process.exit(failures === 0 ? 0 : 1);
