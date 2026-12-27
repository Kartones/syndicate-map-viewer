import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildEmptyLevel, pedestrianAt, placeList, vehicleAt, weaponAt, writeUint16 } from "../test-support/game-level.js";
import { giveScript, placeStandingPedestrian } from "../test-support/scripts.js";
import { checkEntityField, setEntityField } from "./game-fields.js";
import { checkRetarget, setObjectiveTarget } from "./game-objectives.js";
import { checkEnterVehicle, checkLeaveVehicle, enterVehicle, leaveVehicle } from "./game-occupants.js";
import {
  checkCreateScript,
  checkDeleteScript,
  checkReleaseScript,
  checkStepTarget,
  createScript,
  deleteScript,
  releaseScript,
  setStepTarget,
} from "./game-script-edit.js";
import { checkGiveWeapon, checkRemoveWeapon, giveWeapon, removeWeapon } from "./game-weapons.js";

const REASON = "it is not a slot of the level file";
const THROWN = /not a slot of the level file/;
const PEDESTRIAN_20 = { kind: "pedestrian", index: 20 };
const VEHICLE_0 = { kind: "vehicle", index: 0 };
const PLACE = { tileI: 1034, tileJ: 532, tileK: 256 };

// The offset after the last slot of an array is the first slot of the next array, which is in use here
const BAD_REFS = [
  { kind: "pedestrian", index: 256 },
  { kind: "vehicle", index: 64 },
  { kind: "object", index: 400 },
  { kind: "weapon", index: -1 },
  { kind: "pedestrian", index: 20.5 },
  { kind: "tree", index: 0 },
  null,
];

/*
  Pedestrian 20 has a script: the step 5 names a vehicle and the step 6 a pedestrian. Objective 0 (type at 113974)
  names pedestrian 20. Vehicle 0, object 0 and weapon 0 are in use.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeStandingPedestrian(bytes, 20, 30, 40);
  giveScript(bytes, 20, [{ index: 5, type: 2 }, { index: 6, type: 6 }]);
  placeList(bytes, 31, 40, [vehicleAt(0)], [2]);
  placeList(bytes, 32, 40, [59016], [5]);
  placeList(bytes, 33, 40, [weaponAt(0)], [4]);
  writeUint16(bytes, 113974, 2);
  writeUint16(bytes, 113976, pedestrianAt(20) - 32774);

  return bytes;
};

const CHECKS = {
  checkEntityField: (bytes, ref) => checkEntityField(bytes, ref, "health", 1),
  checkRetarget: (bytes, ref) => checkRetarget(bytes, 0, ref),
  "checkStepTarget, type 2": (bytes, ref) => checkStepTarget(bytes, 5, ref),
  "checkStepTarget, type 6": (bytes, ref) => checkStepTarget(bytes, 6, ref),
  checkGiveWeapon: (bytes, ref) => checkGiveWeapon(bytes, ref, 2),
  checkRemoveWeapon,
  "checkEnterVehicle, pedestrian": (bytes, ref) => checkEnterVehicle(bytes, ref, VEHICLE_0),
  "checkEnterVehicle, vehicle": (bytes, ref) => checkEnterVehicle(bytes, PEDESTRIAN_20, ref),
  checkLeaveVehicle: (bytes, ref) => checkLeaveVehicle(bytes, ref, PLACE),
  checkCreateScript: (bytes, ref) => checkCreateScript(bytes, ref, 1),
  checkDeleteScript: (bytes, ref) => checkDeleteScript(bytes, ref, "standing"),
  checkReleaseScript,
};

const EDITS = {
  setEntityField: (bytes, ref) => setEntityField(bytes, ref, "health", 1),
  setObjectiveTarget: (bytes, ref) => setObjectiveTarget(bytes, 0, ref),
  setStepTarget: (bytes, ref) => setStepTarget(bytes, 5, ref),
  giveWeapon: (bytes, ref) => giveWeapon(bytes, ref, 2),
  removeWeapon,
  "enterVehicle, pedestrian": (bytes, ref) => enterVehicle(bytes, ref, VEHICLE_0),
  "enterVehicle, vehicle": (bytes, ref) => enterVehicle(bytes, PEDESTRIAN_20, ref),
  leaveVehicle: (bytes, ref) => leaveVehicle(bytes, ref, PLACE),
  createScript: (bytes, ref) => createScript(bytes, ref, 1),
  deleteScript: (bytes, ref) => deleteScript(bytes, ref, "standing"),
  releaseScript,
};

describe("a reference to a slot that the level file does not have", () => {
  Object.entries(CHECKS).forEach(([name, check]) => {
    it(`is a refusal of ${name}`, () => {
      BAD_REFS.forEach((ref) => assert.equal(check(buildLevel(), ref), REASON, JSON.stringify(ref)));
    });
  });

  Object.entries(EDITS).forEach(([name, edit]) => {
    it(`makes ${name} throw, and no byte changes`, () => {
      const bytes = buildLevel();

      BAD_REFS.forEach((ref) => assert.throws(() => edit(bytes, ref), THROWN, JSON.stringify(ref)));
      assert.deepEqual(bytes, buildLevel());
    });
  });
});
