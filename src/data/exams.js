const EXAMS = Object.freeze(
  Object.fromEntries([
    ...["6", "7", "8", "9"].map((g) => [
      g,
      {
        label: "LS&ĐL " + g,
        subject: "Lịch sử và Địa lí",
        grade: g,
        nII: 3,
        nIII: 4,
        shortPoints: 25,
        branch: "thcs",
      },
    ]),
    ...["10", "11"].map((g) => [
      "dl" + g,
      {
        label: "Địa lí " + g,
        subject: "Địa lí",
        grade: g,
        nII: 2,
        nIII: 4,
        shortPoints: 50,
        branch: "thpt",
      },
    ]),
    ...["10", "11"].map((g) => [
      "ls" + g,
      {
        label: "Lịch sử " + g,
        subject: "Lịch sử",
        grade: g,
        nII: 4,
        nIII: 0,
        shortPoints: 0,
        branch: "thpt",
      },
    ]),
  ]),
);
const profile = (g = "6") => EXAMS[g] || EXAMS["6"];
const partMax = (g = "6") => {
  let p = profile(g);
  return [3, p.nII, (p.nIII * p.shortPoints) / 100];
};
const blank = (g = "6") => ({
  i: Array(12).fill(""),
  ii: Array(profile(g).nII * 4).fill(""),
  iii: Array(profile(g).nIII).fill(""),
});
const gridII = (j) => (j >= 2 && j <= 4) || j === 9;
const iiQuestion = (j) => (j === 9 ? 3 : j - 2);
const iiGrid = (q) => (q === 3 ? 9 : 2 + q);
const grades = Object.keys(EXAMS),
  slots = ["0", "1", "2"];

export { profile, EXAMS, slots, iiGrid, gridII, iiQuestion, blank, grades, partMax };

export function activeGrid(j, nII, nIII) {
  return j < 2 || (gridII(j) ? iiQuestion(j) < nII : j - 5 < nIII);
}
