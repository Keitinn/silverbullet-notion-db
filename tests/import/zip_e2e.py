import os
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
base=os.environ["SB_IMPORT_URL"]
disk=Path(os.environ["SB_IMPORT_SPACE"])
buf=BytesIO()
with ZipFile(buf,"w") as z:
  z.writestr("Projects.csv","Title,Amount,Empty choice\nAurora,25,\n")
  z.writestr("Notes.md","# Fiction only\n\nThis is ordinary Markdown.\n")
with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"))
  page=browser.new_page()
  login=page.request.post(base+"/.dashboard/api/login",data=dict(username=os.environ["SB_IMPORT_USER"],password=os.environ["SB_IMPORT_PASSWORD"]))
  assert login.ok,login.text()
  page.goto(base+"/")
  page.wait_for_function("!!window.client?.clientSystem")
  page.wait_for_timeout(5000)
  page.wait_for_function("""async()=>await client.clientSystem.localSyscall('view.open',['notion-db-import'])""",timeout=20000)
  for i in range(40):
    if any(f.get_by_label("ZIP file",exact=True).count() for f in page.frames): break
    page.wait_for_timeout(100)
  frame=next(f for f in page.frames if f.get_by_label("ZIP file",exact=True).count())
  file=frame.get_by_label("ZIP file",exact=True)
  status=frame.get_by_role("status")
  def select(): file.set_input_files(dict(name="fiction.zip",mimeType="application/zip",buffer=buf.getvalue()))
  select()
  expect(status).to_contain_text("Nothing has been written.")
  assert not list(disk.glob("Databases/**/*.md"))
  print("PASS production Notion ZIP: preview wrote no database files",flush=True)
  frame.locator("label").filter(has_text="Projects / Empty choice").locator("select").select_option("select")
  frame.get_by_role("button",name="Refresh preview").click()
  expect(status).to_contain_text("Select columns require 1–40 options")
  expect(frame.get_by_role("button",name="Import these files")).to_be_disabled()
  assert not list(disk.glob("Databases/**/*.md"))
  print("PASS production Notion ZIP: empty select rejected during preview; nothing written",flush=True)
  frame.get_by_role("button",name="Clear",exact=True).click()
  select()
  expect(status).to_contain_text("Nothing has been written.")
  # Tie the test to the real importer, worker, and storage path. Only the
  # second new file is fault-injected; the first write and rollback are real.
  page.evaluate("""() => {
    const primitives = client.space.spacePrimitives
    const realWrite = primitives.writeFile
    window.restoreFixtureWrite = () => { primitives.writeFile = realWrite }
    primitives.writeFile = function (name, ...args) {
      if (name === "Databases/import-1-projects.md") {
        throw new Error("Injected fixture write failure")
      }
      return realWrite.call(this, name, ...args)
    }
  }""")
  frame.get_by_role("button",name="Import these files").click()
  expect(status).to_contain_text("Injected fixture write failure",timeout=15000)
  expect(status).to_contain_text("Rolled back 1 newly created file")
  # A synced client can acknowledge rollback locally before the server
  # finishes applying the deletion; allow the normal sync to settle.
  for _ in range(75):
    if not list(disk.glob("Databases/**/*.md")): break
    page.wait_for_timeout(200)
  assert not list(disk.glob("Databases/**/*.md")), [str(p.relative_to(disk)) for p in disk.glob("Databases/**/*.md")]
  print("PASS production Notion ZIP: injected second-write failure rolled back the first file",flush=True)
  page.evaluate("() => window.restoreFixtureWrite()")
  frame.get_by_role("button",name="Clear",exact=True).click()
  select()
  expect(status).to_contain_text("Nothing has been written.")
  frame.get_by_role("button",name="Import these files").click()
  expect(status).to_contain_text("Imported",timeout=15000)
  page.wait_for_timeout(1800)
  paths=list(disk.glob("Databases/**/*.md"))
  assert any("This is ordinary Markdown." in p.read_text() for p in paths)
  assert any("Aurora" in p.read_text() and "25" in p.read_text() for p in paths)
  assert not (disk/"Library"/"Keitinn"/"Notion DB Generated").exists()
  assert 'dbTag: "notion-db/import-1-projects"' in (disk/"Databases"/"import-1-projects.md").read_text()
  print("PASS production Notion ZIP: data-only database definition; no generated Library files",flush=True)
  print(f"PASS production Notion ZIP: checked CSV row and Markdown body in {len(paths)} written DB pages",flush=True)
  snapshot={p:p.read_bytes() for p in paths}
  frame.get_by_role("button",name="Clear",exact=True).click()
  select()
  expect(status).to_contain_text("Destination already exists")
  assert all(p.read_bytes()==v for p,v in snapshot.items())
  print("PASS production Notion ZIP: replay detected existing destination and retained original bytes",flush=True)
