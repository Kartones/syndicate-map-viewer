import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readLevels } from "../test-support/game-files.js";
import { pedestrianAt, readUint16 } from "../test-support/game-level.js";
import { stepAt } from "../test-support/scripts.js";
import { validateLevelLinks } from "./game-links.js";
import {
  addStep,
  checkCreateScript,
  checkDeleteScript,
  checkScriptFindings,
  countFreeEntries,
  createScript,
  deleteScript,
  findFreeEntry,
  findScriptFiller,
  moveStep,
  releaseScript,
  removeStep,
  setStepCount,
  setStepPosition,
  setStepType,
  validateScripts,
} from "./game-script-edit.js";
import { listScripts } from "./game-scripts.js";

const hasFiles = listGameFiles().length === GAME_FILE_COUNT;
const levels = hasFiles ? readLevels() : [];

const count = (items, test) => items.filter(test).length;

const tally = (values) => Object.fromEntries([...Map.groupBy(values, (value) => value)].map(([value, group]) => [value, group.length]).sort());

const usedPedestrians = (bytes) =>
  Array.from({ length: 256 }, (_, index) => index).filter((index) => bytes[pedestrianAt(index) + 24] !== 0);

const hasScript = (bytes, slot) => readUint16(bytes, pedestrianAt(slot) + 40) !== 0 || readUint16(bytes, pedestrianAt(slot) + 38) !== 0;

const listPedestrians = () => levels.flatMap(({ name, bytes }) => usedPedestrians(bytes).map((slot) => ({ name, bytes, slot, at: pedestrianAt(slot) })));

const describeFaults = (bytes) => [
  ...validateScripts(bytes).map(({ type, index }) => `${type} ${index}`),
  ...validateLevelLinks(bytes).map(({ type, offset }) => `${type} ${offset}`),
];

const assertNoNewFault = (bytes, before, label) => {
  assert.deepEqual(describeFaults(bytes).filter((fault) => !before.includes(fault)), [], label);
};

describe("the scripts of the 60 level files", { skip: !hasFiles }, () => {
  it("never use entry 0: its type is 0, and it holds the filler of the file in byte 5 and 0 in each other byte", () => {
    const forms = levels.map(({ bytes }) => [...bytes.subarray(97128, 97136)].map((byte, position) => (position === 5 ? "f" : byte)).join(""));

    assert.deepEqual(tally(forms), { "00000f00": 60 });
    assert.deepEqual(tally(levels.map(({ bytes }) => findScriptFiller(bytes))), {
      0: 40, 186: 1, 204: 2, 210: 2, 212: 3, 216: 1, 222: 5, 224: 1, 230: 2, 232: 1, 236: 1, 238: 1,
    });
  });

  it("have 2172 entries with a type: 1416 in the scripts of 490 pedestrians and 756 in no script", () => {
    const withType = levels.map(({ bytes }) => count(Array.from({ length: 2047 }, (_, index) => index + 1), (index) => bytes[stepAt(index) + 7] !== 0));
    const faults = levels.flatMap(({ bytes }) => validateScripts(bytes));

    assert.equal(withType.reduce((sum, value) => sum + value, 0), 2172);
    assert.equal(levels.flatMap(({ bytes }) => listScripts(bytes)).length, 490);
    assert.equal(levels.flatMap(({ bytes }) => listScripts(bytes)).flatMap(({ steps }) => steps).length, 1416);
    assert.deepEqual(tally(faults.map(({ type }) => type)), { orphan: 756 });
  });

  it("hold the free form in each entry with the type 0, but for the entries 897 and 952 of 6 files", () => {
    const odd = levels.flatMap(({ name, bytes }) => {
      const filler = findScriptFiller(bytes);
      const isOdd = (index) =>
        bytes[stepAt(index) + 7] === 0 && bytes.subarray(stepAt(index), stepAt(index) + 8).some((byte, position) => byte !== (position === 5 ? filler : 0));

      return Array.from({ length: 2047 }, (_, index) => index + 1).filter(isOdd).map((index) => `${name} ${index}`);
    });

    assert.deepEqual(odd, [
      "GAME04.DAT 897", "GAME04.DAT 952", "GAME05.DAT 897", "GAME05.DAT 952", "GAME06.DAT 897", "GAME06.DAT 952",
      "GAME08.DAT 897", "GAME08.DAT 952", "GAME11.DAT 897", "GAME11.DAT 952", "GAME93.DAT 897", "GAME93.DAT 952",
    ]);
  });

  it("have 1875 free entries at least, and 2047 at most", () => {
    const free = levels.map(({ bytes }) => countFreeEntries(bytes)).sort((a, b) => a - b);

    assert.deepEqual([free[0], free[30], free[59]], [1875, 2021, 2047]);
    assert.equal(levels.every(({ bytes }) => findFreeEntry(bytes) !== null), true);
  });

  it("have no pedestrian with a script and the status 0, and these statuses for the 490 with a script", () => {
    const scripted = listPedestrians().filter(({ bytes, slot }) => hasScript(bytes, slot));

    assert.deepEqual(tally(scripted.map(({ bytes, at }) => bytes[at + 25])), { 1: 66, 3: 166, 5: 4, 8: 20, 13: 6, 14: 7, 15: 4, 26: 1, 29: 14, 32: 3, 34: 3, 40: 196 });
  });

  it("hold byte 10 = 4 and byte 11 = 0 in the 66 pedestrians with the status 1, and each one has a script", () => {
    const running = listPedestrians().filter(({ bytes, at }) => bytes[at + 25] === 1);

    assert.equal(running.length, 66);
    assert.equal(count(running, ({ bytes, slot }) => hasScript(bytes, slot)), 66);
    assert.deepEqual(tally(running.map(({ bytes, at }) => `${bytes[at + 10]} ${bytes[at + 11]}`)), { "4 0": 66 });
    assert.deepEqual(tally(running.map(({ bytes, at }) => `+88=${bytes[at + 88]} +84=${bytes[at + 84]}`)), {
      "+88=0 +84=0": 15, "+88=1 +84=12": 3, "+88=1 +84=19": 3, "+88=1 +84=23": 24, "+88=1 +84=28": 21,
    });
    assert.equal(count(running, ({ bytes, at }) => readUint16(bytes, at + 38) === readUint16(bytes, at + 40)), 65);
    assert.equal(count(running, ({ bytes, at }) => bytes[at + 88] === 0 && readUint16(bytes, at + 46) === 0 && readUint16(bytes, at + 44) === 0), 15);
  });

  it("hold these states in the pedestrians with no script that stand or walk around", () => {
    const free = listPedestrians().filter(({ bytes, slot }) => !hasScript(bytes, slot));
    const standing = free.filter(({ bytes, at }) => bytes[at + 25] === 0);
    const wandering = free.filter(({ bytes, at }) => bytes[at + 25] === 29);
    const isClear = ({ bytes, at }) => [44, 46, 50].every((field) => readUint16(bytes, at + field) === 0);

    assert.equal(standing.length, 2112);
    assert.equal(count(standing, ({ bytes, at }) => bytes[at + 11] === 0 && bytes[at + 88] === 0), 2111);
    assert.equal(wandering.length, 4700);
    assert.equal(count(wandering, ({ bytes, at }) => bytes[at + 11] === 16 && bytes[at + 88] === 29), 4687);
    assert.equal(count([...standing, ...wandering], isClear), 6795);
  });

  it("have a current step that is the first step for 375 scripts and a later step of the chain for 115", () => {
    const scripts = levels.flatMap(({ bytes }) => listScripts(bytes));

    assert.equal(count(scripts, ({ start, current }) => start === current), 375);
    assert.equal(count(scripts, ({ start, current, steps }) => start !== current && steps.some((step) => step.index === current)), 115);
    assert.equal(count(scripts, ({ isSound }) => isSound), 490);
  });

  it("hold these fields in the steps of the scripts, by type", () => {
    const steps = levels.flatMap(({ bytes }) => listScripts(bytes).flatMap(({ steps: chain }) => chain.map((step) => ({ ...step, raw: readUint16(bytes, stepAt(step.index) + 2) }))));
    const kindOf = ({ type, link, raw }) => {
      if (type === 5) {
        return "number";
      }

      if (raw === 0) {
        return "none";
      }

      if (link >= 32776 && link < 56328) {
        return "pedestrian";
      }

      return link >= 56328 && link < 59016 ? "vehicle" : "other";
    };

    assert.deepEqual(tally(steps.map((step) => `${step.type} ${kindOf(step)}`)), {
      "1 none": 750, "10 none": 10, "11 none": 4, "2 vehicle": 154, "3 none": 28, "3 vehicle": 1, "5 number": 42, "6 pedestrian": 6, "7 none": 6, "8 none": 210, "9 none": 205,
    });
    assert.deepEqual(tally(steps.filter(({ type }) => type === 5).map(({ raw }) => raw)), { 10: 12, 50: 7, 100: 7, 150: 1, 300: 1, 500: 14 });
    assert.deepEqual(tally(steps.filter(({ type }) => type === 8).map(({ level }) => level)), { 2: 170, 3: 1, 4: 2, 5: 36, 9: 1 });
    assert.equal(count(steps, ({ type, x, level }) => ![1, 8].includes(type) && (x !== 0 || level !== 0)), 0);
    assert.equal(count(steps, ({ type, z }) => ![1, 8].includes(type) && z !== 0), 193);
  });

  it("give 4 scripts to computer agents, each in GAME15.DAT, and none to the block of the human player", () => {
    const ignored = levels.flatMap(({ name, bytes }) =>
      checkScriptFindings(bytes, bytes).filter(({ category }) => category === "script-ignored").map(({ ref }) => `${name} ${ref.index}`)
    );

    assert.equal(ignored.length, 4);
    assert.deepEqual([...new Set(ignored.map((text) => text.split(" ")[0]))], ["GAME15.DAT"]);
  });

  it("give these findings for the 60 files", () => {
    const findings = levels.flatMap(({ name, bytes }) => checkScriptFindings(bytes, bytes).map(({ category }) => ({ name, category })));
    const filesOf = (category) => new Set(findings.filter((item) => item.category === category).map(({ name }) => name)).size;

    assert.deepEqual(tally(findings.map(({ category }) => category)), { "script-ignored": 4, "script-loaded": 37, "script-mission": 10 });
    assert.deepEqual(["script-loaded", "script-mission", "script-ignored"].map(filesOf), [37, 9, 1]);
  });
});

describe("the script edits on the 60 level files", { skip: !hasFiles }, () => {
  const withScripts = levels.map((level) => ({ ...level, scripts: listScripts(level.bytes), before: describeFaults(level.bytes) }));

  it("add a step after each step of the first script and remove it again: the bytes are the same", () => {
    withScripts.filter(({ scripts }) => scripts.length > 0).forEach(({ name, bytes, scripts, before }) => {
      scripts[0].steps.forEach((step, order) => {
        const { bytes: added, index } = addStep(bytes, step.index, (order % 11) + 1);

        assertNoNewFault(added, before, `${name} add after ${step.index}`);
        assert.deepEqual(removeStep(added, index), bytes, `${name} step ${step.index}`);
      });
    });
  });

  it("move each step of each script down and up again: the bytes are the same", () => {
    withScripts.forEach(({ name, bytes, scripts, before }) => {
      scripts.filter(({ steps }) => steps.length > 1).forEach(({ steps }) => {
        const moved = moveStep(bytes, steps[0].index, 1);

        assertNoNewFault(moved, before, `${name} move ${steps[0].index}`);
        assert.deepEqual(moveStep(moved, steps[1].index, -1), bytes, `${name} step ${steps[0].index}`);
      });
    });
  });

  it("change the type, the position and the count of the steps of each script with no new fault", () => {
    withScripts.forEach(({ name, bytes, scripts, before }) => {
      scripts.forEach(({ steps }) => {
        const typed = steps.reduce((level, step, order) => setStepType(level, step.index, ((step.type + order) % 11) + 1), bytes);
        const waiting = setStepCount(setStepType(bytes, steps[0].index, 5), steps[0].index, 300);
        const placed = setStepPosition(setStepType(bytes, steps[0].index, 8), steps[0].index, { x: 20, z: 30, level: 2 });

        assertNoNewFault(typed, before, `${name} types of ${steps[0].index}`);
        assertNoNewFault(waiting, before, `${name} count of ${steps[0].index}`);
        assertNoNewFault(placed, before, `${name} place of ${steps[0].index}`);
      });
    });
  });

  it("remove the first step of each script with two steps or more with no new fault", () => {
    withScripts.forEach(({ name, bytes, scripts, before }) => {
      scripts.filter(({ steps }) => steps.length > 1).forEach(({ steps }) => {
        assertNoNewFault(removeStep(bytes, steps[0].index), before, `${name} remove ${steps[0].index}`);
      });
    });
  });

  it("give a script to each pedestrian that can get one and delete it again: 6781 of 6812 get their bytes back", () => {
    const states = { 0: "standing", 29: "wander" };
    let created = 0;
    let restored = 0;

    withScripts.forEach(({ name, bytes, before }) => {
      usedPedestrians(bytes)
        .map((index) => ({ ref: { kind: "pedestrian", index }, status: bytes[pedestrianAt(index) + 25] }))
        .filter(({ ref, status }) => status in states && checkCreateScript(bytes, ref, 1) === null)
        .forEach(({ ref, status }, order) => {
          const { bytes: scripted } = createScript(bytes, ref, (order % 11) + 1);
          const deleted = deleteScript(scripted, ref, states[status]);

          if (order === 0) {
            assertNoNewFault(scripted, before, `${name} create for ${ref.index}`);
            assertNoNewFault(deleted, before, `${name} delete for ${ref.index}`);
          }

          created += 1;
          restored += deleted.every((byte, position) => byte === bytes[position]) ? 1 : 0;
        });
    });

    assert.deepEqual([created, restored], [6812, 6781]);
  });

  it("delete and release each script that the editor can delete, with no new fault: 357 of 490", () => {
    let deleted = 0;

    withScripts.forEach(({ name, bytes, scripts, before }) => {
      scripts.filter(({ ref }) => checkDeleteScript(bytes, ref, "wander") === null).forEach(({ ref, steps }) => {
        const without = deleteScript(bytes, ref, "wander");

        deleted += 1;
        assertNoNewFault(without, before, `${name} delete script of ${ref.index}`);
        assert.equal(countFreeEntries(without), countFreeEntries(bytes) + steps.length, `${name} ${ref.index}`);
        assert.deepEqual(steps.map((step) => releaseScript(bytes, ref)[stepAt(step.index) + 7]), steps.map(() => 0), `${name} release ${ref.index}`);
      });
    });

    assert.equal(deleted, 357);
  });
});
