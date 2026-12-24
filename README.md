# Syndicate Map Viewer

## Purpose

Make a map viewer for **Syndicate**, one of the best games ever made.

## Assumptions

- This repository and the tools have been used only from a Linux system, with the [Good Old Games version](https://www.gog.com/game/syndicate) of Syndicate, which comes with all files in uppercase. I run  the game via [DOSBOX](https://www.dosbox.com/), but there's no real need of that to use the tools.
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

```bash
pnpm viewer
```

**WIP**

This command starts a local web server and prints its address (`http://127.0.0.1:8080/` by default). Open that address in a browser. To use a different port, set the `PORT` environment variable, for example `PORT=8137 pnpm viewer`.

The page is a viewer and an editor for the tiles of a map and the entities of a level. It draws a map with [three.js](https://threejs.org/). It never changes a file in `data`. The Save command writes to `output/edited/`.

- Level: select a `GAMExx.DAT` file. The viewer loads the map that the level uses and draws the pedestrians, the vehicles and the objects (doors, windows, trees) of the level. Weapons that a pedestrian carries are not drawn.
- Map: select a `MAPxx.DAT` file to see only its tiles.
- Palette: select the `HPALxx.DAT` file that gives the colors.
- Zoom: use the mouse wheel, the `-`, `+` and `Fit` buttons, or the `-`, `+` and `0` keys. The zoom steps go from 12.5% to 800%.
- Pan: with the Inspect tool, drag the map. With an edit tool, hold the space key and drag, or drag with the middle or the right button.
- Tools: Inspect (`I`), Paint (`P`), Stack (`S`), Erase (`E`) and Eyedropper (`D`). Paint replaces the tile under the pointer with the selected tile. Stack puts the selected tile one level above the tile under the pointer. Erase writes the transparent tile 0. Eyedropper selects the tile under the pointer. Paint and Erase continue along a drag, and one drag is one undo step.
- Entities tool (`N`): click an entity of the level to select it. Drag it to move it at its altitude. With a selection, the arrow keys move it 32 units along a tile axis (one whole tile with `Shift`), `PageUp` and `PageDown` change its altitude by one level, `Delete` or `Backspace` deletes it, and `Escape` clears the selection.
- Tile palette: the panel on the right shows the 256 tiles. Click a tile to select it.
- Undo: `Ctrl` or `Cmd` + `Z`. Redo: `Ctrl` or `Cmd` + `Shift` + `Z`, or `Ctrl` + `Y`. Save: `Ctrl` or `Cmd` + `S`.
- Level slice: the `[` and `]` keys or the `-` and `+` buttons next to the level label set the highest altitude level that the page draws. Use it to see and edit the tiles inside a building.
- Entities: the Pedestrians, Vehicles and Objects checkboxes hide or show those entities.
- Status bar: it shows the tile or the entity under the pointer. The tile type comes from `COL01.DAT`. Without that file the bar shows no type.

The status bar shows if the editor can move or delete the selected entity, and the reason when it cannot. The editor refuses an edit that breaks a link of the level file. For example, it does not delete a vehicle that a scenario entry (a point of a path or a script) names.

Save writes the files that have changes: the map to `output/edited/MAPxx.DAT` and the level to `output/edited/GAMExx.DAT`. With no change, it writes a copy of each loaded file. After a save, the Map and Level selectors have a second entry for the file, for example `MAP01.DAT (edited)` and `GAME01.DAT (edited)`. A level uses the original of its map, unless the Map selector shows the edited copy of that map.

The editor cannot add an entity. No edited file was tested in the game.

The viewer needs these files in the `data` folder: `HBLK01.DAT`, `HSPR-0.DAT`, `HSPR-0.TAB`, `HFRA-0.ANI`, `HELE-0.ANI`, `COL01.DAT` (optional), and the map, palette and level files that you wish to see. The viewer decompresses RNC-compressed files when it loads them.

The address accepts parameters that set the first view, for example `http://127.0.0.1:8080/?game=GAME02.DAT&palette=HPAL01.DAT&zoom=2`.

The vertical position of the sprites on the tiles comes from visual comparison, not from documentation. An error of 1 or 2 pixels is possible.

![GAME02 in the level viewer](doc/level-viewer-screenshot.png)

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
