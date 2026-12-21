import { createExercises } from "./components/ExerciseDialog.js";
import { createSync } from "./services/sync.js";
import { createExamPicker } from "./components/ExamPicker.js";
import { createBankDialog } from "./components/BankDialog.js";
import { createResultPanel } from "./components/ResultPanel.js";
import { createReviewDialog } from "./components/ReviewDialog.js";
import { createScanPanel } from "./components/ScanPanel.js";
import { createCameraScanner } from "./components/CameraScanner.js";
import { createLearnDialog } from "./components/LearnDialog.js";
import { createLabelDialog } from "./components/LabelDialog.js";
import { disposeWorker } from "./services/omr-client.js";
import { $ } from "./utils/dom.js";

// Build all controllers before mounting listeners that can call another controller.
const app = {};
app.exam = createExamPicker(app);
app.keys = createSync(app);
app.admin = createBankDialog(app);
app.results = createResultPanel(app);
app.review = createReviewDialog(app);
app.scan = createScanPanel(app);
app.camera = createCameraScanner(app);
app.learn = createLearnDialog();
app.labels = createLabelDialog(app);
app.exercises = createExercises(app);
for (const component of Object.values(app)) component.mount();
window.addEventListener("pagehide", () => {
  app.camera.stopCamera({ preserveStill: true });
  disposeWorker();
});
app.keys.refreshCloud();
setInterval(() => {
  if (!document.hidden && !$("bankDialog").open && !app.camera.cameraPanelOpen())
    app.keys.refreshCloud();
}, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("bankDialog").open && !app.camera.cameraPanelOpen())
    app.keys.refreshCloud();
});
