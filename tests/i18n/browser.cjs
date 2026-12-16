// End-to-end localization and byte-level compatibility tests against a real SilverBullet server.
// Each run creates fresh synthetic Spaces; no credentials or network access are needed.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs/promises");
const { join, resolve, relative } = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { tmpdir } = require("node:os");
const { setTimeout: pause } = require("node:timers/promises");
const assert = require("node:assert/strict");
const { SB_BIN, CHROMIUM, SB_SCREENSHOTS, UPSTREAM } = process.env;
if (!SB_BIN) throw Error("Set SB_BIN to the SilverBullet binary");
const root = resolve(__dirname, "../..");
const out = SB_SCREENSHOTS || join(root, "docs/screenshots/i18n");
const pass = (name) => console.log("PASS", name);
async function waitFor(fn) {
  for (let i = 0; i < 125; i++) {
    if (await fn()) return;
    await pause(120);
  }
  throw Error("Timed out waiting for: " + fn.toString().slice(0, 200));
}
async function snapshot(space) {
  const files = await fs.readdir(space, {
    recursive: true,
    withFileTypes: true,
  });
  return Object.fromEntries(
    await Promise.all(
      files
        .filter((f) => f.isFile() && f.name.endsWith(".md"))
        .map(async (f) => {
          const path = join(f.parentPath, f.name);
          return [
            relative(space, path),
            (await fs.readFile(path)).toString("base64"),
          ];
        }),
    ),
  );
}
function zip() {
  return execFileSync("python3", [
    "-c",
    `import io,sys,zipfile
buf=io.BytesIO()
with zipfile.ZipFile(buf,'w') as z:
 z.writestr('Studio.csv','Title,Delete,Date\\nTable,240,2026-12-16\\n')
 z.writestr('Save.md','# Table\\n\\nCalendar and Gallery')
sys.stdout.buffer.write(buf.getvalue())`,
  ]);
}
async function scenario(browser, lang) {
  const ja = lang === "ja",
    auto = lang === "auto";
  const t = (en, jp) => (ja ? jp : en);
  const fixture = await fs.mkdtemp(join(tmpdir(), "db-locale-"));
  const space = join(fixture, "space"),
    data = join(fixture, "data");
  const port = 30000 + Math.floor(Math.random() * 24000);
  const base = "http://127.0.0.1:" + port;
  const username = "studio-editor",
    password = randomUUID();
  await fs.cp(join(root, "examples/space"), space, { recursive: true });
  await fs.cp(join(root, "Library"), join(space, "Library"), {
    recursive: true,
  });
  await fs.appendFile(
    join(space, "index.md"),
    '\n${"Indexed: "..tostring(#query[[from p = index.pages("notion-db/fictional-studio")]])}\n',
  );
  if (!auto)
    await fs.writeFile(
      join(space, "Library/Config.md"),
      '\x60\x60\x60space-lua\nconfig.set("notionDB.language", "' +
        lang +
        '")\n\x60\x60\x60\n',
    );
  const hub = join(space, "Databases/fictional-studio.md");
  const before = await snapshot(space);
  execFileSync(
    SB_BIN,
    [
      "setup",
      "--admin",
      username + ":" + password,
      "--space",
      "Studio",
      "--space-folder",
      space,
      data,
    ],
    { stdio: "ignore" },
  );
  const proc = spawn(
    SB_BIN,
    ["--hostname", "127.0.0.1", "--port", String(port), data],
    {
      env: {
        ...process.env,
        SB_UPDATE_CHECK: "0",
        SB_DISABLE_SERVICE_WORKER: "1",
      },
      stdio: "ignore",
    },
  );
  const page = await browser.newPage({
    locale: ja ? "en-US" : "ja-JP",
    timezoneId: "UTC",
    viewport: { width: 1440, height: 990 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  // Space Lua catches script initialization failures and logs them, without pageerror.
  page.on("console", (msg) => {
    const text = msg.text();
    if (
      text.includes("Error evaluating script") &&
      text.includes("Library/Keitinn/Notion DB")
    ) {
      errors.push(text.slice(0, 350));
    }
  });
  const loc = (sel) => page.locator(sel);
  const exact = (name) => page.getByText(name, { exact: true }).first();
  const btn = (name, parent = page) =>
    parent.getByRole("button", { name, exact: true });
  const tabs = loc(".notion-db-tabs").first();
  const tab = (name) => btn(name, tabs);
  const toggle = loc("#sb-ja-language");
  const grid = loc(".notion-db-table-grid");
  const command = async (name) => {
    await page.keyboard.press("Control+Slash");
    const nav = loc(".sb-nav-root:visible");
    await nav.locator(".sb-nav-input:visible").first().fill(name);
    await nav.getByText(name, { exact: true }).first().click();
  };
  const shot = async (name) => {
    await page.mouse.move(5, 5);
    await page.evaluate(() => document.fonts.ready);
    await pause(220);
    await page.screenshot({
      path: join(out, lang + "-" + name + ".png"),
      animations: "disabled",
    });
  };
  const enter = async (value) => {
    const input = loc(".sb-prompt-input:visible");
    await input.fill(value);
    await input.press("Enter");
  };
  const action = async (label, capture = false, prompt = true) => {
    const item = tabs.getByRole("menuitem", { name: label, exact: true });
    // A fresh index or frontmatter change can replace the menu during a click.
    for (let i = 0; i < 4; i++) {
      if (!(await item.isVisible()))
        await tab(t("View actions", "ビューの操作")).click();
      if (capture) await shot("menu");
      try {
        await item.click({ timeout: 1600 });
        break;
      } catch (e) {
        if (i === 3 || !e.message.includes("detached from the DOM")) throw e;
      }
    }
    if (prompt) await loc(".sb-prompt-input").waitFor();
  };
  const open = async () => {
    await page.goto(base + "/index");
    await exact("Indexed: 3").waitFor({ timeout: 30000 });
    await exact("Fictional Studio Projects").click();
  };
  try {
    page.setDefaultTimeout(11000);
    await waitFor(() =>
      fetch(base)
        .then(() => true)
        .catch(() => false),
    );
    await page.clock.setFixedTime(new Date("2026-12-15T12:00:00Z"));
    if (!UPSTREAM)
      await page.addInitScript(
        (value) => localStorage.setItem("silverbullet.ui.language", value),
        auto ? "ja" : lang,
      );
    assert(
      (
        await page.request.post(base + "/.dashboard/api/login", {
          data: { username, password },
        })
      ).ok(),
    );
    await open();
    await grid.getByText("Orchid Atlas", { exact: true }).first().waitFor();
    if (auto) {
      await tab("表").waitFor();
      await toggle.click();
      await tab("Table").waitFor();
      await toggle.click();
      await tab("表").waitFor();
      await pause(500);
      assert.deepEqual(await snapshot(space), before);
      await command("Notion DB: Import ZIP");
      await loc("iframe:visible")
        .first()
        .contentFrame()
        .getByLabel("ZIP ファイル", { exact: true })
        .waitFor();
      assert.deepEqual(errors, []);
      pass(
        "auto: ja → en → ja including Japanese ZIP panel; every existing Markdown file unchanged",
      );
      return;
    }
    await tab(t("Table", "表")).waitFor();
    if (!UPSTREAM) {
      await toggle.click();
      await pause(400);
      await tab(t("Table", "表")).waitFor();
      await toggle.click();
    }
    await grid
      .getByRole("button", { name: t("Add a row", "行を追加"), exact: true })
      .waitFor();
    await grid.getByText("Status", { exact: true }).first().waitFor();
    await shot("table");
    await action(t("View settings", "ビュー設定"), true);
    await exact(
      t(
        "View settings [kind, filter, remove-filter, sort, remove-sort, columns, group, date, width]",
        "ビュー設定 [種類, フィルター, フィルター解除, 並び替え, 並び替え解除, 表示列, グループ列, 日付列, 列幅]",
      ),
    ).waitFor();
    await shot("settings");
    await page.keyboard.press("Escape");
    await action(t("Columns and templates", "列とテンプレート"), false, false);
    await exact(t("Record templates", "レコードテンプレート")).waitFor();
    await exact(t("Automatic columns", "自動列")).click();
    await exact(t("Enable Created by", "有効にする：作成者")).waitFor();
    await shot("columns");
    await page.keyboard.press("Escape");
    await tab(t("Board", "ボード")).click();
    await loc(".sb-board")
      .getByText("Orchid Atlas", { exact: true })
      .first()
      .waitFor();
    await loc(".sb-board")
      .getByText("Planned", { exact: true })
      .first()
      .waitFor();
    await shot("board");
    await tab(t("Calendar", "カレンダー")).click();
    await btn(t("Week", "週")).waitFor();
    await btn(t("Today", "今日")).waitFor();
    await loc('.sb-cal-day[data-date="2026-12-14"] .sb-cal-pill')
      .first()
      .waitFor();
    await page.setViewportSize({ width: 1440, height: 1390 });
    await shot("calendar-month");
    await btn(t("Week", "週")).click();
    await loc(".sb-cal-week")
      .getByText("Orchid Atlas", { exact: true })
      .first()
      .waitFor();
    await page.setViewportSize({ width: 1440, height: 990 });
    await shot("calendar-week");
    await tab(t("Gallery", "ギャラリー")).click();
    await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll(".notion-db-gallery img")];
      return (
        imgs.length === 3 && imgs.every((i) => i.complete && i.naturalWidth > 0)
      );
    });
    await shot("gallery");
    await command("Notion DB: Create database");
    const form = loc(".notion-db-form");
    await form
      .getByLabel(t("Database name", "データベース名"), { exact: true })
      .waitFor();
    const types = form.locator("select").first();
    const values = await types
      .locator("option")
      .evaluateAll((nodes) => nodes.map((n) => n.value));
    for (const value of [
      "text",
      "number",
      "select",
      "date",
      "person",
      "relation",
    ])
      assert(values.includes(value));
    assert.equal(
      await types.locator('option[value="person"]').innerText(),
      t("Person", "人物"),
    );
    await shot("create");
    await page.keyboard.press("Escape");
    await command("Notion DB: Import ZIP");
    const frame = loc("iframe:visible").first().contentFrame();
    const input = frame.getByLabel(t("ZIP file", "ZIP ファイル"), {
      exact: true,
    });
    await input.setInputFiles({
      name: "Studio.zip",
      mimeType: "application/zip",
      buffer: zip(),
    });
    await frame
      .getByRole("status")
      .filter({
        hasText: t("Nothing has been written.", "まだ書き込んでいません。"),
      })
      .waitFor();
    const select = frame
      .locator("label")
      .filter({ hasText: "Studio / Delete" })
      .locator("select");
    assert.equal(await select.inputValue(), "number");
    assert.equal(
      await select.locator("option:checked").innerText(),
      t("number", "数値"),
    );
    await shot("zip");
    // Some Edge builds expose only a short scrolling area inside the modal.
    const apply = frame.getByRole("button", {
      name: t("Import these files", "取り込む"),
      exact: true,
    });
    await apply.scrollIntoViewIfNeeded();
    await shot("zip-controls");
    await pause(350);
    assert.deepEqual(await snapshot(space), before);
    pass(
      lang +
        ": tabs, menu, settings, all views, English command search, create form, ZIP preview; no Markdown writes",
    );
    await apply.click();
    await frame
      .getByRole("status")
      .filter({ hasText: t("Imported", "取り込みました") })
      .waitFor();
    const diff = async () => {
      const files = await snapshot(space);
      return Object.fromEntries(
        Object.entries(files).filter(([key]) => !Object.hasOwn(before, key)),
      );
    };
    await waitFor(async () => Object.keys(await diff()).length === 6);
    const imported = await diff();
    assert(
      Object.values(imported).some((raw) =>
        Buffer.from(raw, "base64").toString().includes("Calendar and Gallery"),
      ),
    );
    await page.keyboard.press("Escape");
    await open();
    await tab(t("Table", "表")).click();
    await grid.waitFor();
    await action(t("Add view", "ビューを追加"));
    await enter("Delete");
    await pause(300);
    await enter(t("table", "表"));
    await tab("Delete").waitFor();
    await waitFor(async () =>
      (await fs.readFile(hub, "utf8")).includes("name: Delete"),
    );
    await tab("Delete").click();
    await tabs
      .locator('button[aria-current="page"]')
      .filter({ hasText: "Delete" })
      .waitFor();
    await pause(850);
    await action(t("View settings", "ビュー設定"));
    await enter(t("filter", "フィルター"));
    await pause(300);
    await enter("displayName");
    await pause(300);
    await enter(t("contains", "含む"));
    await pause(300);
    await enter("Orchid");
    await waitFor(async () =>
      (await fs.readFile(hub, "utf8")).includes("op: contains"),
    );
    const text = await fs.readFile(hub, "utf8");
    assert.match(text, /name: Delete/);
    assert.match(text, /kind: table/);
    assert.match(text, /value: Orchid/);
    await page.reload();
    await tab("Table").waitFor();
    await tab("Delete").waitFor();
    assert.deepEqual(errors, []);
    pass(
      lang +
        ": saved name Delete and literal Table preserved, kind=table, op=contains",
    );
    const views = await page.evaluate(
      async (raw) =>
        (
          await client.clientSystem.localSyscall("yaml.parse", [
            raw.split("---")[1],
          ])
        ).dbViews,
      text,
    );
    assert(
      Array.isArray(views) &&
        views.some(
          (view) =>
            view.name === "Delete" &&
            view.kind === "table" &&
            view.filters.some(
              (f) => f.op === "contains" && f.value === "Orchid",
            ),
        ),
    );
    return { imported, views };
  } catch (err) {
    console.error(
      "Failure in",
      lang,
      (await loc("body").innerText()).slice(0, 1150),
      errors,
    );
    throw err;
  } finally {
    await page.close();
    proc.kill();
    await fs.rm(fixture, { recursive: true, force: true });
  }
}
(async () => {
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROMIUM });
  try {
    const en = await scenario(browser, "en");
    const ja = await scenario(browser, "ja");
    // YAML object ordering is not significant. Compare the typed view contents.
    assert.deepEqual(en, ja);
    pass(
      "same saved view data and byte-identical imported files in both languages",
    );
    if (!UPSTREAM) await scenario(browser, "auto");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
