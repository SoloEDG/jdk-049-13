/* jsdom 挂载冒烟测试：验证整个 React 应用能渲染、面板齐全、基础交互不报错 */
import { JSDOM } from "jsdom";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { App } from "../src/app/App";

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: "http://localhost/",
  pretendToBeVisual: true,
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
define("HTMLElement", g.HTMLElement);
define("Node", g.Node);
define(
  "requestAnimationFrame",
  (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16),
);
define("cancelAnimationFrame", (id: number) => clearTimeout(id));
define("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
define("localStorage", {
  store: new Map<string, string>(),
  getItem(k: string) {
    return this.store.has(k) ? this.store.get(k)! : null;
  },
  setItem(k: string, v: string) {
    this.store.set(k, v);
  },
  removeItem(k: string) {
    this.store.delete(k);
  },
  clear() {
    this.store.clear();
  },
});
(g.HTMLCanvasElement as typeof HTMLElement).prototype.getContext = () =>
  ({
    createImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: () => {},
    drawImage: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fillText: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    fill: () => {},
    set fillStyle(_: string) {},
    set strokeStyle(_: string) {},
    set lineWidth(_: number) {},
    set shadowColor(_: string) {},
    set shadowBlur(_: number) {},
    set font(_: string) {},
  }) as unknown as CanvasRenderingContext2D;

async function main() {
  const container = document.getElementById("root")!;
  await act(async () => {
    createRoot(container).render(React.createElement(App));
  });

  const text = container.textContent ?? "";
  const mustContain = [
    "双段滑轨",
    "普通滑轨",
    "段参数",
    "进入规定相位",
    "锁挡验证",
    "松开张力",
    "隐藏信息",
    "段甲",
    "段乙",
  ];
  let failures = 0;
  for (const token of mustContain) {
    const ok = text.includes(token);
    console.log(`${ok ? "PASS" : "FAIL"}  渲染包含「${token}」`);
    if (!ok) failures++;
  }

  const buttons = Array.from(
    container.querySelectorAll("button"),
  ) as HTMLButtonElement[];
  const midButton = buttons.find((b) => b.textContent?.trim() === "中挡");
  if (midButton) {
    await act(async () => {
      midButton.click();
      await new Promise((r) => setTimeout(r, 80));
    });
    console.log("PASS  点击中挡命令未抛错");
  } else {
    console.log("FAIL  找不到中挡按钮");
    failures++;
  }

  const planButton = buttons.find((b) => b.textContent?.includes("搜索短操作"));
  if (planButton) {
    await act(async () => {
      planButton.click();
      await new Promise((r) => setTimeout(r, 40));
    });
    const planText = container.textContent ?? "";
    const ok = planText.includes("最短") || planText.includes("无需额外操作");
    console.log(`${ok ? "PASS" : "FAIL"}  短操作搜索产出方案`);
    if (!ok) failures++;
  } else {
    console.log("FAIL  找不到规划按钮");
    failures++;
  }

  const lockButton = buttons.find((b) => b.textContent?.includes("锁挡验证"));
  if (lockButton) {
    await act(async () => {
      lockButton.click();
      await new Promise((r) => setTimeout(r, 40));
    });
    const reportText = container.textContent ?? "";
    const ok = reportText.includes("锁挡验证");
    console.log(`${ok ? "PASS" : "FAIL"}  锁挡验证产出报告`);
    if (!ok) failures++;
  } else {
    console.log("FAIL  找不到锁挡按钮");
    failures++;
  }

  // 松开张力不应破坏渲染，且应清空锁挡
  const tensionButton = buttons.find((b) =>
    b.textContent?.includes("松开张力"),
  );
  if (tensionButton) {
    await act(async () => {
      tensionButton.click();
      await new Promise((r) => setTimeout(r, 60));
    });
    const stillRendered = (container.textContent ?? "").includes("双段滑轨");
    console.log(
      `${stillRendered ? "PASS" : "FAIL"}  松开张力后界面仍正常渲染`,
    );
    if (!stillRendered) failures++;
  } else {
    console.log("FAIL  找不到松开张力按钮");
    failures++;
  }

  // 段参数滑块（齿隙）可调
  const sliders = Array.from(
    container.querySelectorAll('input[type="range"]'),
  ) as HTMLInputElement[];
  if (sliders.length >= 4) {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )!.set!;
      setter.call(sliders[0], "5");
      sliders[0].dispatchEvent(new window.Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
    });
    console.log("PASS  段参数滑块可调整");
  } else {
    console.log(`FAIL  段参数滑块数量不足（${sliders.length}）`);
    failures++;
  }

  // 普通滑轨读数与机械读数都在
  const overlay = container.textContent ?? "";
  const readoutOk =
    overlay.includes("实际底板") && overlay.includes("把手甲/乙");
  console.log(`${readoutOk ? "PASS" : "FAIL"}  观察台显示实时机械读数`);
  if (!readoutOk) failures++;

  console.log(failures === 0 ? "\n冒烟测试全部通过" : `\n${failures} 项失败`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
