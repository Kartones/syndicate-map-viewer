# Limits of the game data and of the level viewer

## How to read this document

This document lists the limits that a level editor must respect. A limit has one of three sources, and each list names its source:

- Format: the file format makes a larger value impossible, for example because a number has only one byte.
- Measured: the value is the largest that the 59 map files and the 60 level files of the Good Old Games version of the game use. The format permits more, but no game file proves that the game engine accepts more.
- Not verified: the value comes from the libsyndicate documentation or from reasoning, and this project did not test it.

No limit in this document was tested in the game itself. To know that the game accepts a changed file, run the game with that file.

The file formats are in [input-files.md](input-files.md). The design of the viewer is in [architecture.md](architecture.md).

## Limits of a map

- Map size, measured: each of the 59 maps has 128 columns on the x axis, 96 columns on the z axis and 12 altitude levels.
- Map size, from the code of the game: the size is fixed at 128 x 96 columns and 12 levels. The game does not read the three sizes in `MAPxx.DAT`, and a map of a different size does not work.
- Different stacks in a map, from the code of the game: 2999 at most, because the game loads the map file into a buffer of 85152 bytes. `MAP06.DAT` has 2673.
- Map size, note: the libsyndicate documentation says that each map is 128 x 128 tiles. That is the size of the table of entities in the level file. The maps have 96 rows, and the largest entity position in the 60 levels is column 126, row 95.
- Tile types, format: a tile number is one byte, so a map can use 256 different tiles. `HBLK01.DAT` holds exactly 256 tiles, and the maps use numbers up to 255. There is no free tile number for a new tile.
- Tile images, format and measured: a tile is 64 x 48 pixels with 16 colors and one transparency bit for each pixel. `HBLK01.DAT` stores 986 different subtiles of 32 x 16 pixels for the 1536 subtile positions.
- Transparent tiles, measured: five tiles are fully transparent: 0, 1, 2, 3 and 4. Their types in `COL01.DAT` are 0, 16, 5, 0 and 0. In the maps of the game, tile 0 is the usual tile at level 0, and tile 3 is the most frequent transparent tile above a visible tile. The Erase tool writes tile 0. The game treats them in different ways: tile 0 has no floor, tile 2 is an invisible floor, tile 3 is open air, and the game does not draw an entity that is in a tile 4.
- Tile set, measured: the game has one tile file, `HBLK01.DAT`, for all the maps.
- Number of maps, format: a level names its map with a number of 2 bytes, and the file name has two digits (`MAP01.DAT` to `MAP99.DAT`). The game has 59 map files, and the 60 levels use 53 of them.

## Limits of a level

A level file (`GAMExx.DAT`) has a fixed size of 116010 bytes. Each kind of entity has an array with a fixed number of slots. A level cannot hold more entities of a kind than the array has slots.

- Pedestrians: 256 slots (format). The largest use is 256, in `GAME50.DAT` (measured). The array is full in that level. The agents of the player are pedestrians and use slots of this array.
- Vehicles: 64 slots (format). The largest use is 19, in `GAME06.DAT` (measured).
- Objects, such as doors, windows and trees: 400 slots (format). The largest use is 305, in `GAME43.DAT` (measured).
- Weapons: 512 slots (format). The largest use is 102, in `GAME99.DAT` (measured). A weapon that a pedestrian carries also uses a slot.
- Effects, such as flames and shots: 256 slots (format). No level file uses a slot (measured). The game fills this array while it runs (from the code of the game).
- Scenario entries, the steps of the scripts of pedestrians: 2048 slots of 8 bytes (format). The game handles the step types 1 to 11 (from the code of the game). The largest use is 172, in `GAME31.DAT` (measured).
- Objectives: 8 slots (from the code of the game). The largest use is 5 (measured).
- Task records of the computer players: 128 slots of 15 bytes (from the code of the game). The largest use is 29, in `GAME30.DAT` (measured).
- Players: 8 at most (from the code of the game). Player 0 is the human player. The agents of player `p` start at the first pedestrian of group 2 at or after slot `8p`, so the first 64 pedestrian slots are for agents. The game deletes each of the slots 0 to 7 that is not in the squad of the human player.
- A level file has no mission timer, no reward and no difficulty value (from the code of the game). The setup bytes and the task records control the strength of the computer players.
- View: the level file holds the limits of the view position. The player cannot scroll outside them, so an entity outside the visible area cannot be seen in the game.
- Weapons of one pedestrian: 8 at most (from the code of the game). The largest number in the files is 6, in `GAME91.DAT`, and the editor does not give a ninth weapon.
- Squad: 4 agents (from the code of the game).
- Positions: the game wraps a position outside the columns 1 to 126 and the rows 1 to 94 (from the code of the game). Do not put an entity on the border columns and rows.

Limits of the fields of an entity:

- Position, format: `tileI` and `tileJ` are numbers of 2 bytes with 256 units for each tile. Thus the largest column or row is 255, and a position has 256 steps inside one tile. The table of 128 x 128 entries limits the useful range to 0 to 127.
- Altitude, format: `tileK` is a number of 2 bytes with 128 units for each level.
- Altitude, measured: the maps have 12 levels, but 109 of the 16653 entities in the 60 levels have an altitude of level 12 or more. 101 of them, in 3 files, are at level 13 or more, which is above the top of the highest tile. The largest is level 31. The meaning of these values is not known. One possible cause is that the game stores entities that are not on the map there. The editor accepts an altitude from 0 to 1536, the top of the highest tile. 8 of the 109 entities are at exactly 1536, and the other 101 are above it.
- Animation and frame, format: an entity names its frame and its animations with numbers of 2 bytes. The files hold 8948 frames and 1970 animations (measured), so a valid frame index is below 8948.
- Links, format: an entity points to a different entity with a number of 2 bytes, which is the offset in the file minus 32774. Thus a link can reach an offset up to 98309. This range covers the pedestrians, the vehicles, the objects, the weapons and the effects. It also covers the first part of the scenario array.
- Orientation, measured: the value 0 to 255 is a full turn. A pedestrian has 8 drawn directions of 32 units each. Each vehicle in the files uses 0, 64, 128 or 192.
- Health, measured: a number of 2 bytes with a sign. The ranges in the files are -13 to 20 for a pedestrian, -1 to 600 for a vehicle, -2 to 100 for an object, and 0 to 9999 for the ammunition of a weapon. The editor accepts only these ranges.
- Number of levels, measured: the game has the files `GAME01.DAT` to `GAME50.DAT` and `GAME90.DAT` to `GAME99.DAT`. The file name has two digits.

## Limits of the graphics

- Colors, format: a palette file holds 256 colors with 64 levels for each of red, green and blue. A tile or an in-game sprite pixel uses 4 bits, so it can only use the first 16 colors of the palette.
- Palettes, measured: the game has 5 in-game palettes, `HPAL01.DAT` to `HPAL05.DAT`.
- Sprite size, format: the width and the height of a sprite are one byte each, so a sprite is 255 x 255 pixels at most. The largest sprite in `HSPR-0.TAB` is 64 pixels wide and the tallest is 83 pixels (measured).
- Frame size, format: the width and the height of a frame are one byte each. The largest frame in `HFRA-0.ANI` is 128 pixels wide and the tallest is 121 pixels (measured).
- Number of sprites, format: an element names its sprite with an offset of 2 bytes into `HSPR-0.TAB`, where each entry is 6 bytes. Thus an element can reach 10922 sprites. The file has 1802 sprites (measured).
- Number of frames and elements, format: an index is 2 bytes, so 65535 at most. The index 0 means "end of the list". The files have 8948 frames and 10486 elements (measured).

## Limits of the viewer and editor

These limits belong to this project, not to the game.

- The editor changes tiles, and it moves, deletes and clones entities. It sets the direction and the health, gives and removes weapons, moves a walk step of a script and sets the target of an objective. It adds an entity only as a clone of an entity of the level. A clone has no weapon, no vehicle and no script. A clone of a pedestrian with a script stands, or walks around when bit 16 of byte 11 is set. A clone of a dead body stays dead. It adds, removes and changes the steps of a script, the objectives, the orders of the computer players and the setup bytes. It puts a pedestrian in a vehicle and takes it out.
- A turn changes the picture of a pedestrian, a vehicle and an object. The editor refuses a turn of a weapon, a traffic light, an object with one picture, an object of the subtypes 11, 17 and 28, and a vehicle of a train.
- The editor draws an entity that the game hides (in a tile 4, or with the "not drawn" flag) with a blue tint, or hides it with the Hidden in the game option.
- The editor refuses to move or turn one vehicle of a train.
- The editor refuses to remove the weapon that a pedestrian holds.
- The editor refuses to move a pedestrian whose weapon is not at its position. Three pedestrians in the game files are like this.
- The editor refuses to move a carried weapon alone. It moves with its owner.
- The Block tool copies whole stacks and no entity. The copy is lost when the page loads again.
- The highlights of the Fill tool and the Block tool draw over the buildings in front of them.
- No edited file was tested in the game.
- The editor refuses to delete an entity that a link field, a scenario entry or an objective names, and an entity that names a different entity. In `GAME01.DAT`, 31 of the 38 drawn entities can be deleted and all 38 can be moved.
- The editor refuses to move a pedestrian that is inside a vehicle. A vehicle moves with the pedestrians inside it. The editor also refuses to move an entity whose list has broken links or that a second list names. The same is true for an entity when a second list names the entity after it.
- The editor does not put a pedestrian of the slots 0 to 7 in a vehicle, and it does not put a pedestrian in a train, in a wreck or in a vehicle that burns. The game files have no pedestrian in a train car.
- A new script starts with the field at offset 88 equal to 0, like 15 of the 66 pedestrians with the status 1 in the game files. The other 51 hold 1 there, and it is not known which value the game needs.
- The editor cannot delete the script of a dead pedestrian.
- The editor refuses a clone of a pedestrian inside a vehicle, of a vehicle that carries a pedestrian and of a carried weapon. It also refuses a clone when the array of the kind has no free slot. A slot that a list or a link names is not free, also when each of its bytes is 0. Only `GAME50.DAT` has no free pedestrian slot.
- A clone keeps each byte of its source that the editor does not understand, such as the health and the group. The effect in the game of one more pedestrian of a group is not known.
- A moved entity must stay inside the map, and it cannot go to a tile of the border columns 0 and 127 or the border rows 0 and 95. 16 pedestrians of 5 game files are on the border.
- A move does not change the scenario entries of the entity. A pedestrian or a vehicle with a path keeps its old path points, and the result in the game is not known.
- A moved entity becomes the first entity in the list of its new tile. The effect of the order in a list on the game is not known.
- The undo history keeps 200 steps.
- The viewer plays the animations on request, with 250 ms for each frame. The speed of the game is not known.
- The vertical position of an entity on the tiles (`ENTITY_ANCHOR_Y` = 16 pixels) is the value that the code of the game uses.
- The depth order of an entity against the tiles is an approximation. A wide sprite, such as a car, can lose pixels where it reaches two rows forward.
- The viewer does not draw a weapon that has an owner, and it does not draw effects. In `GAME01.DAT` all 6 weapons have an owner, so no weapon is on the screen. No weapon on the ground was checked by eye.
- The viewer does not draw an entity whose frame has no size. In `GAME02.DAT` this is 1 of 350 entities.
- The editor reads the scenarios and the objectives, and it names each of the 11 step types that the game handles. It moves a walk step only.
- The viewer uses `HSPR-0.DAT` only. The game also has `HSPR-1.DAT`, which the viewer does not load.
- The editor selects the palette of a level when the user selects the level: the palette number is the level number modulo 5, plus 1, and `HPAL01.DAT` for the levels 90 to 99. For level 50 the palette stays, like in the game. The user can select a different palette, and no file saves the choice.
- The check report warns when a pedestrian slot from 0 to 7 holds no agent, and it lists an agent in a slot above 63. A clone of a pedestrian never goes to the slots 0 to 7, unless its source is in one of them.
- The editor changes the setup of the computer players and the task records. It shows the view limits and does not change them.
- Orders: a level holds 127 task records in lists and one default order (from the code of the game).
- A wait step of a script takes a count from 1 to 500 (from the code of the game). The scenario array has 2047 entries for steps, and each game file has 1875 or more free entries.
- The Walkable overlay uses the floor function of the game. It fits 7664 of the 7804 pedestrians that walk on the map (98%). The editor leaves out two special cases of the step rule of the game.
- The minimap and the Go to field use the ground plane of level 0. The ground of most maps is level 1, so the place is half a column off.
- The zoom has 7 fixed steps: 12.5%, 25%, 50%, 100%, 200%, 400% and 800%.
- The server listens on `127.0.0.1` only. It answers `GET` and `HEAD` requests and the `PUT` request that saves an edited map or level. It refuses a request with a `Host` header that is not its own address, and it does not serve a file through a symlink that leads out of the repository.
- The modules that need a browser have no unit test. They were checked in headless Chrome. No test ran in Firefox or Safari.
- The RNC decompressor has unit tests for its checksum and for a stream without compressed data only. Its main path is checked through the real game files, which decompress to the expected sizes.

## What a level editor must respect

To write a level file that the game can load, the editor must respect these rules. The first three rules come from the format. The last two are not verified.

1. Keep the file size at 116010 bytes and each array at its offset.
2. Do not use more slots than an array has: 256 pedestrians, 64 vehicles, 400 objects, 512 weapons.
3. Keep each position inside the columns 1 to 126 and the rows 1 to 94.
4. Keep the table of 128 x 128 entries and the links between entities correct. Each entity in use in the 60 level files is in the list of a tile, so the game probably uses the lists to find and draw the entities.
5. Keep the unknown parts of the file as they are. Their meaning is not known, and a change can break the level.
