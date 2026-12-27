import { CHECK_LINKS_NEW, SEVERITY_ERROR, SEVERITY_INFO, SEVERITY_WARNING, checkLevel } from "../../parsers/game-checks.js";

/*
  The check report of the editor: the checks of parsers/game-checks.js for the level that the page shows, and its
  texts. The loaded level decides which broken links are new.
*/
const NO_LEVEL_REPORT = Object.freeze({
  slots: Object.freeze([]),
  lines: Object.freeze([]),
  summary: "This scene has no level. The check reads a level file.",
});

const reportsByLevel = new WeakMap();

const isReportOf = (entry, map, loaded) => entry !== undefined && entry.map === map && entry.loaded === loaded;

/*
  The report of a state { map, level } of the undo history, or null without a level. The editor treats the level
  bytes as immutable, so the report of a byte array is built one time for a map.
*/
export const buildReport = ({ map, level }, loaded, tileTypes) => {
  if (level === null) {
    return null;
  }

  if (!isReportOf(reportsByLevel.get(level), map, loaded)) {
    reportsByLevel.set(level, { map, loaded, report: checkLevel(level, { map, tileTypes, loaded }) });
  }

  return reportsByLevel.get(level).report;
};

const countOf = (report, severity) => report.findings.filter((finding) => finding.severity === severity).length;

/*
  True when the report has an error or a warning: the page then shows the report at a save
*/
export const needsAttention = (report) =>
  report !== null && countOf(report, SEVERITY_ERROR) + countOf(report, SEVERITY_WARNING) > 0;

/*
  The question to ask before a save, or null. The editor must never add a broken link, so a new one is a fault of
  the editor and the user decides.
*/
export const saveConfirmation = (report) => {
  const count = report === null ? 0 : report.findings.filter(({ category }) => category === CHECK_LINKS_NEW).length;

  if (count === 0) {
    return null;
  }

  const [links, them] = count === 1 ? ["link", "it"] : ["links", "them"];

  return `The check found ${count} new broken ${links}. The editor made ${them}, and the game can fail with ${them}. Save the files anyway?`;
};

const describeSummary = (report) =>
  `Errors: ${countOf(report, SEVERITY_ERROR)}. Warnings: ${countOf(report, SEVERITY_WARNING)}. Information: ${countOf(report, SEVERITY_INFO)}.`;

/*
  What the report panel shows: { slots, lines, summary }. slots is the slot use of each kind as a text, and a line
  is { severity, text, ref }, where ref is the entity that a click on the line selects, or null.
*/
export const describeReport = (report) => {
  if (report === null) {
    return NO_LEVEL_REPORT;
  }

  return {
    slots: report.slots.map(({ kind, used, total }) => `${kind}s ${used}/${total}`),
    lines: report.findings.map(({ severity, text, ref }) => ({ severity, text, ref })),
    summary: describeSummary(report),
  };
};
