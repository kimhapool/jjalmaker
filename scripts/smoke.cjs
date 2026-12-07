// Run against the development app or pass the installed EXE as the first argument.
const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const os = require("node:os");
const fs = require("node:fs/promises");
const path = require("node:path");

async function run() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "jjalmaker-smoke-"));
  const installed = process.argv[2];
  const root = path.resolve(__dirname, "..");
  const app = await _electron.launch({
    executablePath: installed || require("electron"),
    args: [...(installed ? [] : [root]), "--user-data-dir=" + profile],
  });
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(
      () => document.querySelector("#art")?.width === 850,
    );
    assert.equal(await page.locator(".card").count(), 32);
    const count = await page.evaluate(async () => {
      const { frames } = await import("./catalog.js");
      const d = await import("./drawing.js");
      for (const f of frames) {
        const rows = d.fresh(f);
        const empty = await d.makeCanvas(f, rows);
        const original = new Image();
        original.src = d.asset(f.id, "original");
        await original.decode();
        rows.forEach((a, i) => (a.text = f.slots[i].text));
        const rendered = await d.makeCanvas(f, rows);
        const ctx = rendered.getContext("2d");
        const px = () => ctx.getImageData(0, 0, f.w, f.h).data;
        const before = px();
        ctx.drawImage(original, 0, 0);
        if (px().some((v, i) => v !== before[i]))
          throw Error("원문 복원 실패 " + f.id);
        const images = await d.loadFrame(f);
        ctx.drawImage(images.base, 0, 0);
        f.slots.forEach((slot, i) =>
          ctx.drawImage(images.inks[i], ...slot.patch),
        );
        if (px().some((v, i) => v !== before[i]))
          throw Error("문구 조각 복원 실패 " + f.id);
        const blank = empty.toDataURL();
        rows.forEach((a) => (a.text = ""));
        for (const [i, row] of rows.entries()) {
          row.text = "바꾼 문구";
          d.paint(rendered, f, rows, images);
          if (rendered.toDataURL() === blank)
            throw Error("문구 편집 실패 " + f.id + "/" + i);
          row.text = "";
        }
      }
      return frames.length;
    });
    assert.equal(count, 33);
    await page.locator("#search").fill("요~이");
    await page.locator(".card").click();
    await page.locator("#fields textarea").fill("야~호!");
    await page.reload();
    await page.waitForFunction(
      () => document.querySelector("#fields textarea")?.value === "야~호!",
    );
    console.log(
      "32개 템플릿과 33컷의 원본 픽셀 일치, 새 문구 렌더링 및 재시작 복원 확인",
    );
  } finally {
    await app.close();
    await fs.rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 200,
    });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
