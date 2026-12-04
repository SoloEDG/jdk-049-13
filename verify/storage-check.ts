/* 存档往返与迁移测试 */
import { JSDOM } from "jsdom";

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: "http://localhost/",
});
const g = dom.window as unknown as Record<string, unknown>;
const define = (key: string, value: unknown) =>
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
define("window", g.window);
define("document", g.document);
define("navigator", g.navigator);
define("localStorage", g.localStorage);

const { loadGame, saveGame } = await import(
  "../src/features/progress/lib/storage"
);
const { updateRun, currentRun, freshRun, collect } = await import(
  "../src/features/progress/model/game"
);
const {
  initialMech,
  defaultSegments,
  commandBoth,
  stepMech,
  engageLock,
} = await import("../src/features/mechanism/index");

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures++;
};

function settle(state: any, maxSteps = 3600): any {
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
    } else stableCount = 0;
  }
  return current;
}

// 1. 完整往返：操作机械 → 锁挡 → 保存 → 重新加载，载荷/轨迹/锁挡都还在
{
  let mech = settle(commandBoth(initialMech(defaultSegments()), 1, false));
  const locked = engageLock(mech, 1);
  mech = locked.state;
  const run = freshRun("prism");
  let game = {
    version: 2 as const,
    active: "prism",
    rooms: {
      prism: {
        ...run,
        mech,
        lock: locked.report,
        trail: mech.log.slice(-12),
      },
    },
    findings: [],
  };
  saveGame(game);
  const reloaded = loadGame();
  const restored = currentRun(reloaded);
  check(
    "机械载荷持久化",
    Math.abs(restored.mech.plate - mech.plate) < 1e-9 &&
      restored.mech.locked === true,
    `底板 ${restored.mech.plate} 格，locked=${restored.mech.locked}`,
  );
  check(
    "锁挡报告持久化",
    restored.lock?.pass === true &&
      restored.lock.checks.length === 5,
    `锁挡 ${restored.lock?.pass ? "通过" : "未过"}，${restored.lock?.checks.length} 项检查`,
  );
  check(
    "背隙轨迹持久化",
    Array.isArray(restored.trail) && restored.trail.length > 0,
    `${restored.trail.length} 条轨迹事件，末条：${restored.trail.at(-1)?.type}`,
  );

  // 2. 在恢复的载荷上继续操作（回到同一房间继续调）
  const continued = settle(commandBoth(restored.mech, 2, true));
  check(
    "按留下的载荷继续调",
    continued.handles[0] !== mech.handles[0] &&
      continued.locked === false,
    `从底板 ${mech.plate.toFixed(1)} 格继续，快拉到右挡后底板 ${continued.plate.toFixed(1)} 格，锁已自动脱开`,
  );

  // 3. 采证归档带实际读数与轨迹
  const finding = {
    roomId: "prism",
    token: "菱形印记",
    rail: 1,
    pose: { ...run.pose },
    reading: {
      plate: mech.plate,
      handles: [...mech.handles] as [number, number],
      contacts: [...mech.contacts] as [string, string],
      forces: locked.report.forces,
      quality: 92,
    },
    trail: mech.log.slice(-8),
  };
  game = collect(game, finding as never);
  saveGame(game);
  const afterCollect = loadGame();
  check(
    "采证含实际读数与轨迹",
    afterCollect.findings[0]?.reading?.plate === mech.plate &&
      afterCollect.findings[0]?.trail?.length > 0,
    `存档印记底板读数 ${afterCollect.findings[0]?.reading?.plate} 格，轨迹 ${afterCollect.findings[0]?.trail?.length} 条`,
  );
}

// 4. v1 老存档迁移
{
  (globalThis.localStorage as Storage).setItem(
    "jdk-049-fringe-archive-v1",
    JSON.stringify({
      active: "prism",
      rooms: {
        prism: {
          pose: { x: 1, y: 2, angle: 3 },
          rail: 1,
          hints: 2,
        },
      },
      findings: [],
    }),
  );
  (globalThis.localStorage as Storage).removeItem(
    "jdk-049-fringe-archive-v2",
  );
  const migrated = loadGame();
  const run = currentRun(migrated);
  check(
    "v1 存档迁移",
    migrated.version === 2 &&
      run.mech !== undefined &&
      run.pose.angle === 3 &&
      run.rail === 1 &&
      run.hints === 2,
    `迁移后 version=${migrated.version}，机械状态已重建，滤片/挡位/提示保留`,
  );
}

// 5. 损坏存档回退到新游戏
{
  (globalThis.localStorage as Storage).setItem(
    "jdk-049-fringe-archive-v2",
    "{not valid json",
  );
  const fallback = loadGame();
  check(
    "损坏存档回退",
    fallback.active === "prism" &&
      Object.keys(fallback.rooms).length === 0,
    "坏 JSON 安全回退到初始游戏",
  );
}

console.log(failures === 0 ? "\n存档测试全部通过" : `\n${failures} 项失败`);
process.exit(failures === 0 ? 0 : 1);
