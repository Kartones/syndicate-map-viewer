# Input files of the level viewer

## Where the facts come from

This document describes the game files that the level viewer and the exporters read. All the files come from the `DATA` folder of the original game. The numbers in this document come from three sources. The first source is the code in `parsers/`. The second source is the libsyndicate documentation. The third source is a measurement of the files of the Good Old Games version of the game. Where a fact comes only from the libsyndicate documentation and this project does not use it, the text says "not verified".

All the multi-byte numbers are little endian (the least significant byte is first), unless the text says a different order. An offset is a position in a file, in bytes, from the start of the file.

## Summary of the files

| File | Content | Parser | Used by the viewer |
| --- | --- | --- | --- |
| `MAPxx.DAT` | Tile numbers of one map | `parsers/map-parser.js` | Yes |
| `HBLK01.DAT` | Images of the 256 tiles | `parsers/tile-parser.js` | Yes |
| `HPALxx.DAT` | Color palette | `parsers/palette-parser.js` | Yes |
| `GAMExx.DAT` | Entities and rules of one level | `parsers/game-parser.js` | Yes, in part |
| `HSPR-0.TAB` | Position and size of each sprite | `parsers/sprite-parser.js` | Yes |
| `HSPR-0.DAT` | Pixels of each sprite | `entities/sprite.js` | Yes |
| `HFRA-0.ANI` | Animation frames | `parsers/ani-parser.js` | Yes |
| `HELE-0.ANI` | Sprite parts of each frame | `parsers/ani-parser.js` | Yes |
| `HSTA-0.ANI` | First frame of each animation | `parsers/ani-parser.js` | Yes, to turn a pedestrian |
| `COL01.DAT` | Type of each tile | `parsers/col-parser.js` | Yes, optional |
| `MISSxx.DAT` | Texts of a mission | None | No |

## RNC compression

Most of the original files are compressed with RNC (the compression format of the Pro-Pack tool from Rob Northen Computing). A compressed file starts with the bytes `52 4E 43 01` (the text "RNC" and the number 1). The header is 18 bytes. It holds the size after decompression (offset 4), the compressed size (offset 8), and two checksums (offsets 12 and 14). These header numbers are big endian.

`parsers/rnc-decompressor.js` decompresses a file and makes sure that the two checksums are correct. The viewer decompresses a file when it loads it. The exporters for maps, tiles and palettes do not. For these exporters, decompress the files first with `node tools/rnc-decompress.js data/<filename>`. The game also accepts decompressed files.

## MAPxx.DAT: the map

A map is a grid of columns. Each column is a stack of tile numbers, one for each altitude level.

| Offset | Size | Content |
| --- | --- | --- |
| 0 | 4 | Number of columns on the x axis |
| 4 | 4 | Number of columns on the z axis |
| 8 | 4 | Number of altitude levels (y axis) |
| 12 | 4 for each column | Offset of the stack of each column, without the 12 bytes of the header |
| after the table | 1 for each level | Tile numbers of each stack, from the lowest level to the highest |

The table has one entry for each column, row after row: the entry of column `x`, `z` is at index `x + z * xSize`. The parser adds 12 to each entry to get the position in the file. A tile number is an index into `HBLK01.DAT`. Each of the 59 maps of the game has 128 x 96 columns and 12 levels.

Columns with an equal stack share one stored stack: their table entries hold the same offset. The file stores each different stack one time, in the order of the first column that uses it, with no padding. For this reason the map files are only 49176 to 81240 bytes. The number of different stacks in a map is from 1 (`MAP15.DAT`) to 2673 (`MAP06.DAT`). `parsers/map-writer.js` writes this layout, and its output is equal to the original file for each of the 59 maps.

## HBLK01.DAT: the tile images

The file holds 256 tiles. A tile is an image of 64 x 48 pixels, made of 6 subtiles of 32 x 16 pixels: two columns and three rows. The subtiles 0, 1 and 2 are the left column from top to bottom, and the subtiles 3, 4 and 5 are the right column.

The file starts with a table of 1536 offsets of 4 bytes (6 for each tile), which is 6144 bytes. Each offset gives the position of one subtile in the file. An offset below 6144 means that the subtile is empty. Tiles can share a subtile: the file stores 986 different subtiles.

A subtile is 16 rows of 20 bytes. A row is 5 groups of 4 bytes. The first group holds the transparency bits. The next 4 groups hold the 4 bits of the color number, from the lowest bit to the highest. In each group, the first byte holds the 8 leftmost pixels, and the highest bit of a byte is the leftmost pixel. A transparency bit of 1 means that the pixel is transparent. The color number (0 to 15) is an index into the palette.

## HPALxx.DAT: the palette

A palette file is 768 bytes: 256 colors with one byte for red, one for green and one for blue. Each value is from 0 to 63. The parser multiplies it by 4 to get the range 0 to 252. The tiles and the in-game sprites use only the first 16 colors. The game has 5 palette files (`HPAL01.DAT` to `HPAL05.DAT`). The rule that connects a level to its palette is not known in this project, so the palette is not in the level file. The game program computes it: the palette number is the level number modulo 5, plus 1. For example, `GAME01.DAT` uses `HPAL02.DAT`. [level-file-research.md](level-file-research.md) has the evidence and the two special cases.

## GAMExx.DAT: the level

A level file is always 116010 bytes after decompression. It is a memory image of the level: fixed arrays at fixed offsets. An array slot that is not in use has the type 0.

| Offset | Content | Slots | Bytes for each slot |
| --- | --- | --- | --- |
| 0 | State of a running game: random seed, pedestrian index, turn counter | 3 | 2 |
| 6 | Table of 128 x 128 entries: the entity on each tile | 16384 | 2 |
| 32776 | Pedestrians | 256 | 92 |
| 56328 | Vehicles | 64 | 42 |
| 59016 | Objects (doors, windows, trees) | 400 | 30 |
| 71016 | Weapons | 512 | 36 |
| 89448 | Effects (flames, shots) | 256 | 30 |
| 97128 | Scenarios (paths and scripts of pedestrians) | 2048 | 8 |
| 113512 | State of a wind vector in the first 12 bytes, then zero | 1 | 448 |
| 113960 | Map number and limits of the view | 5 | 2 |
| 113970 | Objectives | 8 | 14 |
| 114082 | Setup of the computer players | 8 | 1 |
| 114090 | Task records of the computer players | 128 | 15 |

The first rows and the last five rows of this table come from the machine code of the game and are different from the libsyndicate layout. [level-file-research.md](level-file-research.md) gives the evidence and the meaning of each part.

The viewer reads the pedestrians, the vehicles, the objects, the weapons and the map number. The editor also reads and writes the table of entities and the links. The meaning of the other parts is in [level-file-research.md](level-file-research.md).

The table at offset 6 has one link for each tile, at index `row * 128 + column`. The column is `tileI` divided by 256 and the row is `tileJ` divided by 256, without the remainder. The link names the first entity on the tile. The entities of one tile form a list through their next and previous links. In the 60 level files, each of the 16653 entities in use is in such a list. The longest list has 33 entities.

A slot that is not in use is all zero. This is true for each of the 57267 such slots in the 60 files. The slots in use are not always the first slots of an array: the arrays have holes in 23 of the 60 files for weapons and for objects, in 15 files for pedestrians and in 6 files for vehicles. In some files a table entry names a slot that is all zero.

Ten of the 60 files have table entries that break these rules: `GAME03.DAT`, `GAME04.DAT`, `GAME05.DAT`, `GAME06.DAT`, `GAME10.DAT`, `GAME11.DAT`, `GAME12.DAT`, `GAME30.DAT`, `GAME93.DAT` and `GAME95.DAT`. In these files, 66 entries name a slot that is all zero, 89 entities are in the list of a tile that is not their tile, and 23 entities are also in a second list. The cause is not known.

The pedestrians, vehicles, objects and weapons start with the same fields:

| Offset in the slot | Size | Content |
| --- | --- | --- |
| 0 | 2 | Link to the next entity on the same tile |
| 2 | 2 | Link to the previous entity |
| 4 | 2 | `tileI`: position on the x axis, 256 units for each tile |
| 6 | 2 | `tileJ`: position on the z axis, 256 units for each tile |
| 8 | 2 | `tileK`: altitude, 128 units for each level |
| 10 | 2 | Flags: 1 not drawn, 4 in the list of a tile, 8 dead |
| 12 | 2 | Hits that wait for a reaction. The game clears them |
| 14 | 2 | Base animation, an index into `HSTA-0.ANI` |
| 16 | 2 | Current frame, an index into `HFRA-0.ANI` |
| 18 | 2 | Current animation, an index into `HSTA-0.ANI` |
| 20 | 2 | Health, or ammunition for a weapon |
| 22 | 2 | Link, meaning depends on the kind |
| 24 | 1 | Type: 1 pedestrian, 2 vehicle, 3 effect, 4 weapon, 5 object, 0 not in use |
| 25 | 1 | Subtype or status |
| 26 | 2 | Orientation: 0 to 255 for a full turn |

A link is an offset in the file minus 32774. The value 0 means "no link". A weapon has one more field that the viewer uses: at offset 32 of the slot, the link to the pedestrian that owns the weapon. The viewer does not draw a weapon that has an owner.

More fields hold a link to an entity. These offsets come from a measurement of the 60 files: each value is 0 or the exact start of a slot. For a pedestrian: 22, 34 and 36 (the vehicle of a driver, or the chain of the passengers of a vehicle), 42, 44 (the target of the current script step, which can also be a count), 58 (its first weapon) and 68 (the weapon that it holds). For a vehicle: 28 (its driver) and 32 (the next car of a train). For a weapon: 22, 28 and 30 (the list of weapons of one owner) and 32 (the owner). A scenario entry and an objective have a link at offset 2. Byte 28 of a pedestrian slot is a group. The measured values are 1 (4712 pedestrians), 2 (1844), 4 (1192), 8 (509) and 16 (54). The libsyndicate documentation names 1 a pedestrian, 2 an agent, 4 the police and 8 a guard. FreeSynd names 16 a criminal. The code of the game confirms that group 2 is the agents. The other names are not verified.

The pedestrian fields at offsets 38 and 40 name scenario entries. The fields at offsets 46, 48 and 50 hold the target position of the current script step.

A pedestrian inside a vehicle and the vehicle name each other and have the same position. This is true for each of the 112 such pedestrians in the 60 files.

Some subtypes from the libsyndicate documentation, not verified: for an object, 12 is a door, 18 an open window, 19 a closed window and 22 a tree. For a weapon, 1 is the persuadertron, 2 the pistol, 4 the shotgun, 5 the uzi and 6 the minigun.

The map information at offset 113960 starts with the map number (2 bytes). The level uses the file `MAP` + the number with two digits + `.DAT`. The level number and the map number can be different: `GAME50.DAT` uses `MAP54.DAT`. The next four numbers of 2 bytes are the limits of the view position: minimum x, minimum y, maximum x and maximum y. The game does not let the player scroll the view outside these limits.

## GAMExx.DAT: scripts, objectives, weapons and direction

This section holds measurements of the 60 level files. The editor reads these parts. It writes the direction, the health, the lists of weapons, the position of a walk step and the target of an objective. The meaning of the script steps, the setup bytes and the flags comes from the code of the game, and [level-file-research.md](level-file-research.md) has the evidence. No value was tested in the game.

### Scenario entries (scripts)

A scenario entry is one step of the script of a pedestrian. The array starts at offset 97128 and has 2048 entries of 8 bytes.

| Offset in the entry | Size | Content |
| --- | --- | --- |
| 0 | 2 | Next step: an offset in bytes from the start of the array. 0 ends the script |
| 2 | 2 | Link to an entity (the offset in the file minus 32774), or 0. Only the types 2, 4 and 6 hold a link. Type 5 holds a count, and some entries of type 3 hold an old number that the game does not read. |
| 4 | 1 | Position on the x axis, in half tiles |
| 5 | 1 | Position on the z axis, in half tiles |
| 6 | 1 | Altitude level |
| 7 | 1 | Type of the step. 0 means that the entry is not in use |

The next step is an offset, not an index: 1445 of the 1448 values that are not 0 are a multiple of 8. To get the index of the entry, divide the value by 8. The pedestrian fields at offsets 38 and 40 use the same unit. For example, pedestrian 8 of `GAME01.DAT` has the values 456 and 440, which are the entries 57 and 55.

The libsyndicate documentation gives the position as `tileI = (value << 7) | 0x40` and `tileK = value << 7`. The horizontal positions agree with the data: the steps with a position in `GAME01.DAT` have x values from 101 to 160 and z values from 60 to 155 in half tiles, which is inside the map and around its base. The third position byte is a level. For 1388 of the 1459 positions inside the map in the 60 files, the tile below that level is visible and the tile at that level is transparent. So the byte names the level where the pedestrian stands at that point.

Each entry of type 1 and each entry of type 8 has a position inside the map. The game reads the position only for these two types. Some entries of the other types hold old position bytes.

An entry of the scenario array that is not in use is all zero, or it holds one filler value of the file in byte 5. Entry 0 is not in use in each file, because the offset 0 means "no step".

490 pedestrians of the 60 files have a script. The pedestrian field at offset 40 names the first step, and the field at offset 38 names the current step. For 375 of them the two fields are equal. No two pedestrians share an entry. 750 entries in use, in 233 chains, are not in the script of a pedestrian, and nothing names them. A vehicle has no script: the script of its driver moves it.

The 60 files use 11 types, and the code of the game handles exactly the types 1 to 11. The count of each type is: type 1, 1140 entries. Type 8, 300. Type 2, 268. Type 9, 261. Type 5, 79. Type 3, 51. Type 11, 19. Type 7, 17. Type 10, 15. Type 6, 12. Type 4, 4. Six more entries have the type byte 16. They are not steps: they hold an old copy of the wind block. The largest number of entries in one file is 172, in `GAME31.DAT`.

What the data shows about the types:

- Type 1 is "walk to this point". The code of the game sets the target position of the pedestrian from the step.
- Type 2 is "go to this vehicle and use it". Each of the 268 links names a vehicle.
- Type 8 is a wait. The pedestrian stands until an agent is in a zone of 5 x 7 tiles that starts at the position of the step.
- Type 9 makes the pedestrian walk around with no target. Type 7 makes the mission fail, and type 11 makes it succeed. After the last step, a script starts again from its first step.
- [level-file-research.md](level-file-research.md) has the table of the 11 types.
- An entry that is not in use is not always all zero. In 20 of the 60 files it holds a filler byte at offset 5, for example 186 in `GAME01.DAT`.

In `GAME01.DAT` the scripts are chains of 3 to 5 steps. The 8 pedestrians of group 2 have no script. Five of the other six pedestrians have one.

### Objectives

The game reads 8 objectives of 14 bytes from offset 113970. Each entry is a status (4 bytes), the type (2 bytes), a link to an entity (2 bytes) and a position of 3 numbers of 2 bytes. The status is 0 in each file, and the game sets it to 1 when the objective is complete. The libsyndicate documentation gives 10 entries from offset 113974 with the status at the end, which is not correct.

The first objective of `GAME01.DAT` has the type 2 and the link 738. The link names pedestrian 8, because 738 + 32774 is the start of slot 8 of the pedestrian array. The libsyndicate documentation names type 2 "assassinate", and the first mission of the game is an assassination. So the data agrees with the documentation for this entry.

The 60 files have 110 objectives. The count of each type is: type 16, 30. Type 1, 25. Type 2, 22. Type 11, 12. Type 14, 8. Type 3, 5. Type 5, 4. Type 15, 3. Type 10, 1. The libsyndicate documentation names 1 persuade, 2 assassinate, 3 protect, 5 get equipment, 10 and 11 eliminate, and 16 evacuate. FreeSynd names 14 destroy a vehicle and 15 use a vehicle. Most of these names are not verified.

In each file the objectives are at the start of the list with no hole, and the game reads all 8 entries. The largest number in one file is 5, in `GAME17.DAT` and `GAME39.DAT`. The entries 5, 6 and 7 are zero in each file. The 8 bytes after the last entry, at offset 114082, are the setup of the computer players.

An objective of type 16 holds its position in the units of an entity, with a whole number of levels.

The target depends on the type. The types 1, 2 and 3 name a pedestrian. The types 14 and 15 name a vehicle. Type 5 names a weapon on the ground. Type 16 has a position and no link. The types 10 and 11 have no target.

### Weapons

The 60 files have 2171 weapons in use. 2110 of them have an owner, and 61 are on the ground. A weapon with an owner still has a position and is in the list of a tile.

The weapons of one pedestrian form a list. The pedestrian field at offset 58 names the first weapon. In the weapon, the field at offset 28 names the next weapon of the list, the field at offset 30 names the previous weapon or the owner, and the field at offset 32 names the owner. In `GAME01.DAT`, the weapons 4 and 6 have the same owner and name each other. The field at offset 20 holds the ammunition, for example 299 for a weapon of subtype 5 and 12 for a weapon of subtype 2.

More measurements of the 2110 carried weapons: each one has the orientation of its owner, and each one has the byte 5 at offset 10. A weapon on the ground has the byte 4 there. 2107 have the position of their owner and are before the owner in the list of that tile. The pedestrian field at offset 68 is 0 for 1861 pedestrians with weapons, and it names the first weapon for the other 36. These 36 have an animation that shows a weapon, so this field is the weapon that the pedestrian holds. No pedestrian carries more than 6 weapons. One pedestrian carries 6, in `GAME91.DAT`.

### Direction and health

The orientation field at offset 26 uses the range 0 to 255 for a full turn. The pedestrians of the 60 files use 249 different values. The most frequent values are 0 (1004 pedestrians), 64 (911), 128 (563) and 192 (421).

In `GAME01.DAT`, the health field at offset 20 is 16 for each of the 8 pedestrians of group 2 and 0 for the other pedestrians. The ranges of the health in the 60 files are: -13 to 20 for a pedestrian, -1 to 600 for a vehicle, -2 to 100 for an object, and 0 to 9999 for the ammunition of a weapon.

The direction of a pedestrian sets its picture. The direction index is `((orientation + 16) >> 5) & 7`, which gives 8 directions. For 7977 of the 8311 pedestrians, the current animation is the base animation plus a state plus the direction index. The state is 0 (2378 pedestrians), 8 (5569), 24 (22) or 64 (8). The game computes the picture of a vehicle and of most objects from the subtype and the orientation. [level-file-research.md](level-file-research.md) has the rules. Each vehicle in the files has the orientation 0, 64, 128 or 192.

## GAMExx.DAT: what the check report finds in the original files

The editor has a check report. This table shows what it finds in the 60 level files of the game, with no edit.

| Finding | Count | Files |
| --- | --- | --- |
| An entity above the top of the map (level 13 or more) | 101 | 3: `GAME03.DAT` 3, `GAME06.DAT` 4, `GAME49.DAT` 94 |
| A carried weapon that is not at the position of its owner | 3 | 2: `GAME11.DAT` 1, `GAME35.DAT` 2 |
| A pedestrian with more than 6 weapons | 0 | 0 |
| An array with no free slot | 1 | `GAME50.DAT` (pedestrians) |
| An objective that names a slot that is not in use | 1 | `GAME94.DAT` |
| A pedestrian that does not stand on a floor by the floor function of the game | 142 | 25 |
| A pedestrian more than 8 tiles from the first walk point of its script | 140 | 30 |
| A pedestrian with no script and a status that needs one | 0 | 0 |
| A file with broken links in its lists of entities | 10 | 10 |

## The sprite files

An entity is drawn from four files that point to each other in a chain:

```
GAMExx.DAT entity -> current frame (HFRA-0.ANI) -> list of elements (HELE-0.ANI) -> sprite (HSPR-0.TAB) -> pixels (HSPR-0.DAT)
```

`HFRA-0.ANI` is a list of frames of 8 bytes. A frame holds the index of its first element (2 bytes), its width and height (1 byte each), flags (2 bytes) and the index of the next frame of the animation (2 bytes). The file has 8948 frames. The next frames form a loop. Of the 9414 current frames that the entities of the 60 level files use, 7 are not in the loop that they lead to. The longest loop has 41 frames.

`HELE-0.ANI` is a list of elements of 10 bytes. An element is one sprite part of a frame, for example a head or a leg. It holds the offset of the sprite in `HSPR-0.TAB` (2 bytes, divide it by 6 to get the sprite index), the horizontal and vertical position relative to the anchor point of the entity (2 bytes each, signed), a flag for a horizontal flip (2 bytes) and the index of the next element (2 bytes). The index 0 ends the list. The file has 10486 elements.

`HSPR-0.TAB` is a list of entries of 6 bytes: the offset of the pixels in `HSPR-0.DAT` (4 bytes), the width and the height (1 byte each). The file has 1802 sprites.

`HSPR-0.DAT` holds the pixels. The first 2 bytes are 0 for this file. Each row of a sprite is a sequence of blocks of 8 pixels. A block is 5 bytes: one byte for transparency and one byte for each of the 4 bits of the color number. The bit order is the same as in a subtile. A width that is not a multiple of 8 uses a full last block.

`HSTA-0.ANI` is a list of numbers of 2 bytes: the index of the first frame of each animation. The file has 1970 animations. The viewer loads it to turn a pedestrian.

## COL01.DAT: the tile types

`COL01.DAT` is 256 bytes: one type for each tile. The libsyndicate documentation says that the game uses the type to decide where a pedestrian can walk. The game uses the type in its floor function. The editor shows the type in the status bar and uses the same floor function for the Walkable overlay and for the check report.

The game has its own floor function, which [level-file-research.md](level-file-research.md) describes. It puts 98.2% of the pedestrians on a floor. The libsyndicate documentation has a simpler rule, which the editor used before: a tile is a floor when its type is 1 to 15 and not 12, and the tile above it has the type 0, 12 or 16, or the tile is on the highest level. A measurement of the 60 level files supports the rule. Of the 8096 pedestrians that are not in a vehicle, 7694 stand on such a tile, which is 95%. Most of the others stand part way up a slope tile. 70 stand above a tile of type 0.

The type numbers, with the names from libsyndicate, are: 0 None, 1 SlopeSN, 2 SlopeNS, 3 SlopeEW, 4 SlopeWE, 5 Ground, 6 RoadSideEW, 7 RoadSideWE, 8 RoadSideSN, 9 RoadSideNS, 10 Wall, 11 RoadCurve, 12 HandrailLight, 13 Roof, 14 RoadPedCross and 15 RoadMark. The file also uses the value 16, which has no name.

## Files that the viewer does not read

`MISSxx.DAT` holds the texts of a mission. `HSPR-1.DAT`, `HPOINTER.DAT`, `MFNT-0.DAT`, `MSPR-0.DAT` and `MSELECT.PAL` hold other sprites, the mouse pointers, the menu font, the menu sprites and the menu palette. `exporters/sprite-exporter.js` reads them.

## References

- The libsyndicate documentation: `temp/libsyndicate-doc/index.html` in this repository (not in git), from https://icculus.org/libsyndicate/
- The FreeSynd file format documentation: https://freesynd.sourceforge.io/ff.php
