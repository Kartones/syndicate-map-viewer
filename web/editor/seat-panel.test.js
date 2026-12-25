import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { enterVehicle } from "../../parsers/game-occupants.js";
import { placeList, vehicleAt, writeUint16 } from "../../test-support/game-level.js";
import { buildSeatLevel, makeWanderer } from "../../test-support/occupants.js";
import { describeSeatPanel } from "./seat-panel.js";

const P10 = { kind: "pedestrian", index: 10 };
const P11 = { kind: "pedestrian", index: 11 };
const P12 = { kind: "pedestrian", index: 12 };
const V1 = { kind: "vehicle", index: 1 };
const MAP = { xSize: 128, ySize: 12, zSize: 96 };

const ENTER_HINT =
  "Put the selected pedestrian in a vehicle of this list. The nearest vehicle is first. The first pedestrian of a vehicle becomes its driver, and each later one a passenger. The pedestrian and its weapons get the position of the vehicle. From the game code, a passenger gets the status 8. This change is unverified in the game.";
const LEAVE_HINT =
  "Take this pedestrian out of its vehicle and put it on a tile next to the vehicle. A driver keeps its status. From the game code, a passenger then walks around, runs its script or stands. Take the passengers out before the driver. This change is unverified in the game.";

const describe_ = (level, selection) => describeSeatPanel(level, { selection, map: MAP, animation: null, tileTypes: null, loaded: level });
const withDriver = () => enterVehicle(buildSeatLevel(), P10, V1);
const withTwo = () => enterVehicle(withDriver(), P11, V1);

const enterControl = (fields) => ({
  id: "seat-enter",
  kind: "select",
  label: "Put in vehicle",
  hint: ENTER_HINT,
  reason: null,
  value: "",
  min: null,
  max: null,
  options: [{ value: "", text: "Put in vehicle..." }],
  edit: { type: "seat-enter" },
  valueName: "vehicle",
  picks: false,
  ...fields,
});

const leaveControl = (id, pedestrian, fields = {}) => ({
  id,
  kind: "button",
  label: "Take out",
  hint: LEAVE_HINT,
  reason: null,
  value: null,
  min: null,
  max: null,
  options: null,
  edit: { type: "seat-leave", pedestrian },
  valueName: null,
  picks: false,
  ...fields,
});

const item = (fields) => ({ mark: null, notes: [], warnings: [], controls: [], ...fields });

// A second regular car, vehicle 2 (offset 56412), on tile (4, 3): nearer to the pedestrians than vehicle 1
const withSecondCar = (bytes) => {
  placeList(bytes, 4, 3, [vehicleAt(2)], [2]);
  bytes[vehicleAt(2) + 10] = 4;
  bytes[vehicleAt(2) + 25] = 13;

  return bytes;
};

describe("describeSeatPanel", () => {
  it("is null with no selection, and for an object and a weapon", () => {
    const level = buildSeatLevel();

    assert.equal(describe_(level, null), null);
    assert.equal(describe_(level, { kind: "object", index: 0 }), null);
    assert.equal(describe_(level, { kind: "weapon", index: 0 }), null);
  });

  it("gives a pedestrian on the map a menu of the vehicles that it can get in, with the distance and the role", () => {
    assert.deepEqual(describe_(buildSeatLevel(), P10), {
      notes: [],
      warnings: [],
      sections: [
        {
          title: "Vehicle",
          notes: ["This pedestrian is not inside a vehicle."],
          warnings: [],
          items: [],
          controls: [
            enterControl({
              options: [{ value: "", text: "Put in vehicle..." }, { value: 1, text: "vehicle 1, regular car, 3.6 tiles, as driver" }],
            }),
          ],
        },
      ],
    });
  });

  it("lists the nearest vehicle first, and names the place of a passenger in the chain", () => {
    const level = withSecondCar(withTwo());
    const [{ controls: [menu] }] = describe_(level, P12).sections;

    assert.deepEqual(menu.options, [
      { value: "", text: "Put in vehicle..." },
      { value: 2, text: "vehicle 2, regular car, 1.4 tiles, as driver" },
      { value: 1, text: "vehicle 1, regular car, 2.2 tiles, as passenger 2" },
    ]);
  });

  it("leaves out a vehicle that refuses the pedestrian, and disables the menu with the reason of the nearest vehicle when none accepts", () => {
    const wreck = withSecondCar(buildSeatLevel());
    wreck[vehicleAt(2) + 25] = 16;
    const none = buildSeatLevel();
    none[vehicleAt(1) + 25] = 15;
    const dead = buildSeatLevel();
    dead[33696 + 25] = 26;

    assert.deepEqual(describe_(wreck, P10).sections[0].controls[0].options.map(({ value }) => value), ["", 1]);
    assert.deepEqual(describe_(none, P10).sections[0].controls, [
      enterControl({ reason: "vehicle 1 burns", hint: "Put in vehicle is not possible: vehicle 1 burns." }),
    ]);
    assert.equal(describe_(dead, P10).sections[0].controls[0].reason, "it is dead");
  });

  it("gives the reason of a level with no vehicle", () => {
    const level = buildSeatLevel();
    level.fill(0, vehicleAt(1), vehicleAt(1) + 42);
    writeUint16(level, 6 + (4 * 128 + 6) * 2, 0);

    assert.equal(describe_(level, P10).sections[0].controls[0].reason, "the level has no vehicle");
  });

  it("warns for a pedestrian that walks around and becomes a driver", () => {
    const warning = "This pedestrian walks around (status 29). No driver of the game files has this status, so what the game does with it is not known.";

    assert.deepEqual(describe_(makeWanderer(buildSeatLevel(), 10), P10).sections[0].warnings, [warning]);
    assert.deepEqual(describe_(makeWanderer(withDriver(), 11), P11).sections[0].warnings, []);
  });

  it("warns for a pedestrian that walks around when a farther vehicle of the menu has no driver", () => {
    const level = makeWanderer(withSecondCar(buildSeatLevel()), 11);
    const withNearDriver = enterVehicle(level, P12, { kind: "vehicle", index: 2 });

    assert.equal(describe_(withNearDriver, P11).sections[0].warnings.length, 1);
    assert.deepEqual(describe_(enterVehicle(withNearDriver, P10, V1), P11).sections[0].warnings, []);
  });

  it("holds the 12 nearest vehicles that accept the pedestrian", () => {
    const level = buildSeatLevel();
    Array.from({ length: 13 }, (_, position) => position + 2).forEach((slot) => {
      placeList(level, 10 + slot, 10, [vehicleAt(slot)], [2]);
      level[vehicleAt(slot) + 10] = 4;
      level[vehicleAt(slot) + 25] = 13;
    });
    const { options } = describe_(level, P10).sections[0].controls[0];

    assert.deepEqual(options.map(({ value }) => value), ["", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("is null for a slot that is not in use", () => {
    assert.equal(describe_(buildSeatLevel(), { kind: "pedestrian", index: 30 }), null);
    assert.equal(describe_(buildSeatLevel(), { kind: "vehicle", index: 5 }), null);
  });

  it("shows the role and the vehicle of a pedestrian inside a vehicle, with a button that takes it out", () => {
    assert.deepEqual(describe_(withDriver(), P10), {
      notes: [],
      warnings: [],
      sections: [
        {
          title: "Vehicle",
          notes: [],
          warnings: [],
          items: [item({ text: "Driver of vehicle 1, regular car", target: { ref: V1 }, controls: [leaveControl("seat-leave", 10)] })],
          controls: [],
        },
      ],
    });
    assert.equal(describe_(withTwo(), P11).sections[0].items[0].text, "Passenger 1 of vehicle 1, regular car");
  });

  it("disables Take out for a driver that has passengers, with the reason in the hint", () => {
    const reason = "it is the driver of vehicle 1, which has 1 passenger: take the passengers out first";

    assert.deepEqual(describe_(withTwo(), P10).sections[0].items[0].controls, [
      leaveControl("seat-leave", 10, { reason, hint: `Take out is not possible: ${reason}.` }),
    ]);
  });

  it("lists the occupants of a selected vehicle, each with its own button", () => {
    const reason = "it is the driver of vehicle 1, which has 1 passenger: take the passengers out first";

    assert.deepEqual(describe_(withTwo(), V1), {
      notes: [],
      warnings: [],
      sections: [
        {
          title: "Occupants",
          notes: [],
          warnings: [],
          items: [
            item({
              text: "Driver: pedestrian 10",
              target: { ref: P10 },
              controls: [leaveControl("seat-leave-10", 10, { reason, hint: `Take out is not possible: ${reason}.` })],
            }),
            item({ text: "Passenger 1: pedestrian 11", target: { ref: P11 }, controls: [leaveControl("seat-leave-11", 11)] }),
          ],
          controls: [],
        },
      ],
    });
  });

  it("says that a vehicle is empty, and warns when its seat links are broken", () => {
    const broken = buildSeatLevel();
    writeUint16(broken, vehicleAt(1) + 28, 1014);

    assert.deepEqual(describe_(buildSeatLevel(), V1).sections, [
      { title: "Occupants", notes: ["No pedestrian is inside this vehicle."], warnings: [], items: [], controls: [] },
    ]);
    assert.deepEqual(describe_(broken, V1).sections, [
      { title: "Occupants", notes: [], warnings: ["The seat links of this vehicle are broken."], items: [], controls: [] },
    ]);
  });

  it("puts the warnings of an occupant on its line", () => {
    const level = enterVehicle(makeWanderer(buildSeatLevel(), 10), P10, V1);
    const warning = "This pedestrian walks around (status 29). No driver of the game files has this status, so what the game does with it is not known.";

    assert.deepEqual(describe_(level, V1).sections[0].items[0].warnings, [warning]);
    assert.deepEqual(describe_(level, P10).sections[0].warnings, [warning]);
  });

  it("holds only plain data", () => {
    const panel = describe_(withTwo(), V1);

    assert.deepEqual(JSON.parse(JSON.stringify(panel)), panel);
  });
});
