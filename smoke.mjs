import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4173",
    "--strictPort",
  ],
  { stdio: "inherit" },
);
let browser;
const url = "http://127.0.0.1:4173/";
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
    ],
  });
  let ctx = await browser.newContext({
      viewport: { width: 430, height: 860 },
      deviceScaleFactor: 1,
    }),
    page = await ctx.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && /shader|WebGLProgram/i.test(m.text()))
      errors.push(m.text());
  });
  await fs.mkdir("test-results", { recursive: true });
  const ready = async (p) => {
    const diagnostics = [];
    const onError = (e) => diagnostics.push(String(e));
    p.on("pageerror", onError);
    try {
      await p.waitForFunction(
        () =>
          Boolean(window.__gardenLabTest) ||
          document.querySelector("#fatal")?.hidden === false,
        {},
        { timeout: 90000, polling: 250 },
      );
      assert.equal(
        await p.locator("#fatal").isVisible(),
        false,
        await p.locator("#fatal").textContent(),
      );
    } catch (e) {
      console.error(
        "Startup failure",
        p.url(),
        diagnostics,
        await p
          .locator("body")
          .innerText()
          .catch(() => ""),
      );
      await p
        .screenshot({ path: "test-results/startup-failure.png", timeout: 5000 })
        .catch(() => {});
      throw e;
    } finally {
      p.off("pageerror", onError);
    }
  };
  await page.goto(url);
  await ready(page);
  await page.click("#ready");
  let state = () => page.evaluate(() => window.__gardenLabTest.state());
  assert.equal((await state()).started, true);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "test-results/day.png" });
  await page.click("#night");
  assert.equal((await state()).night, true);
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/night.png" });
  await page.click("#night");
  await page.click("[data-mode=land]");
  let point = () => page.evaluate(() => window.__gardenLabTest.point(0, 0));
  let before = (await state()).hCenter;
  async function stroke() {
    let p = await point();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 1, p.y + 1, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(160);
  }
  await stroke();
  let raised = (await state()).hCenter;
  assert.ok(raised > before, "raise changes height");
  await page.click("#undo");
  assert.ok(Math.abs((await state()).hCenter - before) < 1e-5);
  await page.click("#redo");
  assert.ok(Math.abs((await state()).hCenter - raised) < 1e-5);
  await page.click("[data-tool=lower]");
  await stroke();
  assert.ok((await state()).hCenter < raised);
  for (let t of ["smooth", "flat", "restore"]) {
    await page.click("[data-tool=" + t + "]");
    await stroke();
    assert.ok(Number.isFinite((await state()).hCenter));
  }
  for (let t of [1, 2, 3, 4, 5, 6, 7, 0]) {
    await page.click("[data-tool=mat" + t + "]");
    let prev = (await state()).weights[t];
    await stroke();
    let w = (await state()).weights;
    assert.ok(w[t] > prev, "material " + t + " weight increases");
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-5);
  }
  await page.click("#camera");
  assert.equal((await state()).camEdit, true);
  let h = (await state()).hCenter;
  let p = await point();
  await page.mouse.click(p.x, p.y);
  assert.equal((await state()).hCenter, h);
  await page.click("#camera");
  assert.equal((await state()).camEdit, false);
  await page.click("[data-mode=build]");
  await page.click("[data-tool=rock]");
  let count = (await state()).items;
  let rock = await page.evaluate(() => window.__gardenLabTest.point(-1, 1));
  await page.mouse.click(rock.x, rock.y);
  assert.equal((await state()).items, count + 1);
  let placed = (await state()).lastItem;
  assert.equal(placed.fixed, true);
  assert.ok(
    Math.abs(placed.x + 1) < 0.15 && Math.abs(placed.z - 1) < 0.15,
    "rock stays at tap",
  );
  await page.waitForTimeout(1000);
  assert.deepEqual((await state()).lastItem, placed, "rock does not roll");
  await page.screenshot({ path: "test-results/build.png" });
  await page.selectOption('[aria-label="Разделы каталога"]', "Деревья");
  await page.click("[data-tool=maple]");
  let maple = await page.evaluate(() => window.__gardenLabTest.point(0, -2.5));
  await page.mouse.click(maple.x, maple.y);
  assert.equal((await state()).items, count + 2);
  assert.ok((await state()).types.includes("maple"));
  await page.click("[data-tool=bonsaiSignature]");
  await page.click('[data-bonsai-color="2"]');
  let sig = await page.evaluate(() => window.__gardenLabTest.point(2, -2.5));
  await page.mouse.click(sig.x, sig.y);
  assert.ok((await state()).types.includes("bonsaiSignature"));
  assert.equal(
    (await state()).variants[(await state()).types.indexOf("bonsaiSignature")],
    2,
  );
  await page.click("[data-mode=view]");
  await page.locator("#windPanel summary").click();
  await page.locator("#wind").evaluate((e) => {
    e.value = "0";
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal((await state()).wind, 0);
  await page.locator("#windPanel summary").click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/art.png" });

  await page.waitForFunction(
    () => document.documentElement.dataset.offline === "ready",
    {},
    { timeout: 60000 },
  );
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForFunction(
    () => window.__gardenLabTest?.state().started,
    {},
    { timeout: 90000 },
  );
  assert.equal((await state()).items, count + 3);
  assert.ok((await state()).types.includes("maple"));
  assert.ok((await state()).types.includes("bonsaiSignature"));
  assert.equal(
    (await state()).variants[(await state()).types.indexOf("bonsaiSignature")],
    2,
  );
  assert.equal((await state()).wind, 0);
  await page.screenshot({ path: "test-results/offline.png" });
  assert.deepEqual(errors, []);
  await ctx.close();
  // Legacy save migration in independent browser storage, including backup and out-of-bound object.
  let legacy = await browser.newContext({
      viewport: { width: 430, height: 860 },
    }),
    lp = await legacy.newPage();
  await lp.goto(url);
  await ready(lp);
  await lp.evaluate(async () => {
    let d = await new Promise((ok, no) => {
      let r = indexedDB.open("garden-lab-01", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("world");
      r.onsuccess = () => ok(r.result);
      r.onerror = no;
    });
    await new Promise((ok, no) => {
      let t = d.transaction("world", "readwrite");
      t.objectStore("world").put(
        {
          v: 1,
          h: Array(97 * 97).fill(0.03),
          cover: Array(97 * 97).fill(0.4),
          items: [{ type: "rock", variant: 0, x: 4.9, z: 4.9, rotation: 0 }],
          night: false,
          quality: 1,
        },
        "save",
      );
      t.oncomplete = ok;
      t.onerror = no;
    });
    d.close();
  });
  await lp.reload();
  await ready(lp);
  assert.equal(
    await lp.evaluate(() => window.__gardenLabTest.state().items),
    1,
  );
  let versions = await lp.evaluate(async () => {
    let d = await new Promise((ok) => {
      let r = indexedDB.open("garden-lab-01", 1);
      r.onsuccess = () => ok(r.result);
    });
    let read = (k) =>
      new Promise((ok) => {
        let r = d.transaction("world").objectStore("world").get(k);
        r.onsuccess = () => ok(r.result?.v);
      });
    return [await read("save"), await read("backup-v1")];
  });
  assert.deepEqual(versions, [2, 1]);
  await lp.screenshot({ path: "test-results/migrated.png" });
  await legacy.close();
  // Botanical color and scale survive offline reload; previous checks retained.
  let bot = await browser.newContext({
      viewport: { width: 430, height: 860 },
      deviceScaleFactor: 1,
    }),
    bp = await bot.newPage();
  let botErrors = [];
  bp.on("pageerror", (e) => botErrors.push(String(e)));
  bp.on("console", (m) => {
    if (m.type() === "error" && /shader|WebGLProgram/i.test(m.text()))
      botErrors.push(m.text());
  });
  await bp.goto(url);
  await ready(bp);
  await bp.click("#empty");
  await bp.click("[data-mode=build]");
  await bp.selectOption('[aria-label="Разделы каталога"]', "Цветы");
  await bp.click("[data-tool=tulip]");
  await bp.click('[data-bonsai-color="3"]');
  await bp.locator("#plantSize").evaluate((e) => {
    e.value = "1.4";
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  let tap = await bp.evaluate(() => window.__gardenLabTest.point(0, 0));
  await bp.mouse.click(tap.x, tap.y);
  let bs = await bp.evaluate(() => window.__gardenLabTest.state());
  assert.equal(bs.types[0], "tulip");
  assert.equal(bs.variants[0], 3);
  assert.equal(bs.sizes[0], 1.4);
  await bp.click("[data-mode=view]");
  await bp.waitForTimeout(800);
  await bp.screenshot({ path: "test-results/botanical.png" });
  await bp.waitForFunction(
    () => document.documentElement.dataset.offline === "ready",
    {},
    { timeout: 60000 },
  );
  await bot.setOffline(true);
  await bp.reload();
  await bp.waitForFunction(
    () => window.__gardenLabTest?.state().started,
    {},
    { timeout: 90000 },
  );
  let after = await bp.evaluate(() => window.__gardenLabTest.state());
  assert.deepEqual(after.types, bs.types);
  assert.deepEqual(after.variants, bs.variants);
  assert.deepEqual(after.sizes, bs.sizes);
  assert.deepEqual(after.seeds, bs.seeds);
  assert.deepEqual(botErrors, []);
  await bot.close();
  // Release Chromium software-rendered WebGL resources before the larger aquatic scene.
  await browser.close();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: [
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
    ],
  });
  // Living systems: independent empty island so no previously placed object can block the pond.
  let aqu = await browser.newContext({
      viewport: { width: 1000, height: 800 },
      deviceScaleFactor: 1,
    }),
    ap = await aqu.newPage(),
    aquErrors = [];
  ap.on("pageerror", (e) => aquErrors.push(String(e)));
  ap.on("console", (m) => {
    if (m.type() === "error" && /shader|WebGLProgram/i.test(m.text()))
      aquErrors.push(m.text());
  });
  await ap.goto(url);
  await ready(ap);
  await ap.click("#empty");
  let ast = () => ap.evaluate(() => window.__gardenLabTest.state()),
    tapAt = async (x, z, water = false) => {
      let p = await ap.evaluate(
        ([x, z, w]) => window.__gardenLabTest.point(x, z, w),
        [x, z, water],
      );
      await ap.mouse.click(p.x, p.y);
    };
  await ap.click('[data-mode="sand"]');
  await tapAt(-1, 0);
  assert.ok((await ast()).living.sand > 0, "sand height map changed");
  let drawn = (await ast()).living.sand;
  await ap.click("#undo");
  assert.equal((await ast()).living.sand, 0);
  await ap.click("#redo");
  assert.equal((await ast()).living.sand, drawn);
  await ap.click('[data-mode="view"]');
  await ap.screenshot({ path: "test-results/sand-040.png" });
  await ap.click('[data-mode="land"]');
  await ap.click('[data-tool="lower"]');
  for (let i = 0; i < 15; i++) await tapAt(1, 0);
  await ap.click('[data-tool="water"]');
  await tapAt(1, 0);
  assert.equal((await ast()).living.ponds, 1);
  assert.ok((await ast()).living.depth > 0.2);
  await ap.click('[data-mode="build"]');
  await ap.selectOption('[aria-label="Разделы каталога"]', "Водоём");
  await ap.click('[data-living-tool="classic"]');
  await tapAt(1, 0, true);
  assert.equal((await ast()).living.fish, 1);
  await ap.click('[data-living-tool="feed"]');
  await tapAt(1, 0, true);
  await ap.click('[data-mode="view"]');
  await ap.waitForTimeout(800);
  await ap.screenshot({ path: "test-results/water-040.png" });
  await ap.click("#night");
  await ap.waitForTimeout(500);
  await ap.screenshot({ path: "test-results/water-night-040.png" });
  await ap.click("#night");
  await ap.waitForFunction(
    () => document.documentElement.dataset.offline === "ready",
    {},
    { timeout: 60000 },
  );
  await ap.waitForTimeout(800);
  await aqu.setOffline(true);
  await ap.reload();
  await ready(ap);
  assert.equal((await ast()).living.ponds, 1);
  assert.equal((await ast()).living.fish, 1);
  assert.equal((await ast()).living.sand, drawn);
  assert.deepEqual(aquErrors, []);
  await aqu.close();
  console.log(
    "PASS: startup, terrain tools, eight material weights, undo/redo, camera toggle, fixed placement, night, migration, offline reload. Desktop Chromium software rendering only; no iPhone FPS claim.",
  );
} finally {
  await browser?.close();
  server.kill();
}
