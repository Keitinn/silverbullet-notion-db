#!/usr/bin/env python3
"""Optional external QA: generate an exact-size synthetic Notion ZIP and verify conversion."""
import argparse
import hashlib
import json
import random
import struct
import zipfile
import zlib
from pathlib import Path

TWO_GB = 2_000_000_000
TASK_ID = "763b960a56f94b15b6565d52d63e30d7"
PERSON_ID = "dfc86a10960b499f86fec2a18c412ee7"
TASK_URL = f"https://www.notion.so/Task-{TASK_ID}"
PERSON_URL = f"https://www.notion.so/Person-{PERSON_ID}"
DOCS = {
    "Export/Tasks.csv": (
        "Name,Points,Done,Due,Assignee\n"
        f"{TASK_URL},12,false,2026-12-15,{PERSON_URL}\n"
    ),
    "Export/People.csv": f"Name\n{PERSON_URL}\n",
    f"Export/Task {TASK_ID}.md": (
        "# Synthetic task\n\n"
        "![Verified fixture image](Assets/image-0001.png)\n"
        f"[Read profile](Person%20{PERSON_ID}.md)\n"
        "![Never request](https://example.invalid/no.png)\n"
        '\x60\x60\x60space-lua\nerror("synthetic: must not run")\n\x60\x60\x60\n'
        'Live expression: \x24{error("synthetic: must not run")}\n'
    ),
    f"Export/Person {PERSON_ID}.md": "# Synthetic profile\n",
}


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def make_png(width, height):
    rng = random.Random(645291)
    raw = b"".join(b"\0" + rng.randbytes(width * 3) for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + png_chunk(b"IDAT", zlib.compress(raw, level=0))
        + png_chunk(b"IEND", b"")
    )


def zip_overhead(name):
    # A plain seekable ZIP_STORED entry: local (30), central (46), filename twice.
    return 76 + 2 * len(name.encode("ascii"))


def generate(archive, exact_bytes):
    if exact_bytes > TWO_GB:
        raise ValueError("This fixture does not emit ZIP64; choose a size <= 2,000,000,000.")
    width, height = (2048, 1024) if exact_bytes >= 30_000_000 else (64, 64)
    image = make_png(width, height)
    image_hash = hashlib.sha256(image).hexdigest()
    base = 22 + sum(zip_overhead(name) + len(value.encode()) for name, value in DOCS.items())
    first_name = "Export/Assets/image-0001.png"
    image_size = len(image) + zip_overhead(first_name)
    count = (exact_bytes - base) // image_size
    remainder = exact_bytes - base - image_size * count
    if 0 < remainder < 12:
        # The optional ancillary chunk has 12 bytes of header/CRC overhead.
        count -= 1
        remainder += image_size
    if count < 1 or count > 9999:
        raise ValueError("Choose a larger exact size or a fixture with fewer than 10,000 images.")
    final_image = image
    if remainder:
        # Valid PNG with a deterministic private ancillary chunk before IEND.
        padding = random.Random(47471).randbytes(remainder - 12)
        final_image = image[:-12] + png_chunk(b"qaSa", padding) + image[-12:]
    image_hashes = {image_hash: count - (remainder != 0)}
    if remainder:
        image_hashes[hashlib.sha256(final_image).hexdigest()] = 1
    image_hashes = {k: v for k, v in image_hashes.items() if v}
    rules = archive.with_suffix(".rules.json")
    expected = archive.with_suffix(".expected.json")
    if any(p.exists() for p in (archive, rules, expected)):
        raise FileExistsError("Choose a fresh fixture path.")
    with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_STORED, allowZip64=False) as z:
        for i in range(1, count + 1):
            z.writestr(zipfile.ZipInfo(f"Export/Assets/image-{i:04d}.png"), final_image if i == count else image)
        for name, value in DOCS.items():
            z.writestr(zipfile.ZipInfo(name), value)
    assert archive.stat().st_size == exact_bytes
    with rules.open("x") as f:
        json.dump({"Export/Tasks.csv#4": "relation"}, f)
    with expected.open("x") as f:
        json.dump({"zipBytes": exact_bytes, "images": count, "hashes": image_hashes}, f, indent=2)
    print(f"ZIP fixture: {exact_bytes:,} bytes, {count} PNGs and {len(DOCS)} Markdown/CSV members")
    print(f"Rule override: {rules}")


def verify(archive, output):
    expected = json.loads(archive.with_suffix(".expected.json").read_text())
    assert archive.stat().st_size == expected["zipBytes"], "ZIP size changed"
    images = list((output / "Databases" / "Notion Import" / "Assets").glob("*.png"))
    assert len(images) == expected["images"], f"{len(images)} images instead of {expected['images']}"
    digests = {}
    image_bytes = 0
    for image in images:
        with image.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        digests[digest] = digests.get(digest, 0) + 1
        image_bytes += image.stat().st_size
    assert digests == expected["hashes"], "Asset bytes differ from original valid PNGs"
    pages = list((output / "Databases" / "Notion Import" / "Pages").glob("*.md"))
    assert len(pages) == 2
    task_page = next(p for p in pages if "# Synthetic task" in p.read_text())
    person_page = next(p for p in pages if "# Synthetic profile" in p.read_text())
    task_doc = task_page.read_text()
    from urllib.parse import quote
    person_uri = "/" + quote(person_page.relative_to(output).with_suffix("").as_posix(), safe="/")
    assert f"[Read profile]({person_uri})" in task_doc
    assert "![Verified fixture image](/Databases/Notion%20Import/Assets/" in task_doc
    assert "example.invalid" not in task_doc
    assert "\x60\x60\x60space-lua" not in task_doc and "\x24{error(" not in task_doc
    hubs = output / "Databases"
    tasks = next(hubs.glob("import-*-tasks.md"))
    people = next(hubs.glob("import-*-people.md"))
    task_record, = (tasks.with_suffix("") / "Records").glob("*.md")
    person_record, = (people.with_suffix("") / "Records").glob("*.md")
    task_value = task_record.read_text()
    person_path = person_record.relative_to(output).with_suffix("").as_posix()
    assert f'col_5_assignee: "[[{person_path}]]"' in task_value, "Relation output lost"
    assert f'col_2_points: 12' in task_value and f'col_3_done: false' in task_value
    assert f'col_4_due: "2026-12-15"' in task_value
    task_uri = "/" + quote(task_page.relative_to(output).with_suffix("").as_posix(), safe="/")
    assert f"[Open matching imported page]({task_uri})" in task_value
    assert '"kind":"relation"' in tasks.read_text()
    print(f"PASS {len(images)} assets match SHA-256 ({image_bytes:,} bytes), 2 records,")
    print("     typed values, verified relation, ID-linked Markdown, and inert source content.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    new = sub.add_parser("generate")
    new.add_argument("archive", type=Path)
    new.add_argument("--bytes", type=int, default=TWO_GB)
    check = sub.add_parser("verify")
    check.add_argument("archive", type=Path)
    check.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.cmd == "generate":
        generate(args.archive, args.bytes)
    else:
        verify(args.archive, args.output)


if __name__ == "__main__":
    main()
