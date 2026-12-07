const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  dialog,
  clipboard,
  ClipboardItem,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");
const entry = path.join(__dirname, "app", "index.html");
const pageUrl = pathToFileURL(entry).href;
app.setName("짤메이커");
app.setAppUserModelId("io.github.kimhapool.jjalmaker");

function createWindow() {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1320,
    height: 830,
    minWidth: 900,
    minHeight: 590,
    show: false,
    backgroundColor: "#181a1d",
    icon: path.join(__dirname, "app/assets/icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#17191a", symbolColor: "#e1e5df", height: 40 },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, reply) =>
    reply(false),
  );
  win.once("ready-to-show", () => win.show());
  win.loadFile(entry);
}
function validated(event, bytes, format) {
  if (
    event.senderFrame?.url !== pageUrl ||
    !(bytes instanceof Uint8Array) ||
    bytes.length > 64 * 1024 * 1024
  )
    throw Error("이미지 데이터를 확인해 주세요.");
  const buf = Buffer.from(bytes);
  const ok =
    format === "png"
      ? buf
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : format === "gif" && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString());
  if (!ok) throw Error("지원하지 않는 이미지 형식입니다.");
  return buf;
}
ipcMain.handle("save-image", async (event, { bytes, format, name }) => {
  const data = validated(event, bytes, format);
  const safeName =
    String(name)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
      .slice(0, 80) || "짤";
  const dest = await dialog.showSaveDialog(
    BrowserWindow.fromWebContents(event.sender),
    {
      title: "짤 내보내기",
      defaultPath: path.join(app.getPath("pictures"), safeName + "." + format),
      filters: [
        { name: format.toUpperCase() + " 이미지", extensions: [format] },
      ],
    },
  );
  if (dest.canceled || !dest.filePath) return false;
  const temp = path.join(
    path.dirname(dest.filePath),
    ".jjalmaker-" + randomUUID() + ".tmp",
  );
  try {
    await fs.writeFile(temp, data, { flag: "wx" });
    await fs.rename(temp, dest.filePath);
  } finally {
    await fs.rm(temp, { force: true }).catch(() => {});
  }
  return true;
});
ipcMain.handle("copy-image", (event, bytes) => {
  const png = validated(event, bytes, "png");
  return clipboard.write([
    new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) }),
  ]);
});
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on("window-all-closed", () => app.quit());
}
