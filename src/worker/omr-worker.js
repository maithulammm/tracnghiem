import { frameSource } from "./frame.js";
import { recognizeAdaptive, rgbaToGray } from "./decoder.js";

self.onmessage = (e) => {
  try {
    let rgba = (frameSource.rgba = new Uint8ClampedArray(e.data.rgba)),
      gray = rgbaToGray(rgba),
      result = recognizeAdaptive(gray, {
        fast: !!e.data.fast,
        paper: e.data.paper,
        modeHint: e.data.modeHint || 0,
        nI: e.data.nI ?? 12,
        nII: e.data.nII ?? 3,
        nIII: e.data.nIII ?? 4,
        progress: (message) => self.postMessage({ type: "progress", message }),
      });
    delete result.debug;
    delete result.decisions;
    self.postMessage({ type: "done", result });
  } catch (e) {
    self.postMessage({ type: "error", message: e.message || String(e) });
  } finally {
    frameSource.rgba = null;
  }
};
