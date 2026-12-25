import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { listGameFiles, readLevels } from "../test-support/game-files.js";
import { checkDelete, deleteEntity } from "./game-edit.js";
import { validateLevelLinks } from "./game-links.js";
import { countFreeEntries, validateScripts } from "./game-script-edit.js";
import { listScripts } from "./game-scripts.js";

const skip = listGameFiles().length !== 60 && "the data folder does not hold the 60 GAMExx.DAT files";
const keysOf = (violations, field) => violations.map((violation) => `${violation.type} ${violation[field]}`);
const countNew = (before, after) => after.filter((key) => !before.includes(key)).length;

describe("a delete of a pedestrian with a script, in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const totals = { scripts: 0, deleted: 0, newLinkFaults: 0, newScriptFaults: 0, wrongFreeCount: 0 };

  levels.forEach(({ bytes }) => {
    const linkFaults = keysOf(validateLevelLinks(bytes), "offset");
    const scriptFaults = keysOf(validateScripts(bytes), "index");

    listScripts(bytes).forEach(({ ref, steps }) => {
      totals.scripts++;

      if (checkDelete(bytes, ref) !== null) {
        return;
      }

      const deleted = deleteEntity(bytes, ref);

      totals.deleted++;
      totals.newLinkFaults += countNew(linkFaults, keysOf(validateLevelLinks(deleted), "offset"));
      totals.newScriptFaults += countNew(scriptFaults, keysOf(validateScripts(deleted), "index"));
      totals.wrongFreeCount += countFreeEntries(deleted) === countFreeEntries(bytes) + steps.length ? 0 : 1;
    });
  });

  it("frees each entry of the script and adds no fault to the lists or to the scripts", () => {
    assert.deepEqual(totals, { scripts: 490, deleted: 25, newLinkFaults: 0, newScriptFaults: 0, wrongFreeCount: 0 });
  });
});
