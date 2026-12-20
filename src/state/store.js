import { hist, safeJSON } from "../utils/storage.js";

const saved = safeJSON(hist, []);
const state = {
  exam: "6",
  bank: {},
  cloud: {},
  cloudFresh: false,
  syncBusy: false,
  freshness: { thcs: false, thpt: false },
  records: Array.isArray(saved) ? saved : [],
  last: null,
  recognized: null,
  reviewPending: false,
  teacherReviewed: false,
  originalSource: null,
  latestFrame: null,
  scanGeneration: 0,
  workerJob: null,
  learnEnabled: false,
};

export { state };
