const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
const path = require("node:path");

async function main() {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_BINARY ? {executablePath: process.env.CHROMIUM_BINARY} : {}),
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({viewport: {width: 1400, height: 1000}});
    const button = name => page.getByRole("button", {name, exact: true});
    const text = name => page.getByRole("textbox", {name, exact: true});
    await page.goto(process.env.SB_URL);
    await page.locator("input[name=username]").fill("probe");
    await page.locator("input[name=password]").fill("fictional-local-probe-4321");
    await button("Sign in").click();
    await button("Open database setup").click({timeout: 25000});
    await text("Database name").fill("試験 DB");
    await text("Database ID").fill("demo");
    await text("Column 1 label").fill("優先度");
    await text("Column 1 key").fill("col_priority");
    await page.getByRole("combobox", {name: "Column 1 type", exact: true}).selectOption("number");
    await text("Column 3 label").fill("Due");
    await text("Column 3 key").fill("col_due");
    await text("Column 5 label").fill("Related");
    await text("Column 5 key").fill("col_related");
    await page.getByRole("combobox", {name: "Column 5 target database", exact: true}).selectOption("$self");
    await button("Create database").click();
    await button("Calendar").waitFor({timeout: 25000});
    await button("Add record").click();
    await page.locator("input").filter({visible: true}).last().fill("Fictional record");
    await page.keyboard.press("Enter");
    await button("Calendar").click();
    await button("Week").waitFor({timeout: 12000});
    await button("Table").click();
    await page.getByText("優先度", {exact: true}).first().waitFor({timeout: 12000});
    const base = process.env.SB_SPACE;
    const hub = await fs.readFile(path.join(base, "Databases/demo.md"), "utf8");
    assert.match(hub, /label: 優先度\s+kind: number/);
    assert.match(hub, /kind: relation\s+target: notion-db\/demo\s+multiple: false/);
    const record = await fs.readFile(path.join(base, "Databases/demo/Records/Fictional record.md"), "utf8");
    assert.match(record, /notion-db\/demo/);
    await assert.rejects(fs.stat(path.join(base, "Library/Keitinn/Notion DB Generated")), {code: "ENOENT"});
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByText("優先度", {exact: true}).first().waitFor({timeout: 25000});
    await button("Fictional record").first().waitFor({timeout: 12000});
    console.log("PASS: reload discovered hub data without generated Library code.");
    console.log("PASS: no-Lua creation, Unicode schema, self relation, first record, and Calendar → Table tabs.");
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
