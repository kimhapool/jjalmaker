const paths = {
  search: "m20 20-4.4-4.4 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",
  undo: "m8 5-5 5 5 5 M3 10h10a7 7 0 0 1 7 7",
  redo: "m16 5 5 5-5 5 M21 10H11a7 7 0 0 0-7 7",
  copy: "M9 8h11v13H9z M5 16H3V3h12v2",
  download: "M12 3v12 m-5-5 5 5 5-5 M4 16v4h16v-4",
  frame: "M8 3H3v5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5",
  play: "m7 4 13 8-13 8z",
  stop: "M5 5h14v14H5z",
  plus: "M12 4v16 M4 12h16",
  trash: "M3 6h18 M9 6V3h6v3 M6 7l1 14h10l1-14 M10 10v7 M14 10v7",
  close: "m5 5 14 14 M19 5 5 19",
};
export function icons(parent = document) {
  for (const el of parent.querySelectorAll("[data-icon]")) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", paths[el.dataset.icon]);
    svg.append(path);
    el.replaceChildren(svg);
  }
}
