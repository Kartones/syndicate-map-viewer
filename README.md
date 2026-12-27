# Syndicate Map Viewer and Level Editor

## Purpose

Make a map viewer and a level editor for **Syndicate**, one of the best games ever made.

The repository holds three things:

- A level editor that runs in the browser. It shows a level, and it edits the tiles of a map and the entities, the scripts, the objectives and the computer players of a level. See [Level editor](#level-editor).
- Tools that export the tiles, the maps, the sprites and the animations of the game as image files. See [Usage](#usage).
- Documents about the file formats of the game. See [Documentation](#documentation).

## Assumptions

- This repository and the tools have been used from Linux and macOS systems, with the [Good Old Games version](https://www.gog.com/game/syndicate) of Syndicate, which comes with all files in uppercase. I run  the game via [DOSBOX](https://www.dosbox.com/), but there's no real need of that to use the tools.
- Readable over optimized code (YMMV, as in the end there are a lot of bit operations).

## Requirements

- [Node.js](https://nodejs.org/) 26. The file `.nvmrc` pins the exact version (26.15.1).
- [pnpm](https://pnpm.io/) 12. The `packageManager` field in `package.json` pins the exact version (12.30.1).
- The runtime dependencies are in `package.json`: `jimp` writes the `png` files, `gifenc` writes the `gif` files and `three` draws the level viewer in the browser.

pnpm stops the installation if the Node.js version is older than 26, because `pnpm-workspace.yaml` sets `engineStrict`.

## Setup

- If you use [nvm](https://github.com/nvm-sh/nvm), run `nvm install` and then `nvm use` in the repository folder. nvm reads the version from `.nvmrc`.
- Run `pnpm install`
- From your game installation (`\SYNDICAT\DATA` subfolder inside it), copy the relevant files to this repository's `data` subfolder:
  - `HBLK01.DAT`
  - `HPAL01.DAT` to `HPAL05.DAT` (or the amount of palette files you wish to use for maps)
  - `MAP01.DAT` to `MAP94.DAT` (or the amount of maps you wish to export)
  - `HSPR-0.DAT` and `HSPR-0.TAB` (and/or `HSPR-1.DAT` and `HSPR-1.TAB`) for in-game sprites
  - `HPOINTER.DAT` and `HPOINTER.TAB` for cursor sprites
  - `MFNT-0.DAT` and `MFNT-0.TAB` for menu fonts
  - `MSPR-0.DAT` and `MSPR-0.TAB` for menu sprites
  - `MSELECT.PAL` for the menu palette
  - `HSTA-0.ANI`, `HFRA-0.ANI`, `HELE-0.ANI` for sprite animation descriptors
  - `GAME01.DAT` to `GAME99.DAT` (or the levels you wish to view) for the level viewer

### Decompressing files

Many game files are RNC-compressed. This project includes a built-in decompressor:

```bash
node tools/rnc-decompress.js data/<filename1> data/<filename2> ...
```

It checks whether each file is RNC-compressed and, if so, overwrites it with the decompressed version in place. Files that are not compressed are skipped. The game works fine with decompressed files.

Non-exhaustive list of files that need decompressing before use: `HSPR-0.DAT`, `HSPR-0.TAB`, `MSELECT.PAL`, `HSTA-0.ANI`, `HFRA-0.ANI`, `HELE-0.ANI`.


## Usage

### Level editor

AI Disclosure: This editor was fully built by AI agents. It has been tested manually, but not fully yet.

```bash
pnpm viewer
```

This command starts a local web server and prints its address (`http://127.0.0.1:8080/` by default). Open that address in a browser. To use a different port, set the `PORT` environment variable, for example `PORT=8137 pnpm viewer`.

The page is a viewer and an editor for the tiles of a map and the entities of a level. An entity is a pedestrian, a vehicle or an object (a door, a window, a tree) that the level file puts on the map. The page draws the level with [three.js](https://threejs.org/).

The editor never changes a file in `data`. The Save command writes to `output/edited/`.

![The level editor with the Script panel and the zone of a wait step](doc/level-editor-screenshot.png)

#### Files that the editor needs

Put these files in the `data` folder: `HBLK01.DAT`, `HSPR-0.DAT`, `HSPR-0.TAB`, `HSTA-0.ANI`, `HFRA-0.ANI`, `HELE-0.ANI`, `COL01.DAT` (optional), and the map, palette and level files that you wish to see. The editor decompresses RNC-compressed files when it loads them.

#### What to open

- Level: select a `GAMExx.DAT` file. The editor loads the map that the level uses and draws the entities of the level. The level number and the map number can be different. For example, `GAME50.DAT` uses `MAP54.DAT`.
- Map: select a `MAPxx.DAT` file to see and edit only its tiles. If you select a map that is not the map of the level, the editor closes the level.
- Palette: select the `HPALxx.DAT` file that gives the colors. When you select a level, the editor selects the palette that the game uses: the palette number is the level number modulo 5, plus 1. The levels 90 to 99 use `HPAL01.DAT`. Level 50 has no palette file, so the palette stays. You can select a different palette, and no file saves the choice. A `palette` parameter in the address wins.

The address accepts parameters that set the first view, for example `http://127.0.0.1:8080/?game=GAME02.DAT&palette=HPAL01.DAT&zoom=2`. The address also accepts `tool`, for example `?tool=fill`.

#### How to move the view

- Zoom: use the mouse wheel, the `-`, `+` and `Fit` buttons, or the `-`, `+` and `0` keys. The zoom has 7 steps from 12.5% to 800%.
- Pan: with the Inspect tool, drag the map. With an edit tool, hold the space key and drag, or drag with the middle or the right button.
- Level slice: the `[` and `]` keys, or the `-` and `+` buttons next to the level label, set the highest altitude level that the editor draws. The editor hides the tiles and the entities above that level. Use the level slice to edit the inside of a building.
- Entities: the Pedestrians, Vehicles, Objects and Weapons checkboxes hide or show those entities. The Weapons checkbox is for the weapons on the ground. You cannot select a hidden entity.
- Scripts: the All scripts checkbox draws the script of each pedestrian. Without it, the editor draws only the script of the selected pedestrian. The level slice also hides the markers and the rings above it.
- Minimap: the panel at the bottom shows the map from above. Click or drag on it to move the view. The white shape is the part of the ground that the window shows. Each dot is an entity.
- Go to: type a column and a row, such as `64,48` or `64 48`, and press `Enter`. A third number is the level. Type an entity, such as `pedestrian 8`, to select it and to show it.
- Walkable: this checkbox tints the tiles where a pedestrian can stand, in green. The rule is the floor function from the code of the game. The road tiles are orange: only agents and vehicles use them. In the game files, 98% of the pedestrians stand on a floor of this function. The checkbox needs `COL01.DAT`.
- Hidden in the game: this checkbox draws the entities that the game does not draw, with a blue tint. The game does not draw an entity that is in a tile 4, and an entity with the "not drawn" flag, such as a driver or a passenger. Without the checkbox, the editor hides them like the game, and you cannot select them.
- Animate: this checkbox plays the animation of each entity, with 250 ms for each frame. The speed of the game is not known. A click still uses the frame of the level file.
- View limits: this checkbox draws the limits of the view position of the level on the map and on the minimap. The game does not scroll the view outside these limits. The visible area is larger than this rectangle by the size of the screen.

![The Walkable overlay with a level slice](doc/level-editor-walkable-screenshot.png)


#### How to edit tiles

The panel on the right shows the 256 tiles. Click a tile to select it. Then use one of these tools:

- Inspect (`I`): shows what is under the pointer. It changes nothing.
- Paint (`P`): replaces the tile under the pointer with the selected tile. Drag to paint more tiles.
- Stack (`S`): puts the selected tile one level above the tile under the pointer. It does nothing on the highest level.
- Erase (`E`): erases the tile under the pointer. It writes tile 3 (open air) when the tile above is tile 3 or the map ends there. At level 0 and in each other case it writes tile 0 (no floor). Drag to erase more tiles.
- Eyedropper (`D`): selects the tile number of the tile under the pointer.
- Fill (`F`): drag from one tile to a second tile. The tool fills the rectangle of columns between them with the selected tile, at the level of the first tile. With `Shift` it erases that level of the rectangle, like Erase.
- Block (`B`): drag a rectangle of columns to copy their stacks, with all the levels. Then each click stamps the copy with its top left column at the pointer. `Escape` drops the copy. Use this tool to copy a building. The tool does not copy entities, and the copy is lost when the page loads again.

A click goes through the transparent part of a tile and hits the tile behind it. The status bar shows the column, the row, the level, the tile number and the tile type of the tile under the pointer. The tile type comes from `COL01.DAT`.

Limits of tile editing:

- The game has 256 tiles and all the numbers are in use. You cannot add a new tile image.
- Five tiles are fully transparent (0 to 4), and the game treats them in different ways. Tile 0 has no floor, tile 1 is a floor for trains, tile 2 is an invisible floor, tile 3 is open air, and the game does not draw an entity that is in a tile 4. The tile palette shows the number of each of these tiles, and its hint tells what the game does with it.
- The size of a map is fixed: 128 columns, 96 rows and 12 levels for each map of the game.

#### How to edit entities

Select the Entities tool (`N`) and click an entity of the level. The selection bar shows its kind, its slot, its position, its frame, the group of a pedestrian, and the slot use of its kind, for example `pedestrians 15/256`.

- Move: drag the entity. It moves at its altitude. The arrow keys move it 32 units along a tile axis, and one whole tile with `Shift`. One tile is 256 units.
- Change the altitude: `PageUp` and `PageDown` move the entity one level up or down.
- Clone: the Clone button, the `C` key, or `Ctrl` or `Cmd` + `D`, puts a copy on a tile next to the entity and selects the copy. A copy of a pedestrian never goes to the slots 0 to 7, unless its source is in one of them. The game deletes the pedestrians of these slots that are not in the squad.
- Delete: the Delete button, or the `Delete` or `Backspace` key.
- Clear the selection: `Escape`.

A clone is the only way to add an entity. The copy keeps each byte of its source, because the meaning of many bytes of an entity is not known. Thus the copy has the same kind, look, health and group as its source. The copy has no weapon, no vehicle and no script (the path and the orders of a pedestrian or a vehicle). A copy of a pedestrian that had a script stands, or walks around with no target.

The level file connects its entities with links. The editor refuses an edit that breaks a link, and the button of an action that is not possible is disabled. The hint of the button and the status bar give the reason. The editor refuses these edits:

- Delete an entity that something in the level names. Examples are a pedestrian that owns a weapon, a pedestrian that is the target of an objective, and a vehicle that a script names.
- Move or clone a pedestrian that is inside a vehicle, and a vehicle that carries a pedestrian.
- Move or clone an entity to a position outside the map, or to the border columns 0 and 127 and the border rows 0 and 95. The game moves an entity on the border to the other side of the map.
- Move or turn one vehicle of a train.
- Put a pedestrian in a train, in a wreck or in a vehicle that burns, and put a pedestrian of the slots 0 to 7 in a vehicle.
- Delete an entity that an order of a computer player names.
- Clone when the level has no free slot for the kind. A level holds 256 pedestrians, 64 vehicles and 400 objects. `GAME50.DAT` has no free pedestrian slot.
- Edit an entity whose links in the original file are not consistent. Ten of the 60 level files have such entities.

Limits of entity editing:

- A move does not change the script of a pedestrian. The entity keeps its old path points.
- A vehicle moves with the pedestrians inside it and with their weapons.
- A delete of a pedestrian frees the entries of its script.
- The weapons that a pedestrian carries move with it. The editor refuses to move a pedestrian whose weapon is not at its position.

#### How to edit the level data

The panels on the left are tabs: Entity, Weapons, Script, Objectives, Orders and Difficulty. One panel shows at a time. In a window narrower than 1024 px or lower than 560 px, the bars and the panels are one column, and the page scrolls.

Type a value and press `Enter` or `Tab`, or click a different control. A place field takes two or three numbers with a comma or a space between them. With two numbers, the level stays the same. In a field, `Ctrl` or `Cmd` + `Z` changes only the text of the field.

- Direction: click a direction button or type a number. A pedestrian has 8 directions and takes 0 to 255. A vehicle has 4 directions (0, 64, 128, 192). An object such as a door or a window has 2 pictures. The editor writes the animation and the frame that the game uses for the direction, so the picture turns. A weapon, a traffic light, a tree and a vehicle of a train do not turn.
- Health: type a number. The editor accepts only the range that the game files use: -13 to 20 for a pedestrian, -2 to 100 for an object, and 0 to 9999 for the ammunition of a weapon. The health of a vehicle is read-only, because the game sets it from the subtype when the level starts. The game also sets the health and the weapons of each agent of a computer player, and the panel says so.
- Weapons: the Give button adds a copy of a weapon that a pedestrian of the level carries. The Remove button deletes a weapon. A pedestrian carries 8 weapons at most, which is the limit in the code of the game. The game files use 6 at most. The editor does not remove the weapon that a pedestrian holds. The panel shows the range and the full ammunition of each weapon, from the table of the game program.
- Vehicle seats: select a pedestrian and select a vehicle in the menu of the Entity panel. The first pedestrian of a vehicle becomes its driver, and each later one a passenger. The Take out button puts the pedestrian on a tile next to the vehicle. The driver cannot leave while the vehicle has passengers.
- Script: a script is the list of steps that a pedestrian follows, for example "walk to this point" and "use this vehicle". The map shows the steps that have a position as markers with lines between them. You can change the type of a step, its position, its target or its count. You can add, remove and move steps, give a script to a pedestrian that has none, and delete a script. With the Entities tool, drag a marker to move its point. A step of type 8 waits until an agent is in a zone, and the map shows this zone.
- Objectives: an objective is a target of the mission, for example a pedestrian to kill. A red ring on the map shows each target. Each objective shows the rule that completes it. You can add an objective, remove it, move it up or down, change its type and set its target to the selected entity. For an objective of the type "go to a place", set the place by a typed tile, by the selected entity or by a click on the map. A level holds 8 objectives at most.
- Orders: the lists of orders of the computer players, in plain words, for example "wait 10 decisions" and "attack the agents of player 0". You can change the number of an order, drag the marker of a walk order, add and remove orders, move them, and create and delete lists.
- Difficulty: the setup of the computer players. You can set the number of players, the agents of each computer player, the turns between two decisions, the level of the body modifications, the time bomb, the persuadertron, the kinds of targets and the first weapon. A ring in the color of a player marks each pedestrian that becomes its agent.

Limits of the level data:

- The panels warn about a level that cannot end. Examples are an objective of the type "protect" with no script step that ends the mission, and an objective of the type "go to a place" that is not the last objective.
- The names of the step types come from the code of the game. A script repeats from its first step.
- A script of a pedestrian that becomes an agent of a computer player has no effect, because the game gives its own orders to that agent.
- The names of the vehicles and of the groups come from FreeSynd. The names of the weapons, the objectives, the step types and the states of a vehicle come from the code of the game.

#### Undo and save

- Undo: `Ctrl` or `Cmd` + `Z`. Redo: `Ctrl` or `Cmd` + `Shift` + `Z`, or `Ctrl` + `Y`. Tile changes and entity changes are in one history of 200 steps. One drag is one step. Undo, redo and save do nothing during a drag.
- Save: the Save button, or `Ctrl` or `Cmd` + `S`. Save writes the files that have changes: the map to `output/edited/MAPxx.DAT` and the level to `output/edited/GAMExx.DAT`. With no change, it writes a copy of each loaded file.
- Check: the Check button opens a report with the slot use of each kind and the problems of the level, for example an entity above the top of the map or a weapon that is not at the position of its owner. Click a line to select its entity. `Escape` closes the report. The report warns when a pedestrian slot from 0 to 7 holds no agent, and it lists an agent in a slot above 63. A save runs the check, and the report opens when it finds an error or a warning. The editor asks before it saves a level with a new broken link.
- The text "Unsaved changes" shows when the map or the level is different from the last saved state. The browser asks before it closes a page with changes that are not saved.

After a save, the Map and Level selectors have a second entry for the file, for example `MAP01.DAT (edited)` and `GAME01.DAT (edited)`. A level uses the original of its map, unless the Map selector shows the edited copy of that map.

To use an edited file in the game, copy it from `output/edited/` to the `DATA` folder of the game. Keep a copy of the original file first. The game accepts files that are not compressed.

#### Hints and help

Each control has a hint: put the pointer on the control and wait. The `?` button opens a help panel with the tools, the keys and the limits. `Escape` closes the panel first, then the check report, and then clears the selection.

![GAME02 in the level editor](doc/level-viewer-screenshot.png)

### tile-exporter.js

```bash
node exporters/tile-exporter.js
```

This tool extracts all tiles from `HBLK01.DAT` file (put it into `data` folder and de-RNC it) into `png` files under `output/tiles`. It extracts one version of each tile per palette.

![Sample Tile Reader tiles](doc/tile-reader-screenshot.png)

### map-exporter.js

```bash
node exporters/map-exporter.js
```

**WIP**

This tool exports a `MAPxx.DAT` map file into a `png` file under `output/maps`.

![MAP03 with HPAL01](doc/map-only-tiles-01.jpg)
![MAP03 with HPAL02](doc/map-only-tiles-02.jpg)

### sprite-exporter.js

```bash
node exporters/sprite-exporter.js
```

**WIP**

This tool extracts all sprites from any `.DAT`/`.TAB` file pairs found in the `data` folder into `png` files under `output/sprites/<sprite-set-name>/`. Supported sprite sets:

- `HSPR-*.DAT` / `HPOINTER.DAT`: in-game sprites, rendered with the first available `HPAL*.DAT` palette (16-color)
- `MFNT-0.DAT`: menu fonts, rendered with `MSELECT.PAL` (256-color)
- `MSPR-0.DAT`: menu sprites, rendered with `MSELECT.PAL` (256-color)

`MSELECT.PAL` must be present and decompressed; if it is missing or still RNC-compressed, menu sprite sets are skipped with a warning.

![In-game and main menu sprites with the correct palette](doc/sprites-screenshot.png)

### animation-exporter.js

```bash
node exporters/animation-exporter.js
```

**WIP**

This tool composes multi-part sprites (head, body, legs, etc.) into full entity animations and exports them under `output/animations/<anim-NNNN>/`:
- One `frame-NNN.png` per frame
- One `anim.gif` animated GIF (0.25s per frame, loops forever)

It reads the three animation descriptor files (`HSTA-0.ANI`, `HFRA-0.ANI`, `HELE-0.ANI`) which may be RNC-compressed, the tool decompresses them transparently. Requires `HSPR-0.DAT` and `HSPR-0.TAB` to be present and already decompressed.

![Example sprite animation 1](doc/sprite_anim_01.gif) ![Example sprite animation 2](doc/sprite_anim_02.gif) ![Example sprite animation 3](doc/sprite_anim_03.gif)


## Documentation

- [Architecture of the level viewer](doc/architecture.md): the layers of the code, the data flow and the drawing method.
- [Input files](doc/input-files.md): the format of each game file that the tools read.
- [Limits](doc/limits.md): the limits of the maps, the levels and the graphics of the game, and the limits of the viewer.
- [Research on the level file](doc/level-file-research.md): the meaning of the fields of the level file, with the evidence for each one. It includes the palette rule, the script step types and the setup of the computer players.

## Testing

```bash
pnpm test
```

Runs the unit tests (`node --test "**/*.test.js"`) covering the parsers, the entities and the logic of the level viewer.

## References

- This project would have never been possible without my initial inspiration, the great [FreeSynd file formats documentation](https://freesynd.sourceforge.io/ff.php), although some documentation is either outdated or incorrect.
- The [libsyndicate project](https://icculus.org/libsyndicate/) contains so many reverse engineered file formats that it is an invaluable source.

### Sprites Information

An schema I've drawn to understand how sprites entities and files combine:

```
┌───────────────┐
│               │
│  GameXX.DAT   │
│               │
└───────┬───────┘                 next frame
        │                          ┌───────┐
        │ anim & frame indexes     │       │
        │                          │       │
┌───────▼───────┐             ┌────▼───────┴───┐           ┌─────────────────┐       ┌──────────────────┐
│               │             │                │           │                 │       │                  │
│  Sprite Anim  ├────────────►│  Sprite Frame  ├──────────►│ Sprite Element  ├───────►  Sprite Element  │
│               │ frame index │                │  frames   │      TAB        │       │       data       │
└───────────────┘             └────────────────┘   list    └─────────────────┘       └──────────────────┘
```
