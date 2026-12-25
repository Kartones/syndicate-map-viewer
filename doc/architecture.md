# Architecture of the level viewer and editor

## Purpose and scope

The level viewer is a web page that draws a Syndicate level in the browser. It is also an editor for the tiles of a map and for the entities of a level. It reads the game files and never changes them. It writes only to the folder `output/edited/`.

The viewer draws two kinds of content. The first kind is the map, which is a grid of tiles (small pre-drawn images of ground, walls and roofs). The second kind is the entities of a level (the pedestrians, vehicles and objects that the level file places on the map).

The related documents are [input-files.md](input-files.md), which describes each game file, and [limits.md](limits.md), which lists the limits of the game data and of the viewer.

## Overview of the layers

The code has five layers. A layer only imports from the layers below it. No module imports a module that imports it back.

```
web/        browser page: three.js, DOM, and the pure logic of the view
web/editor/ edit tools, picking, undo history
tools/      local web server (node:http)          exporters/   png and gif writers (jimp, gifenc)
readers/    read a file from disk with node:fs, then call a parser
parsers/    bytes in, data out, and data in, bytes out (map-writer.js). No node:fs, no DOM, no dependency
entities/   data shapes and pixel decoding (tile, subtile, sprite, frame)
constants.js, utils/assert.js
test-support/ builders for the tests. The server does not serve this folder or a *.test.js file
```

The split between `parsers/` and `readers/` is the main design decision. A parser is a pure function (a function that only uses its arguments and has no side effect). It receives a `Uint8Array` and returns data. For this reason the same parser runs in Node.js and in the browser. A reader is a small Node.js function that reads a file from the `data` folder and gives the bytes to a parser. The browser does not load the readers. It gets the bytes with `fetch` in `web/data-loader.js`.

The exporters (`exporters/*.js`) and the viewer are two clients of the same parsers and entities. For example, `entities/sprite-frame.js` builds one animation frame from its sprite parts, and both `exporters/animation-exporter.js` and `web/level-entities.js` call it.

## The local web server

The command `pnpm viewer` runs `tools/serve.js`, which listens on `127.0.0.1` only. The server uses the built-in `node:http` module and has no dependency. There is no bundler (a tool that merges source files into one file for the browser). The browser loads the source files as ES modules, and an import map in `web/index.html` tells the browser where the `three` package is.

The server has these parts:

- `tools/serve.js` starts the listener.
- `tools/request-handler.js` answers a request. It accepts `GET` and `HEAD`, and `PUT /api/edited/<name>` to save an edited map or level. It also answers `GET /api/files` with the lists of map, palette and level files in the `data` folder and in the `output/edited` folder. The lists hold regular files only.
- `tools/static-paths.js` decides which file a URL path can read. It holds an allow-list: `/`, `/web/`, `/parsers/`, `/entities/`, `/utils/`, `/constants.js`, `/node_modules/three/build/` and `/data/`. It refuses a path that goes up a folder (`..`) and a path segment that starts with a dot.
- `tools/edited-files.js` writes the body of a `PUT` request to `output/edited/<name>` and lists the files of that folder.
- `tools/send-file.js` sends a file. It opens the file one time, so the length and the bytes are always of the same file, also when a save replaces the file at that moment.
- `tools/root-folder.js` refuses a symlink that leads out of the repository, for a read and for a save. The symlink `node_modules/three` stays inside the repository, so it works.
- `tools/own-host.js` decides if the `Host` header is the address of the server.
- `tools/map-body.js` decides if the body of a save is a map file.
- `tools/parse-port.js` reads the `PORT` variable. If the value is not an integer from 1 to 65535, the server prints one line and stops.

The `Host` header of each request must be `127.0.0.1` or `localhost` with the port of the server. If it is not, the server answers 403. This rule stops DNS rebinding, where a web page from a different site uses its own host name for `127.0.0.1` to read from the server. Each answer of the request handler has the headers `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

The save request is the only request that writes to the disk, so it has strict rules. The name must be `MAP` or `GAME` + two digits + `.DAT`. A level body must have exactly 116010 bytes. A map body must have the header of a 128 x 96 x 12 map and the full offset table, and each offset must point to a whole stack inside the body. The body must have the content type `application/octet-stream` and must not be larger than 196620 bytes, which is the size of a map where no two columns share a stack. If the request has an `Origin` header, it must be the same address as the `Host` header. This rule and the `Host` rule stop a web page from a different site that tries to write to the local disk. The server writes a temporary file and then renames it, so a failed write does not leave half a file.

## Data flow in the browser

`web/main.js` connects the parts. It runs these steps when the page opens:

1. It asks the server for the file lists (`/api/files`) and fills the Level, Map and Palette selectors (`web/toolbar.js`).
2. It loads `HBLK01.DAT` and parses the 256 tiles (`parsers/tile-parser.js`). It also loads the tile types from `COL01.DAT` (`parsers/col-parser.js`) if the file is there.
3. It loads the selected palette (`parsers/palette-parser.js`).
4. It loads the scene (`web/scene-loader.js`). Without a level, the scene is the selected map. With a level, the scene loader parses the `GAMExx.DAT` file (`parsers/game-parser.js`), reads the map number from it, loads that map (`parsers/map-parser.js`), loads the sprite files one time (`web/sprite-data.js`), and builds the frame of each entity (`web/level-entities.js`).
5. It gives the tiles, the palette and the scene to the viewer (`web/viewer.js`).

`web/data-loader.js` decompresses a file when the file is RNC-compressed (RNC is the compression format of the original game files). Thus the viewer accepts compressed and decompressed files.

Three small helpers protect the loading. `web/latest-only.js` drops the result of an old load when the user selects a new item before the old load ends. `web/load-once.js` shares one load between all callers and tries again after a failed load. `web/load-together.js` holds the palette and the scene of a new level until both loads end, so that they appear in one frame.

`web/style.css` puts the bars, the panels, the check report, the minimap and the status bars in one grid next to the tile palette. A bar that wraps moves the parts below it.

## How the viewer draws

The viewer keeps the original pixels of the game. It does not build 3D models. Each tile and each entity is one flat rectangle (a quad) with a part of a texture on it. The camera is orthographic (it has no perspective), and one unit of the scene is one pixel of the original art.

The drawing has these parts:

- `web/tile-atlas.js` paints the 256 tiles into one image of 1024 x 768 pixels with the colors of the selected palette. This image is the tile atlas (one texture that holds many small images). The module also finds the tiles that are fully transparent, and the viewer does not draw them.
- `web/sprite-atlas.js` packs the frames that the entities of the level use into a second atlas.
- `web/map-instances.js` computes one quad for each visible tile of the map: its position on the screen, its depth, and its rectangle in the tile atlas.
- `web/entity-instances.js` computes the same data for each entity.
- `web/quad-geometry.js`, `web/quad-material.js` and `web/quad-layer.js` hold the three.js code. One layer type draws all its quads in one draw call with instancing (the graphics card draws the same quad many times with different data for each copy). The viewer has seven layers of quads: the tiles, the entities, the entities that the game does not draw, the walkable tiles, the road tiles, the highlight and the selection. An eighth layer (`web/overlay-layer.js`) draws the lines and the markers.
- `web/map-renderer.js` owns the three.js renderer, the camera, the eight layers and the two atlas textures. The layers of one atlas share its texture. `web/atlas-size.js` raises an error when an atlas is larger than the texture limit of the device, and `web/camera-depth.js` computes the camera planes from the depth of all layers.

The shader (the small program that runs on the graphics card) writes the palette color without a color conversion, and it does not draw a transparent pixel. A change of palette only paints the two atlases again. A change of map or level only computes the quads again.

## The isometric projection

`web/projection.js` holds the projection of tiles and entities and its inverse. The modules that compute the quads, the picking code and the Entities tool use it. The projection is the same as in `exporters/map-exporter.js`. A tile image is 64 x 48 pixels. A tile at column `x`, row `z` and altitude level `y` has its top left corner at this position, in pixels, with the vertical axis down:

```
screenX = (x - z) * 32 + zSize * 32
screenY = (x + z) * 16 - y * 16
```

An entity has finer coordinates: 256 units for one tile and 128 units for one altitude level. Its anchor point is at this position:

```
screenX = (tileI - tileJ) / 8 + zSize * 32 + 32
screenY = (tileI + tileJ) / 16 - tileK / 8 + 16
```

The last number of the second formula is 16. It is the constant `ENTITY_ANCHOR_Y` in `web/constants.js`. The code of the game uses the same formula and the same number.

## Depth order

The graphics card needs a depth value for each quad to decide which pixel is in front. A larger depth key is nearer to the viewer.

A tile uses the key `(x + z) * 1.5 + y`. This key gives the same order as the paint order of the exporter for each pair of tiles that overlap on the screen. `web/constants.js` holds the short proof as a comment. An automated comparison of the viewer with `output/maps/MAP01.DAT-HPAL01.png` found 0 different pixels.

An entity uses the key `(tileX + tileZ) * 1.5 + level + 0.75`. With this key the entity is in front of the floor below it and of the floor of the next row. It is behind a tile above it in its own column and behind a wall in the next row. This rule is an approximation. A wide sprite, such as a car, can lose pixels where it reaches two rows forward.

## Editing

The map in memory is immutable (the code never changes it in place). `entities/map-edit.js` has the function `setTile`, which returns a new map with one changed column. The other columns are shared with the old map, so an edit is fast and an old map stays valid for undo.

The editor has these parts, all in `web/editor/`:

- `picking.js` finds the tile or the entity under the pointer. It inverts the projection. For each altitude level, at most 3 tiles have the point inside their image. The tile with the largest depth key that has an opaque pixel under the point wins, so a click goes through the transparent part of a tile.
- `history.js` holds the undo and redo lists. One gesture, for example one drag that paints many tiles, is one undo step. The history keeps 200 steps and knows if the map is different from the last saved map.
- `entities/map-block.js` fills a rectangle of columns, and it copies and stamps a block of stacks. Each of these edits returns one new map. The Fill tool and the Block tool use it. A tool can also give a preview (a list of tile images to highlight during its gesture).
- `stroke.js` computes the points between two pointer positions, so a fast drag does not leave gaps.
- `hover-info.js`, `palette-grid.js` and `shortcuts.js` hold the text of the status bar, the layout of the tile palette and the keyboard keys. `describeKeyPress` in `shortcuts.js` decides which keys go to the editor. In a form field, only the save key does.
- `editor-state.js` is a state machine with no DOM code. Its function `updateEditor(state, event, context)` receives an event as plain data, for example a press of the pointer or a key action, and returns the new state and the effects. An effect is a save, the news that a save ended, or a request to show an entity in the center of the view. The rules of the editor are here and have unit tests. For example, the state machine decides if a press of the pointer moves the view or edits, and it makes the `Escape` key close the help, then the check report, before it clears the selection. During a gesture, the state machine ignores a tool change, a level key, a save and a second press.
- `editor-view.js` describes what the page shows for a state: the highlight, the selection, the notices and the state of each button. During a gesture, the view uses the tool of the gesture.
- `editor.js` is a thin controller. It gives each event to the state machine, shows the result through the viewer and the DOM, and writes the files of a save. `editor-ui.js` and `tile-palette.js` hold the DOM code.
- A tool is one module in `web/editor/tools/` made with `defineTool` (`tools/tool.js`), one entry in the list of `web/editor/tools.js` and one hint in `web/hints.js`. The button and the key of the tool come from its definition. `entity-actions.js` holds the edits of the selected entity from the keyboard.

After an edit, the viewer computes the tile quads again in the next frame. The measured time is 1.5 ms for the largest map (26435 quads), in headless Chrome.

`parsers/map-writer.js` turns the map into the bytes of a `MAPxx.DAT` file. Its output is equal, byte for byte, to the original file for each of the 59 maps of the game. A test makes sure of this when the map files are in the `data` folder.

## Editing a level

The level in memory is the bytes of the `GAMExx.DAT` file. The editor derives the entities from these bytes after each edit. For this reason a save with no edit writes the original bytes, and each part of the file that the editor does not understand stays as it is.

- `parsers/game-layout.js` describes the level file: the arrays, the offsets of the fields and the link fields. The parser, the link code and the edit code use it. `parsers/map-format.js` does the same for the header of a map file.
- `parsers/game-links.js` reads the lists of entities. The level file has a table with one entry for each tile, and each entry names the first entity on that tile. The entities of one tile form a list through their next and previous links. The module also finds each field in the file that names an entity, and its function `validateLevelLinks` lists the places where the lists break the rules.
- `parsers/game-edit.js` has `moveEntity` and `deleteEntity`. Each function returns new bytes. A move writes the new position. If the tile changes, the move also takes the entity out of the list of the old tile and puts it first in the list of the new tile. A delete takes the entity out of its list and writes zero to its slot.
- `cloneEntity` in the same module copies each byte of a slot to the lowest free slot of the same array. Then it writes the position, sets the link fields and the script fields of the copy to 0, gives a pedestrian that had a script the default status of the game, and puts the copy first in the list of its tile. A free slot is all zero, and no table entry, no next link and no known link field names it.
- `checkMove`, `checkDelete` and `checkClone` in the same module decide if an edit is safe. `moveEntity` also moves the weapons that a pedestrian carries.
- `parsers/direction.js` holds the rules that connect the direction of an entity to its animation and its frame. `parsers/game-vehicles.js` and `parsers/game-objects.js` hold the picture rules of the game for a vehicle and an object. `parsers/game-trains.js` finds the vehicles of a train. `parsers/game-fields.js` has `setEntityField` and `checkEntityField` for the direction and the health.
- `parsers/game-weapons.js` reads the weapons that a pedestrian carries and has `giveWeapon` and `removeWeapon`.
- `parsers/game-scripts.js` reads the script of a pedestrian. `parsers/game-objectives.js` reads the objectives and has `setObjectiveTarget`.
- `web/editor/panels.js` describes the fields and the weapons of the selected entity. The other panels are plain data: `seat-panel.js`, `script-panel.js`, `objectives-panel.js`, `orders-panel.js` and `difficulty-panel.js`. `panel-nodes.js` turns this data into nodes with keys, and `patch-nodes.js` changes the page in place. The element of a control stays on the page while its key stays, so it keeps the focus and the press of the pointer. `panel-form-ui.js` handles the events and sends the edits. `panels-ui.js` shows the panel of the selected tab. The editor builds only the data of the open panel.
- `web/editor/level-edits.js` holds one table of the edits that the panels send as plain data. The state machine commits each one as one undo step. A button can arm an edit, and the next click on the map sends it with the position. Each `*-edits.js` file exports its edit types as constants. `plan-change.js` holds the helper that applies or refuses an edit, and `place-text.js` reads a typed place for the panels and for the Go to field.
- `web/editor/panel-overlays.js` joins the markers of the panels. A marker with an edit can be dragged with the Entities tool.
- `parsers/game-lists.js` holds the checks and the writes that keep the lists of entities correct. `parsers/game-occupants.js` has `enterVehicle` and `leaveVehicle`. `parsers/game-tasks.js` reads and writes the task records and has `validateTaskRecords`. `parsers/game-setup.js` reads and writes the setup bytes. `parsers/game-script-edit.js` has the script edits and `validateScripts`. `parsers/game-lists.js` also has `isInsideMap` and `FILE_MAP_SIZE`, the one rule for a valid position. `parsers/game-status.js` holds the statuses of a pedestrian and the rule for the default status. `parsers/game-bytes.js` makes sure that a level has exactly 116010 bytes.
- `web/editor/level-overlay.js` describes the lines, the markers and the rings of the scripts and the objectives. `web/overlay-geometry.js` turns them into triangles: a line is a quad of 3 pixels, or of its own width, over a dark quad that is 2 pixels wider, and the parts of the selected script come last. `web/overlay-layer.js` draws them with three.js over the map.
- `parsers/game-info.js` reads the view limits and lists the slots of the agents of the computer players. `parsers/game-names.js` holds the names of the subtypes, the groups and the flags, and the entity panel shows them. The names of the target bits are in `parsers/game-setup.js`.
- `web/view-limits.js` turns the view limits of the level into a rectangle for the overlay and for the minimap.
- `web/level-palette.js` gives the palette of a level by the rule of the game. `web/main.js` selects it when the user selects a level, unless the address has a `palette` parameter.
- `parsers/game-checks.js` holds the checks of a level as pure functions. `web/editor/level-report.js` builds the report one time for each state of the level and gives its texts.
- `entities/floor.js` holds the floor function of the game, and `web/walkable-tiles.js` finds the floor tiles and the road tiles of a map. Two tile layers tint them. `parsers/game-drawing.js` tells which entities the game does not draw, and a second entity layer draws them with a tint.
- `web/animation-frames.js` gives the frame of an entity at a step of its animation. The sprite atlas holds each frame of the loops in use. Its largest size is 1024 x 1265 pixels, for `GAME04.DAT`.
- `web/minimap.js` holds the data of the minimap, and `web/minimap-ui.js` draws it at most one time in 100 ms. `web/editor/go-to.js` reads the text of the Go to field.

The scene holds the frame of each direction that a turn can give: 8 for a pedestrian that follows the direction rule, 4 for a vehicle and 2 for an object. For this reason a turn shows at once, and the editor needs the file `HSTA-0.ANI` to open a level. `web/editor/entity-tools.js` turns a drag on the screen into a new position and builds the text that explains a refusal.

A state of the undo history is the map together with the level bytes. One state with a changed level is 116010 bytes, so 200 steps use 23 MB at most.

## Hints and help

`web/hints.js` and the modules of `web/hints/` hold the text of each hint and of the help panel. `web/hints-ui.js` writes the hints to the `title` and `aria-label` attributes of the controls, and `web/help-panel.js` shows the help panel. `CANVAS_LABELS` holds the `aria-label` of the map, which has no tooltip. The numbers in the hint texts come from the constants of the code and from the loaded tile set. A test reads `web/index.html` and fails when a button, a selector or a checkbox has no hint.

## View state and input

`web/view-state.js` holds the pure logic of the view: the zoom steps (12.5% to 800%), the zoom around a point, the zoom that fits the map in the window, the URL parameters and the keyboard keys. `web/controls.js` connects the mouse and the keyboard to this logic. Each wheel event gives one zoom step by the sign of its delta, with at most one step in 60 ms. `web/space-key.js` decides if the space key is down. `web/focus-return.js` decides if a click on a button moves the focus back to the canvas: a click of a pointer does, and a click from the keyboard does not. `web/view-clamp.js` keeps the center of the view on the map. The viewer draws a new image only after a change. With the Animate option, a timer asks for one image each 250 ms, but only while the page is visible and an entity of the level has an animation. When the browser restores a lost WebGL context, the viewer draws the image again.

## Tests

The command `pnpm test` runs the tests with the built-in Node.js test runner. The tests cover the parsers, the entities, the server path rules, the request handler and the pure logic in `web/`. The modules that need a browser (`web/main.js`, `web/viewer.js`, `web/map-renderer.js`, `web/controls.js`, `web/toolbar.js`, the `web/quad-*.js` files, `web/editor/editor.js`, `web/editor/editor-ui.js`, `web/editor/tile-palette.js`, `web/help-panel.js`, `web/hints-ui.js`, `web/overlay-layer.js`, `web/minimap-ui.js`, `web/editor/panels-ui.js`, `web/editor/panel-form-ui.js`, `web/editor/field-focus.js` and `web/editor/report-panel-ui.js`) have no unit test. These modules hold no rule of the editor. They were checked with a headless Chrome session (a browser without a window) that loaded levels, used the zoom controls and the edit tools, saved a map, opened it again and saved screenshots.

## What an editor needs next

These parts do not exist yet:

- An update of the scenario entries when an entity moves. A pedestrian or a vehicle with a path keeps its old path points.
- A test of an edited file in the game.
- The rest of the level data: scenarios (the paths and scripts of pedestrians) and objectives.
