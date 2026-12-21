const defaults = {
  nI: 12,
  nII: 3,
  nIII: 4,
  choicePoints: 25,
  shortPoints: 25,
  levels: [0, 10, 25, 50, 100],
  enabled: true,
};
const subjects = { combined: "Lịch sử và Địa lí", geography: "Địa lí", history: "Lịch sử" };
const EXAMS = Object.freeze(
  Object.fromEntries(
    [
      ["combined", ["6", "7", "8", "9"], "", {}],
      ["geography", ["10", "11"], "dl", { nII: 2, shortPoints: 50 }],
      ["history", ["10", "11"], "ls", { nII: 4, nIII: 0, shortPoints: 0 }],
    ].flatMap(([subjectId, years, prefix, extra]) =>
      years.map((grade) => [
        prefix + grade,
        {
          ...defaults,
          ...extra,
          subjectId,
          grade,
          subject: subjects[subjectId],
          label: subjects[subjectId] + " " + grade,
          branch: prefix ? "thpt" : "thcs",
        },
      ]),
    ),
  ),
);
let current = EXAMS;
export function setProfiles(profiles) {
  current = profiles;
}
export function profiles() {
  return current;
}
const profile = (g = "6") =>
  Object.hasOwn(current, g) ? current[g] : Object.hasOwn(EXAMS, g) ? EXAMS[g] : EXAMS["6"];
const partMax = (g = "6") => {
  const p = profile(g);
  return [p.nI * p.choicePoints, p.nII * p.levels[4], p.nIII * p.shortPoints].map((n) => n / 100);
};
export function scale(g) {
  return Number(
    partMax(g)
      .reduce((sum, n) => sum + n, 0)
      .toFixed(2),
  )
    .toString()
    .replace(".", ",");
}
const blank = (g = "6") => emptyAnswers(profile(g));
export const emptyAnswers = (cfg) => ({
  i: Array(cfg.nI).fill(""),
  ii: Array(cfg.nII * 4).fill(""),
  iii: Array(cfg.nIII).fill(""),
});
const gridII = (j) => (j >= 2 && j <= 4) || j === 9 || j >= 12;
const iiQuestion = (j) => (j === 9 ? 3 : j >= 12 ? j - 8 : j - 2);
const iiGrid = (q) => (q === 3 ? 9 : q >= 4 ? q + 8 : 2 + q);
const grades = Object.keys(EXAMS),
  slots = ["0", "1", "2"];
export {
  defaults,
  subjects,
  profile,
  EXAMS,
  slots,
  iiGrid,
  gridII,
  iiQuestion,
  blank,
  grades,
  partMax,
};
export const iiiGrid = (q) => (q < 4 ? q + 5 : q + 6);
export const iiiQuestion = (j) => (j < 9 ? j - 5 : j - 6);
export function activeGrid(j, nII, nIII, nI = 12) {
  return j < 2 ? j * 10 < nI : gridII(j) ? iiQuestion(j) < nII : iiiQuestion(j) < nIII;
}
