# Architecture of the level viewer

## Purpose and scope

The level viewer is a web page that draws a Syndicate level in the browser. It is the first step of a level editor. At this time it only reads the game files. It does not change or write a file.

The viewer draws two kinds of content. The first kind is the map, which is a grid of tiles (small pre-drawn images of ground, walls and roofs). The second kind is the entities of a level (the pedestrians, vehicles and objects that the level file places on the map).

The related documents are [input-files.md](input-files.md), which describes each game file, and [limits.md](limits.md), which lists the limits of the game data and of the viewer.

## Overview of the layers

The code has five layers. A layer only imports from the layers below it. No module imports a module that imports it back.

```
web/        browser page: three.js, DOM, and the pure logic of the view
tools/      local web server (node:http)          exporters/   png and gif writers (jimp, gifenc)
readers/    read a file from disk with node:fs, then call a parser
parsers/    bytes in, data out. No node:fs, no DOM, no dependency
entities/   data shapes and pixel decoding (tile, subtile, sprite, frame)
constants.js, utils/assert.js
```

The split between `parsers/` and `readers/` is the main design decision. A parser is a pure function (a function that only uses its arguments and has no side effect). It receives a `Uint8Array` and returns data. For this reason the same parser runs in Node.js and in the browser. A reader is a small Node.js function that reads a file from the `data` folder and gives the bytes to a parser. The browser does not load the readers. It gets the bytes with `fetch` in `web/data-loader.js`.

The exporters (`exporters/*.js`) and the viewer are two clients of the same parsers and entities. For example, `entities/sprite-frame.js` builds one animation frame from its sprite parts, and both `exporters/animation-exporter.js` and `web/level-entities.js` call it.

## The local web server

The command `pnpm viewer` runs `tools/serve.js`, which listens on `127.0.0.1` only. The server uses the built-in `node:http` module and has no dependency. There is no bundler (a tool that merges source files into one file for the browser). The browser loads the source files as ES modules, and an import map in `web/index.html` tells the browser where the `three` package is.

The server has three parts:

- `tools/serve.js` starts the listener.
- `tools/request-handler.js` answers a request. It accepts only `GET` and `HEAD`. It also answers `GET /api/files` with the lists of map, palette and level files in the `data` folder.
- `tools/static-paths.js` decides which file a URL path can read. It holds an allow-list: `/`, `/web/`, `/parsers/`, `/entities/`, `/utils/`, `/constants.js`, `/node_modules/three/build/` and `/data/`. It refuses a path that goes up a folder (`..`) and a path segment that starts with a dot.

## Data flow in the browser

`web/main.js` connects the parts. It runs these steps when the page opens:

1. It asks the server for the file lists (`/api/files`) and fills the Level, Map and Palette selectors (`web/toolbar.js`).
2. It loads `HBLK01.DAT` and parses the 256 tiles (`parsers/tile-parser.js`).
3. It loads the selected palette (`parsers/palette-parser.js`).
4. It loads the scene (`web/scene-loader.js`). Without a level, the scene is the selected map. With a level, the scene loader parses the `GAMExx.DAT` file (`parsers/game-parser.js`), reads the map number from it, loads that map (`parsers/map-parser.js`), loads the sprite files one time (`web/sprite-data.js`), and builds the frame of each entity (`web/level-entities.js`).
5. It gives the tiles, the palette and the scene to the viewer (`web/viewer.js`).

`web/data-loader.js` decompresses a file when the file is RNC-compressed (RNC is the compression format of the original game files). Thus the viewer accepts compressed and decompressed files.

Two small helpers protect the loading. `web/latest-only.js` drops the result of an old load when the user selects a new item before the old load ends. `web/load-once.js` shares one load between all callers and tries again after a failed load.

## How the viewer draws

The viewer keeps the original pixels of the game. It does not build 3D models. Each tile and each entity is one flat rectangle (a quad) with a part of a texture on it. The camera is orthographic (it has no perspective), and one unit of the scene is one pixel of the original art.

The drawing has these parts:

- `web/tile-atlas.js` paints the 256 tiles into one image of 1024 x 768 pixels with the colors of the selected palette. This image is the tile atlas (one texture that holds many small images). The module also finds the tiles that are fully transparent, and the viewer does not draw them.
- `web/sprite-atlas.js` packs the frames that the entities of the level use into a second atlas.
- `web/map-instances.js` computes one quad for each visible tile of the map: its position on the screen, its depth, and its rectangle in the tile atlas.
- `web/entity-instances.js` computes the same data for each entity.
- `web/quad-geometry.js`, `web/quad-material.js` and `web/quad-layer.js` hold the three.js code. One layer type draws all its quads in one draw call with instancing (the graphics card draws the same quad many times with different data for each copy). The viewer has two layers: one for tiles and one for entities.
- `web/map-renderer.js` owns the three.js renderer, the camera and the two layers.

The shader (the small program that runs on the graphics card) writes the palette color without a color conversion, and it does not draw a transparent pixel. A change of palette only paints the two atlases again. A change of map or level only computes the quads again.

## The isometric projection

The projection is the same as in `exporters/map-exporter.js`. A tile image is 64 x 48 pixels. A tile at column `x`, row `z` and altitude level `y` has its top left corner at this position, in pixels, with the vertical axis down:

```
screenX = (x - z) * 32 + zSize * 32
screenY = (x + z) * 16 - y * 16
```

An entity has finer coordinates: 256 units for one tile and 128 units for one altitude level. Its anchor point is at this position:

```
screenX = (tileI - tileJ) / 8 + zSize * 32 + 32
screenY = (tileI + tileJ) / 16 - tileK / 8 + 16
```

The last number of the second formula is 16. It is the constant `ENTITY_ANCHOR_Y` in `web/constants.js`. This value comes from a visual comparison of doors, windows and cars with the tiles. No document gives this value. An error of 1 or 2 pixels is possible.

## Depth order

The graphics card needs a depth value for each quad to decide which pixel is in front. A larger depth key is nearer to the viewer.

A tile uses the key `(x + z) * 1.5 + y`. This key gives the same order as the paint order of the exporter for each pair of tiles that overlap on the screen. `web/constants.js` holds the short proof as a comment. An automated comparison of the viewer with `output/maps/MAP01.DAT-HPAL01.png` found 0 different pixels.

An entity uses the key `(tileX + tileZ) * 1.5 + level + 0.75`. With this key the entity is in front of the floor below it and of the floor of the next row. It is behind a tile above it in its own column and behind a wall in the next row. This rule is an approximation. A wide sprite, such as a car, can lose pixels where it reaches two rows forward.

## View state and input

`web/view-state.js` holds the pure logic of the view: the zoom steps (12.5% to 800%), the zoom around a point, the zoom that fits the map in the window, the URL parameters and the keyboard keys. `web/controls.js` connects the mouse and the keyboard to this logic. The viewer draws a new image only after a change. It does not run a permanent animation loop.

## Tests

The command `pnpm test` runs the tests with the built-in Node.js test runner. The tests cover the parsers, the entities, the server path rules, the request handler and the pure logic in `web/`. The modules that need a browser (`web/main.js`, `web/viewer.js`, `web/map-renderer.js`, `web/controls.js`, `web/toolbar.js` and the `web/quad-*.js` files) have no unit test. They were checked with a headless Chrome session (a browser without a window) that loaded levels, used the zoom controls and saved screenshots.

## What an editor needs next

These parts do not exist yet:

- A writer for `GAMExx.DAT`. The parser reads only the fields that the viewer needs.
- Selection of an entity or a tile with the mouse. Each quad has a known screen rectangle, so the inverse of the projection can find it.
- A way to save a file. The server refuses each request that is not `GET` or `HEAD`.
- The rest of the level data: scenarios (the paths and scripts of pedestrians) and objectives.
