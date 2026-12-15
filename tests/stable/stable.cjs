const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

async function snapshot(root, dir = root, files = {}) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const name = path.join(dir, entry.name);
    if (entry.isDirectory()) await snapshot(root, name, files);
    if (entry.isFile()) files[path.relative(root, name)] = createHash("sha256").update(await fs.readFile(name)).digest("hex");
  }
  return files;
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ timezoneId: "UTC" });
    const button = name => page.getByRole("button", { name, exact: true });
    await page.goto(process.env.SB_ACCEPTANCE_URL);
    await page.locator("input[name=username]").fill(process.env.SB_ACCEPTANCE_USER);
    await page.locator("input[name=password]").fill(process.env.SB_ACCEPTANCE_PASSWORD);
    await button("Sign in").click();
    await page.getByText("Fictional Studio Projects", { exact: true }).click({ timeout: 25000 });
    const tabs = page.getByRole("navigation", { name: "Database views" });
    const gallery = () => page.locator(".notion-db-gallery");
    const banner = page.getByText("Edge版が必要です", { exact: false });
    await tabs.getByRole("button", { name: "Gallery", exact: true }).click({ timeout: 25000 });
    await gallery().getByRole("button", { name: "Orchid Atlas", exact: true }).waitFor();
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll(".notion-db-gallery img")];
      return images.length === 3 && images.every(image => image.complete && image.naturalWidth > 0);
    });
    console.log("PASS 3.0.1 Gallery: all three legacy records and local cover elements rendered");
    const files = await snapshot(process.env.SB_SPACE);
    for (const view of ["Table", "Board", "Calendar"]) {
      await tabs.getByRole("button", { name: view, exact: true }).click();
      await banner.waitFor();
      assert.deepEqual(await snapshot(process.env.SB_SPACE), files);
      console.log(`PASS 3.0.1 ${view}: Edge版が必要です; complete Space snapshot unchanged`);
      await tabs.getByRole("button", { name: "Gallery", exact: true }).click();
      await gallery().waitFor();
    }
    await page.goto(process.env.SB_ACCEPTANCE_URL);
    await button("Open database setup").click({ timeout: 25000 });
    const unchanged = await snapshot(process.env.SB_SPACE);
    await page.exposeFunction("assertStableFirstWriteReachedDisk", async () => {
      const file = path.join(process.env.SB_SPACE, "Databases/stable-check.md");
      for (let i = 0; i < 60; i++) {
        if (await fs.access(file).then(() => true, () => false)) return;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      throw new Error("First write never reached server disk");
    });
    await page.evaluate(() => {
      const space = client.space;
      const write = space.writePage;
      window.restoreStableTestWrite = () => { space.writePage = write; };
      space.writePage = async function (name, ...args) {
        if (name === "Databases/stable-check/Views/Board") {
          await window.assertStableFirstWriteReachedDisk();
          throw new Error("Injected stable write failure");
        }
        return write.call(this, name, ...args);
      };
    });
    await page.getByRole("textbox", { name: "Database name", exact: true }).fill("Stable test database");
    await page.getByRole("textbox", { name: "Database ID", exact: true }).fill("stable-check");
    await page.getByRole("textbox", { name: "Column 1 label", exact: true }).fill("Title");
    await button("Create database").click();
    await page.getByText(/Injected stable write failure/).waitFor({ timeout: 15000 });
    await page.evaluate(() => window.restoreStableTestWrite());
    let current;
    for (let i = 0; i < 75; i++) {
      current = await snapshot(process.env.SB_SPACE);
      if (Object.keys(current).length === Object.keys(unchanged).length) break;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.deepEqual(current, unchanged);
    console.log("PASS 3.0.1 Create: injected second-write failure left the full Space unchanged");
    await button("Create database").click();
    await page.waitForURL(url => decodeURIComponent(url.href).includes("Databases/stable-check"));
    await banner.waitFor();
    const hub = await fs.readFile(path.join(process.env.SB_SPACE, "Databases/stable-check.md"), "utf8");
    assert.match(hub, /notion-db\/stable-check/);
    const afterCreate = await snapshot(process.env.SB_SPACE);
    assert.deepEqual(Object.keys(afterCreate).filter(name => !(name in unchanged)).sort(), [
      "Databases/stable-check.md",
      "Databases/stable-check/Views/Board.md",
      "Databases/stable-check/Views/Calendar.md",
      "Databases/stable-check/Views/Gallery.md",
    ]);
    assert.deepEqual(Object.fromEntries(Object.keys(unchanged).map(key => [key, afterCreate[key]])), unchanged);
    await assert.rejects(fs.access(path.join(process.env.SB_SPACE, "Library/Keitinn/Notion DB Generated/stable-check.md")), { code: "ENOENT" });
    await page.reload();
    await tabs.getByRole("button", { name: "Gallery", exact: true }).click({ timeout: 25000 });
    await page.getByText("No records yet.", { exact: true }).waitFor();
    console.log("PASS 3.0.1 Create: data-only hub and view pages saved; empty gallery loads after reload");
    await page.goto(process.env.SB_ACCEPTANCE_URL);
    await button("Open database setup").click({ timeout: 25000 });
    await page.getByRole("textbox", { name: "Database name", exact: true }).fill("Unacknowledged fixture");
    await page.getByRole("textbox", { name: "Database ID", exact: true }).fill("stable-unack");
    await page.getByRole("textbox", { name: "Column 1 label", exact: true }).fill("Title");
    const acknowledged = await snapshot(process.env.SB_SPACE);
    await page.evaluate(() => {
      const space = client.space;
      const write = space.writePage;
      space.writePage = async function (name, ...args) {
        const result = await write.call(this, name, ...args);
        if (name === "Databases/stable-unack") throw new Error("Injected lost acknowledgement");
        return result;
      };
    });
    await button("Create database").click();
    await page.getByText(/Injected lost acknowledgement.*could not roll back: Databases\/stable-unack/).waitFor({ timeout: 15000 });
    const unresolved = await snapshot(process.env.SB_SPACE);
    assert.deepEqual(Object.keys(unresolved).filter(name => !(name in acknowledged)), ["Databases/stable-unack.md"]);
    assert.deepEqual(Object.fromEntries(Object.keys(acknowledged).map(key => [key, unresolved[key]])), acknowledged);
    console.log("PASS 3.0.1 Create: lost acknowledgement listed the retained hub; no other files changed");

  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
