import {
  GIFEncoder,
  quantize,
  applyPalette,
} from "../node_modules/gifenc/dist/gifenc.esm.js";
self.onmessage = ({ data }) => {
  try {
    const gif = GIFEncoder();
    for (const { pixels, w, h } of data.frames) {
      const palette = quantize(pixels, 256);
      gif.writeFrame(applyPalette(pixels, palette), w, h, {
        palette,
        delay: data.delay,
        repeat: 0,
      });
    }
    gif.finish();
    const bytes = gif.bytes();
    self.postMessage({ bytes }, [bytes.buffer]);
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
