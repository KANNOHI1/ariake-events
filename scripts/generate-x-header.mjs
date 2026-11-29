// X アカウント用画像の生成スクリプト（必要になったときだけ手動で実行する）。
// Playwright を使うが、このリポジトリの常設の依存には含めていない。実行するときは:
//   pnpm add -w -D playwright && pnpm exec playwright install chromium
//   node scripts/generate-x-header.mjs
//   pnpm remove -w playwright
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error("Playwright が見つかりません。このファイル冒頭の手順でインストールしてから実行してください。");
  process.exit(1);
}

const templatePath = path.join(__dirname, "x-header-template.html");
const outputPath = path.join(__dirname, "..", "packages", "web", "public", "x-header.png");

const main = async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1500, height: 500 },
    deviceScaleFactor: 1.5,
  });
  const page = await context.newPage();
  await page.goto(pathToFileURL(templatePath).href);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  await page.screenshot({ path: outputPath, type: "png", omitBackground: false });
  await browser.close();
  console.log(`Generated: ${outputPath}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
