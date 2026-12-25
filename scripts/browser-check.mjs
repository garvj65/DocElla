// Drives the production build in demo mode through a real browser.
//
//   npm run build && CHROME_PATH=/path/to/chrome node scripts/browser-check.mjs [screenshot-folder]
/* global document */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";

import { chromium } from "playwright-core";

const port = 3155;
const base = `http://127.0.0.1:${String(port)}`;
const shots = process.argv[2];
const server = spawn(process.execPath, ["apps/backend/dist/server.js"], {
  env: {
    ...process.env,
    DEMO_MODE: "true",
    FRONTEND_ORIGIN: base,
    GROQ_API_KEY: "",
    LOG_LEVEL: "error",
    NODE_ENV: "production",
    PORT: String(port),
  },
  stdio: ["ignore", "inherit", "inherit"],
});

let browser;
try {
  for (let attempt = 0; ; attempt += 1) {
    const ready = await fetch(`${base}/api/health`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) break;
    assert.ok(attempt < 50, "The server did not start.");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const page = await browser.newPage({ viewport: { height: 1000, width: 1440 } });
  const problems = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  const shoot = async (name) => {
    if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
  };
  const painted = () =>
    page.waitForFunction(() => {
      const canvas = document.querySelector("canvas");
      if (!canvas) return false;
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < data.length; index += 4) {
        if (data[index + 3] === 255 && data[index] < 90) return true;
      }
      return false;
    });

  await page.goto(base);
  await page.getByText("Try a sample").waitFor();
  await shoot("start");

  await page.getByRole("button", { name: /^GST invoice/u }).click();
  await page.getByText(/shows a different value next to "Grand Total"/u).waitFor();
  await page.getByRole("button", { name: "Inspect evidence for Grand Total" }).click();
  await painted();
  await page.getByTestId("evidence-mark").waitFor();
  await shoot("wrong-total");

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: /^Two different totals/u }).click();
  await page.getByRole("button", { name: "Inspect evidence for Invoice Total" }).click();
  await painted();
  assert.equal(await page.getByTestId("evidence-mark").count(), 1);
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByText("Page 2 of 2").waitFor();
  assert.equal(await page.getByTestId("evidence-mark").count(), 1);
  await page.waitForTimeout(500);
  await shoot("two-totals");

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: /^Hindi and English bill/u }).click();
  await page.getByRole("button", { name: "Inspect evidence for कुल राशि" }).click();
  await painted();
  await shoot("hindi-bill");

  await page.setViewportSize({ height: 844, width: 390 });
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  await shoot("phone");
  assert.equal(overflow, 0, "The page scrolls sideways on a phone.");
  assert.deepEqual(problems, []);
  console.log("Browser check passed.");
} finally {
  await browser?.close();
  server.kill();
}
