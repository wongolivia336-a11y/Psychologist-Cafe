import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const BASE_URL = process.env.VISUAL_BASE_URL ?? "http://127.0.0.1:3011";
const OUTPUT_DIR = process.env.VISUAL_OUTPUT_DIR ?? path.join(process.cwd(), ".visual-regression");
const PLAYWRIGHT_MODULE = process.env.PLAYWRIGHT_MODULE;
const VIEWPORTS = [
  { name: "desktop-wide", width: 1440, height: 900 },
  { name: "desktop-compact", width: 1024, height: 768 },
  { name: "mobile-wide", width: 390, height: 844 },
  { name: "mobile-compact", width: 375, height: 812 },
];

// ponytail: use the already provisioned browser runtime; do not add Playwright to the product dependency graph.
function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = [PLAYWRIGHT_MODULE, "playwright"].filter(Boolean);
  let lastError;
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    `找不到 Playwright 运行时。请设置 PLAYWRIGHT_MODULE 指向已安装的 Playwright；未执行截图回归。\n${lastError}`,
  );
}

const { chromium } = loadPlaywright();

async function waitForConversationIdle(page) {
  await page.waitForFunction(() => document.querySelector(".thread")?.getAttribute("aria-busy") === "false");
}

async function capture(page, viewport, state) {
  const file = path.join(OUTPUT_DIR, `${viewport.name}--${state}.png`);
  await page.evaluate(() => document.fonts.ready);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
    throw new Error(`${viewport.name}/${state} 出现横向溢出`);
  }
  await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
  return file;
}

async function runViewport(browser, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const captures = [];

  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
    await page.locator(".compose textarea").waitFor();
    captures.push(await capture(page, viewport, "home"));
    const input = page.getByRole("textbox", { name: "你的话" });
    await input.fill("先留着这个问题");
    const seat = page.getByRole("combobox", { name: "选择视角" });
    await choose(page, "上一席");
    await page.waitForFunction(() => document.querySelector(".seat-name select")?.value === "zizek");
    await choose(page, "下一席");
    await page.waitForFunction(() => document.querySelector(".seat-name select")?.value === "beauvoir");
    if (await input.inputValue() !== "先留着这个问题") throw new Error("切换席位覆盖了草稿");
    await seat.selectOption("all");
    if (await seat.inputValue() !== "all") throw new Error("不能切换到全部视角");
    await choose(page, "随机一问");
    const drawn = await input.inputValue();
    await choose(page, "随机一问");
    if (drawn === await input.inputValue()) throw new Error("连续抽到同一个问题");
    await choose(page, "恢复原来的输入");
    if (await input.inputValue() !== "先留着这个问题") throw new Error("随机提问覆盖了草稿");
    await choose(page, "知识库");
    await page.getByRole("searchbox").fill("镜像");
    await page.getByText("镜像阶段", { exact: true }).click();
    captures.push(await capture(page, viewport, "library"));
    await choose(page, "用这个概念提问");
    await choose(page, "发送");
    await waitForConversationIdle(page);
    await input.fill("先写半句");
    await page.reload();
    await page.waitForFunction(() => document.querySelector("textarea")?.value === "先写半句" && document.querySelector(".answer"));
    captures.push(await capture(page, viewport, "resume"));
    await choose(page, "新对话");

    await page.goto(`${BASE_URL}/table/husserl`, { waitUntil: "domcontentloaded" });
    await page.locator(".compose textarea").waitFor();
    await choose(page, "更多");
    await choose(page, "物件");
    await choose(page, "一把钥匙");
    await choose(page, "放在桌上");
    await page.locator(".attachments").waitFor();
    captures.push(await capture(page, viewport, "memory-settled"));

    await input.fill("我注意到窗外的光");
    await choose(page, "发送");
    await waitForConversationIdle(page);
    await page.locator(".source-link").first().click();
    await page.locator(".reading").first().waitFor();
    captures.push(await capture(page, viewport, "sources-open"));
    await page.keyboard.press("Escape");

    await choose(page, "小票");
    await page.locator(".receipt img").waitFor();
    captures.push(await capture(page, viewport, "receipt"));
    await page.keyboard.press("Escape");

    await page.locator(".question .bookmark").click();
    await choose(page, "保存手记");
    await choose(page, "我的手记");
    await page.locator(".note").first().waitFor();
    captures.push(await capture(page, viewport, "notebook"));
    await page.keyboard.press("Escape");

    await choose(page, "更多");
    await choose(page, "静坐一会儿");
    await page.getByRole("button", { name: "继续对话" }).waitFor();
    captures.push(await capture(page, viewport, "silence"));
    await choose(page, "继续对话");

    await page.route("**/api/chat**", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "模拟服务暂时不可用" }),
      });
    });
    await input.fill("测试错误状态");
    await choose(page, "发送");
    await page.locator("[role='alert']").waitFor();
    if (await input.inputValue() !== "测试错误状态") throw new Error("错误后草稿未恢复");
    captures.push(await capture(page, viewport, "error"));
    await page.unroute("**/api/chat**");
    return captures;
  } finally {
    await context.close();
  }
}

async function choose(page, name) {
  await page.getByRole("button", { name, exact: true }).click();
}

async function setRangeWithKeys(page, name, value) {
  const range = page.getByLabel(name, { exact: true });
  await range.focus();
  await page.keyboard.press("Home");
  for (let index = 0; index < value; index += 1) {
    await page.keyboard.press("ArrowRight");
  }
}

async function assertAppearance(page, expected) {
  const actual = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    contrast: document.documentElement.dataset.contrast,
    motion: document.documentElement.dataset.motion,
  }));
  for (const [key, value] of Object.entries(expected)) {
    if (actual[key] !== value) throw new Error(`外观状态错误：${key}=${actual[key]}，预期 ${value}`);
  }
}

async function runAppearanceAudit(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  const captures = [];
  const themes = [["浅色", "light"], ["深色", "dark"]];
  const chroma = [[0, "淡"], [50, "适中"], [100, "浓"]];
  const contrasts = [["标准", "normal"], ["增强", "high"]];
  const motion = [["完整", "full"], ["减少", "reduced"]];

  try {
    await page.goto(`${BASE_URL}/table/husserl`, { waitUntil: "domcontentloaded" });
    await page.locator(".desk").waitFor();
    await page.getByRole("button", { name: "外观", exact: true }).click();
    await page.locator(".appearance-panel[data-open='true']").waitFor();

    let combinations = 0;
    for (const [themeLabel, theme] of themes) {
      await choose(page, themeLabel);
      for (const [chromaValue, chromaLabel] of chroma) {
        await setRangeWithKeys(page, "调整色彩浓度", chromaValue);
        const chromaText = await page.locator(".appearance-range").nth(1).locator("span").textContent();
        if (chromaText !== chromaLabel) throw new Error(`色彩浓度标签错误：${chromaText}，预期 ${chromaLabel}`);
        for (const [contrastLabel, contrast] of contrasts) {
          await choose(page, contrastLabel);
          for (const [motionLabel, motionValue] of motion) {
            await choose(page, motionLabel);
            await assertAppearance(page, { theme, contrast, motion: motionValue });
            combinations += 1;
          }
        }
      }
    }

    await setRangeWithKeys(page, "调整场景暗度", 28);
    await page.screenshot({ path: path.join(OUTPUT_DIR, "appearance-desktop-dark.png"), animations: "disabled" });

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".desk").waitFor();
    await assertAppearance(page, { theme: "dark", contrast: "high", motion: "reduced" });

    const trigger = page.getByRole("button", { name: "外观", exact: true });
    await trigger.click();
    await page.keyboard.press("Escape");
    if (await trigger.getAttribute("aria-expanded") !== "false") throw new Error("Escape 没有关闭外观设置");
    await trigger.focus();
    if (!(await trigger.evaluate((element) => document.activeElement === element))) throw new Error("外观设置关闭后焦点没有回到触发器");

    await trigger.click();
    await page.locator(".compose textarea").click();
    if (await trigger.getAttribute("aria-expanded") !== "false") throw new Error("点击外部没有关闭外观设置");

    await trigger.click();
    await choose(page, "浅色");
    await choose(page, "标准");
    await choose(page, "完整");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".appearance-panel[data-open='true']").waitFor();
    captures.push(path.join(OUTPUT_DIR, "appearance-mobile-light.png"));
    await page.screenshot({ path: captures[0], animations: "disabled" });

    return { combinations, captures };
  } finally {
    await context.close();
  }
}

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_PATH || chromium.executablePath(),
    args: ["--disable-gpu", "--in-process-gpu", "--use-angle=swiftshader", "--disable-software-rasterizer"],
  });
  const results = [];
  try {
    for (const viewport of VIEWPORTS) {
      const captures = await runViewport(browser, viewport);
      results.push({ viewport, captures });
      console.log(`✓ ${viewport.name}: ${captures.length} screenshots`);
    }
    const appearance = await runAppearanceAudit(browser);
    console.log(`✓ 外观：${appearance.combinations} 个浅/深、色彩、对比和动态组合；${appearance.captures.length} 张补充截图`);
    const report = {
      baseUrl: BASE_URL,
      browser: await browser.version(),
      generatedAt: new Date().toISOString(),
      results,
      appearance,
    };
    await writeFile(path.join(OUTPUT_DIR, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    const count = results.reduce((total, test) => total + test.captures.length, 0);
    console.log(`视觉回归通过，${VIEWPORTS.length} 个视口，${count + appearance.captures.length + 1} 张截图`);
    console.log(`输出：${OUTPUT_DIR}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
