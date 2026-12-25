# Research on the level file

## Purpose and method

This document records what is known about the parts of the level file `GAMExx.DAT` that the libsyndicate documentation does not explain. The basic layout of the file is in [input-files.md](input-files.md). The limits that follow from it are in [limits.md](limits.md).

Each finding has a class that tells how strong it is:

- Class A: measured on the 60 level files of the game.
- Class X: read from the machine code of the game program (`MAIN.EXE`) and then compared with the 60 files.
- Class B: stated by an external source, and the 60 files agree.
- Class C: stated by an external source, and the files cannot confirm it or they disagree.
- Class D: a guess.

No finding was tested in the game.

Class X needs an explanation. The game loads a level file into memory as one block, so the code of the game shows how each byte is used. The loader of the game builds the name `data/game%02d.dat`, loads the file at a fixed memory address, and then builds the name `data/map%02d.dat` from the number at file offset 113960. This gives the rule that connects a memory address in the code to an offset in the file.

The external sources are:

- FreeSynd, an open source copy of the game engine. The files `leveldata.h`, `missionmanager.cpp`, `mapmanager.cpp`, `pedmanager.cpp`, `static.cpp` and `vehicle.cpp` of https://github.com/bni/freesynd , and `menumanager.cpp` of https://github.com/winterheart/freesynd .
- The libsyndicate documentation: https://icculus.org/libsyndicate/

The research scripts are not in this repository. They are in `/Users/kartones/Downloads/ai-playground/synd-research/` on the computer where the research ran.

## The corrected layout of the file

The start and the end of the file are different from the libsyndicate layout. Classes X and A.

| Offset | Size | Content |
| --- | --- | --- |
| 0 | 2 | Seed of the random numbers |
| 2 | 2 | Index of the perception scan. The game looks around 8 pedestrians in each turn, and this number is where the scan continues |
| 4 | 2 | Counter of game turns |
| 113512 | 12 | State of a wind vector. The next 436 bytes are zero in the 60 files |
| 113960 | 10 | Map number, then the limits of the view: minimum x, minimum y, maximum x, maximum y |
| 113970 | 8 x 14 | Objectives. Each entry is a status (4 bytes), a type (2), a link (2) and a position (3 x 2) |
| 114082 | 8 | Setup of the computer players |
| 114090 | 128 x 15 | Task records of the computer players. The last record ends at the end of the file |

The three numbers at offset 0 are the state of a running game, not design data. The code computes `seed = seed * 9377 + 9439` on the first number. The second number is at most the highest pedestrian slot in use in 59 of the 60 files.

## The palette of a level

The palette is not in the level file. Class X: the game takes the level number, reads one byte from a table in the program, and builds the name `data/hpal%02d.dat` with it. The table holds the values 1, 2, 3, 4, 5 ten times. So the rule is:

```
palette number = (level number modulo 5) + 1
```

For example, level 1 uses `HPAL02.DAT` and level 5 uses `HPAL01.DAT`. Class B: FreeSynd uses the same formula, with the comment that its authors were not sure of it.

Two special cases exist. For level 50 the game reads one byte after the end of the table, which is 0, and the name is `hpal00.dat`. This file is not in the game folder, and the result in the game is not known. When one flag of the program is set, the game uses `HPAL01.DAT` for each level. A guess (class D) is that the flag is the multiplayer mode, which uses the levels 90 to 99.

Class A: no byte of the 50 campaign files holds the palette number. The best offset agrees for 18 of 50 files.

## The wind block at offset 113512

Class X: the 12 bytes are a vector that the game adds to the position of some effects. The layout is: x (2 bytes, signed), y (2 bytes, signed), the number 3400 (2 bytes), the bytes 20 and 16, an angle (1 byte), and the bytes 1, 40 and 10. The byte 16 is the strength. In each game turn the code changes the angle by a small random number and computes `x = sin(angle) * strength` and `y = cos(angle) * strength`.

Class A: this formula gives the x and the y of each of the 60 files within 1 unit. A guess (class D) is that the block is the wind for smoke or flames.

Class X: the loader of the game writes the whole block again when a level starts, with the constants 3400, 20, 16, 16, 1, 40 and 10. So the values in a level file have no effect, and an editor does not need to write them.

## The map information at offset 113960

The first number is the map number. Class X: the four numbers after it are the limits of the view position. The code keeps the view x between the first and the third number, and the view y between the second and the fourth number. Class B: FreeSynd reads the same numbers, divides them by 2 and uses them as scroll limits in tiles.

Class A: the limits do not contain the entities. The view position is a corner of the visible area, not its center. The four agents of the player are inside the area that the limits and the size of the screen give together, in each of the 60 files.

A level editor that puts important things outside these limits makes a level where the player cannot see them.

## The objectives at offset 113970

Class X: the game reads 8 entries of 14 bytes. Each entry starts with a status of 4 bytes, where 1 means that the objective is complete. The type, the link and the position follow. This is the same data as in [input-files.md](input-files.md), with one more entry and with the status first.

Class A: the status is 0 in the 60 files. The 60 files have 110 objectives. The largest number in one file is 5, in `GAME17.DAT` and `GAME39.DAT`. The entries 5, 6 and 7 are zero in each file.

The count of each type is: type 16, 30. Type 1, 25. Type 2, 22. Type 11, 12. Type 14, 8. Type 3, 5. Type 5, 4. Type 15, 3. Type 10, 1.

Class X: the code has a handler for the types 0, 1, 2, 3, 5, 10, 11, 14, 15 and 16. The other types do nothing. The files use only the types that have a handler.

| Type | Name | Class of the name |
| --- | --- | --- |
| 1 | Persuade a pedestrian | X |
| 2 | Kill a pedestrian | B: the first mission is an assassination and its objective has this type |
| 3 | Protect a pedestrian | X |
| 5 | Get a weapon | B: the link names a weapon on the ground in each of the 4 cases |
| 10 | Eliminate the police | X |
| 11 | Eliminate the agents of the computer players | X |
| 14 | Destroy a vehicle | X |
| 15 | Use a vehicle | X |
| 16 | Go to a place | X |

The section "How the game decides that a mission ends" gives the exact condition of each type.

## The setup of the computer players at offset 114082

Class X for the use of each byte, class A for the values.

| Offset | Content | Values in the 60 files |
| --- | --- | --- |
| 114082 | Number of players. Player `p` owns the pedestrian slots `8p` to `8p + 7` | 0 to 8 |
| 114083 | The number of pedestrian slots of each computer player that the game sets up as agents | 8 (44 files), 4 (11), 6 (1), 0 (4) |
| 114084 | A period, in game turns, of the update of the computer players | 0 to 22 |
| 114085 | Level of the body modifications of the computer agents, 0 to 3 | 0 (43 files), 1 (13), 2 (3), 3 (1) |
| 114086 | If not 0, each computer agent gets an item of subtype 12 | 1 in 5 files |
| 114087 | If not 0, each computer agent gets an item of subtype 1 | 0 in each file |
| 114088 | Copied to the record of each computer agent. The meaning is not known | 2, 3, 23, 31, 119 and more |
| 114089 | Weapon subtype of the computer agents. If 0, the game selects a weapon from a table | 0 (38 files), 5 (8), 4 (5), 2 (4), 9 (3), 6 (1), 8 (1) |

Class A: the number of players is equal to the number of blocks of 8 pedestrian slots that hold a pedestrian of group 2, in 47 of the 50 campaign files. In most levels the enemy agents carry no weapon in the file. These two facts agree with the code: the game gives the weapons and the body modifications to the computer agents when the level starts.

For an editor this means that the first 64 pedestrian slots are special. Each pedestrian of group 2 in the 60 files is in the slots 0 to 63, and the slots 0 to 7 hold agents in each file. The game uses the first 4 slots of the block of the human player for the squad, and it deletes each of the 8 slots of that block that is not in the squad.

## The task records at offset 114090

Class X: the game reads 128 records of 15 bytes. Class A for the content.

| Offset in the record | Size | Content |
| --- | --- | --- |
| 0 | 2 | Index of the next record of the list |
| 2 | 2 | Index of the previous record |
| 4 | 1 | A count that the game changes while it runs |
| 5 | 1 | Player: 1 to 4, or 255 |
| 6 | 1 | Flags. 64 marks a record that is not in use |
| 7 | 1 | Kind |
| 8 | 1 | Second kind |
| 9 | 6 | Three numbers of 2 bytes |

296 records are in use in the 60 files, in 176 lists. The longest list has 6 records, and the largest use in one file is 29 records, in `GAME30.DAT`. Each player number from 1 to 4 is below the number of players of its file.

The most frequent kinds are 3 (154 records, and 151 of the 176 lists end with it), 7 (76 records, with a first number of 10, 50, 100 or 200) and 1 with the second kind 3 (20 records, where the three numbers are a position). Each record of kind 8 or 9 names a pedestrian that an objective of the same file also names.

A guess (class D) is that the records are lists of orders for the computer players, where kind 3 ends a list and kind 7 is a wait. The meaning of each kind is not known.

## The script steps

Class X: the game has one function that runs the current step of a pedestrian. It reads the step from the pedestrian field at offset 38 and has a handler for the types 1 to 11. After a step it goes to the next step. If there is no next step, it goes back to the first step, which the field at offset 40 names. So a script repeats.

| Type | What the code does | Name |
| --- | --- | --- |
| 1 | Sets the status 3 and the target position of the pedestrian | Walk to a point |
| 2 | Sets the status 5 and the target link, only if the pedestrian is not in a vehicle | Go to a vehicle and use it |
| 3 | Sets the status 7 | Leave the vehicle |
| 4 | Sets the status 12 and the target link | Wait, without a move, until the pedestrian is on the tile of the linked entity. No script of a pedestrian uses it |
| 5 | Sets the status 13 and a count from the link field | Wait for the count, in game turns. A count above 500 ends at once |
| 6 | Sets the status 5 and the target link. The link names a pedestrian | Go to the linked pedestrian, by car if the pedestrian drives |
| 7 | Sets the "failed" flag of the mission | The mission fails |
| 8 | Sets the status 40 and a position | Wait until an agent is in a zone. The pedestrian does not move. The zone is 5 tiles on the x axis and 7 tiles on the z axis from the position of the step, at the level of the step |
| 9 | Sets the status 29 | Walk around with no target. The script continues at its next step, or at its first step |
| 10 | Sets the status 42 and the count 50 | The train stops and waits, and pedestrians can get in |
| 11 | Sets the "success" flag of the mission | The mission succeeds at once, with no check of the objectives |

Class A supports the table. Each of the 166 pedestrians with the status 3 holds the target position of a step of type 1 of its script. Each of the 196 pedestrians with the status 40 holds the position of a step of type 8. Each of the 268 links of the steps of type 2 names a vehicle. The steps of type 11 are only in files that have an objective of type 3.

More facts of class A:

- The count of each type is: type 1, 1140. Type 8, 300. Type 2, 268. Type 9, 261. Type 5, 79. Type 3, 51. Type 11, 19. Type 7, 17. Type 10, 15. Type 6, 12. Type 4, 4.
- A step of type 5 holds a count in its link field. The values are 10, 50, 100, 150, 300, 500, 2000 and 4000.
- Six entries with the type byte 16 are not steps. In six files, the entries 896 and 897 hold an old copy of the wind block.
- 750 entries in 233 chains are not in the script of a pedestrian. 143 of these chains look like a chain in use of the same file. A guess is that they are old copies, or the scripts of pedestrians that the level designers deleted.
- A vehicle has no script. Class B: FreeSynd moves a vehicle with the script of its driver.
- The steps of the types 2, 7 and 9 often hold old position bytes that the code does not read.
- An entry that is not in use holds a filler byte at offset 5 in 20 of the 60 files. The byte is 0 in the other 40 files.

## The pedestrian slot

The table shows each field of the 92 bytes. The 60 files have 8311 pedestrians.

| Offset | Content | Class | Evidence |
| --- | --- | --- | --- |
| 10 | Flags. Bit 4: the pedestrian is in the list of a tile. Bit 1: in a vehicle, or a dead body. Bit 8: hidden or busy | X | 4 for 7844 pedestrians. 5 for exactly the 112 drivers. 13 for 308 dead pedestrians and 20 passengers |
| 11 | Flags. Bit 1: dead. Bit 16: the default action is to walk around | X | 16 for 5399, 0 for 2587, 17 for 308. Each one with 17 has the health -1 |
| 12, 13 | Flags of a hit that waits for a reaction. The game clears them | X | Not 0 in 4 pedestrians |
| 22 | The last pedestrian that attacked or persuaded this one | X | Set in 28 pedestrians |
| 25 | Status. A script step sets 3, 5, 7, 12, 13, 29, 40, 42 or 0 | X | 29 for 4714, 0 for 2112, 14 for 402, 26 for 325, 15 for 290, 40 for 196, 3 for 166. 26 is dead. 8 is a passenger |
| 28 | Group: 1 civilian, 2 agent, 4 police, 8 guard, 16 criminal | X for 2, B for the others | The slots 0 to 7 are group 2 in each file |
| 29 | Flags that the game sets: 4 for an agent of the human player, 16 for an agent of a computer player | X | 8 in 13 pedestrians |
| 30 | The distance to the target when the pedestrian started to walk along a wall | X | Not 0 for nearly each pedestrian that walks |
| 32 | The leader: the pedestrian that persuaded this one | X | 0 in each pedestrian |
| 34, 36 | The chain of the passengers of a vehicle | A | 36 names the vehicle for a driver. For the 20 passengers, 34 names the next passenger and 36 the previous one |
| 38, 40 | The current step and the first step of the script | X | |
| 42 | The entity that the pedestrian runs from, attacks or warns | X | Set in 399 pedestrians |
| 44 | The target of the current step: a vehicle, a pedestrian or a count | X | |
| 46, 48, 50 | The target position of the current step | X | |
| 52, 54 | The position of the vehicle at the moment when the pedestrian got in | X | 0 in 8148 pedestrians |
| 58 | The first weapon | A | |
| 60 | The body modifications. The bits set the speed, the damage and the three bars | X | 0 in each pedestrian. The game sets it when the level starts |
| 66 | A timer for many actions | X | 0 to 10 for 8192 pedestrians |
| 68 | The weapon that the pedestrian holds | A | |
| 71 to 82 | Three groups of 4 bytes: the levels of adrenaline, intelligence and perception | B | Equal to 128, d, d + 128, d with d = 50, 80 or 110 for 5936 pedestrians. Equal to 128, 128, 128, 0 for the 1844 agents |
| 84 | The current speed. The game writes it | X | Not 0 for 5396 of the 5399 pedestrians that walk |
| 85 | The speed in use: the speed of the vehicle for a driver | X | 32, but for each of the 112 drivers it is equal to byte 40 of the vehicle |
| 86 | The speed of the pedestrian on foot | X | 32 in each pedestrian |
| 87 | Not known | | 0 in 7775 pedestrians |
| 88 | The status that comes next | X | |
| 89 to 91 | Data of the walk along a wall, and a saved direction | X | |

## The status of a pedestrian

Class X: the game updates each pedestrian in each turn with a handler for its status (byte 25). The statuses that matter for a level file are:

| Status | Meaning | Count in the 60 files |
| --- | --- | --- |
| 0 | Stands and does nothing. It never starts a script | 2112 |
| 1 | Runs the current step of its script | 66 |
| 3 | Walks or drives to a point | 166 |
| 5 | Goes to an entity | 4 |
| 8 | A passenger in a vehicle | 20 |
| 13 | Waits for a count | 6 |
| 14, 15 | Walks along a wall to go around an obstacle | 692 |
| 26 | Dead | 325 |
| 29 | Walks around with no target | 4714 |
| 40 | Waits until an agent is in a zone | 196 |

The game has more statuses for the reactions to a hit, for a fight, for a persuaded pedestrian that follows its leader and for a pedestrian that waits for a train. A level file does not need them.

No pedestrian with the status 0 has a script in the 60 files. So a pedestrian with a script must not have the status 0.

The safe values for an editor are:

- A pedestrian that stands: status 0, byte 11 = 0, no script.
- A pedestrian with a script: status 1, and the current step equal to the first step.
- A pedestrian that walks around: status 29 and byte 11 = 16.
- A dead body: status 26, byte 10 = 13, byte 11 = 17 and health -1.

## The groups of pedestrians

Class X: the group (byte 28) decides how a pedestrian reacts to what it sees.

- 1, civilian: runs from a pedestrian that shows a weapon.
- 2, agent: an agent of the human player shoots at armed pedestrians and at agents of other players. The task records drive an agent of a computer player.
- 4, police: reacts to an agent that shows a weapon. It warns first and then attacks.
- 8, guard: reacts to an agent that is near, with or without a weapon.
- 16, criminal: does not react.

The player of a pedestrian is its slot number divided by 8. An agent of the human player is one of the first 4 slots of the block of that player.

The persuasion rule is in the code too. A civilian needs 1 point, a criminal 2, a guard 4 and a police officer 8. An agent needs 32 points. The points come from the followers that the player already has, and the brain modification of the agent multiplies them.

## How the game decides that a mission ends

Class X: one function runs in each game turn. F is the first pedestrian slot of the human player.

- The mission fails when each agent of the squad is dead.
- The mission succeeds when each of the 8 objectives has the status 1. An entry with the type 0 gets the status 1 at once.
- A script step of type 11 makes the mission succeed at once. A script step of type 7 makes it fail.

| Type | Complete when |
| --- | --- |
| 1, persuade | The leader of the target is an agent of the squad. The mission fails if the target is dead |
| 2, kill | The target is dead |
| 3, protect | Never by this function. A script step of type 11 ends the mission. The mission fails if the target is dead |
| 5, get a weapon | The owner of the weapon is an agent of the squad |
| 10 | No police officer in the slots 8 and up is alive |
| 11 | Each agent of a computer player is dead or persuaded |
| 14 | The vehicle is destroyed |
| 15 | The driver of the vehicle is an agent of the squad. The mission fails if the vehicle is destroyed |
| 16, go to a place | Each agent of the squad that is alive is within 3 tiles of the position. The targets of the earlier objectives of the types 1 and 5 must be there too. The game checks this type only when each earlier objective is complete |

Three consequences for an editor:

- An objective with a type that has no handler (4, 6 to 9, 12, 13) never completes. The mission can then end only through a script step of type 11.
- A level with an objective of type 3 needs a script with a step of type 11. Each of the 5 files with type 3 has one.
- Type 16 must be the last objective. It is the last one in each file.

Class A: in `GAME94.DAT` an objective of type 2 names a slot that is not in use. By the code, this objective never completes.

## What the loader of the game changes

Class X: the game does not reset the pedestrians in general. They start from the bytes of the file. The loader changes these parts:

- The wind block: it writes each byte again.
- The health of each vehicle: it comes from the subtype.
- The agents of the computer players: the loader deletes their weapons from the file and gives them the health 16, the body modifications and the weapons from the setup bytes. It sets their status to 0.
- The block of the human player: the loader deletes each of its 8 slots that is not in the squad, with its weapons.

So an editor does not need to write a correct wind block or a correct vehicle health, and the weapons of enemy agents in the file have no effect.

## A pedestrian inside a vehicle

Class X for the rule, class A for the counts: the 60 files have 112 drivers and 20 passengers, and each one follows the rule.

- A driver has byte 10 = 5, the field at offset 36 names the vehicle, and the vehicle field at offset 28 names the driver. The driver has the position of the vehicle, and byte 85 of the driver is equal to byte 40 of the vehicle.
- A passenger has the status 8 and byte 10 = 13. The field at offset 36 names the previous pedestrian of the chain, and the field at offset 34 of that pedestrian names the passenger. The fields at offsets 52 and 54 hold the x and the y of the vehicle.

## Limits from the code

Class X:

- A squad has 4 agents.
- A pedestrian carries 8 weapons at most. The largest number in the files is 6.
- The number of players and the number of agents of each player must be 8 or less.
- Each computer player needs a pedestrian of group 2 at the first slot of its block or after it. The code that looks for it has no end check. In `GAME21.DAT` the setup names 6 players but two blocks have no such pedestrian, and the effect in the game is not known.
- The game wraps a position outside the columns 1 to 126 and the rows 1 to 94. So the border columns and rows of the map are not for entities.

## The vehicle slot

The 60 files have 216 vehicles.

| Offset | Content | Class | Evidence |
| --- | --- | --- | --- |
| 10 | Location: 4 on the map | A | 4 for 214 vehicles |
| 25 | Subtype, see the next table | B | |
| 28 | The driver | A | Set in 112 vehicles, and each driver names the vehicle |
| 32 | A link between the cars of a train | D | A vehicle link in 28 vehicles, only for the subtypes 5 and 9 |
| 34, 36 | Not known | | Not 0 only for the subtypes 5 and 9 |
| 40 | FreeSynd: the speed | B | One value for each subtype in 205 of the 216 vehicles |

| Subtype | Count | Name in FreeSynd | Health | Byte 40 |
| --- | --- | --- | --- | --- |
| 13 | 90 | Regular car | 30 | 100 |
| 36 | 36 | Police car | 120 | 120 |
| 1 | 26 | Large armored vehicle | 600 | 58 |
| 9 | 23 | Train car | 80 | 0 |
| 40 | 10 | Ambulance | 115 | 115 |
| 5 | 10 | Train head | 100 | 160 |
| 28 | 10 | Small armored vehicle | 10 | 48 |
| 17 | 9 | Fire engine | 40 | 110 |
| 4 | 2 | Large armored vehicle, damaged | -1 | 58 |

The picture of a vehicle follows its direction in a different way from a pedestrian. Class A: the current animation of a regular car is 446, 448, 450 or 452 for the orientations 0, 64, 128 and 192.

## The object slot

The 60 files have 5955 objects. Byte 10 is 6 for 4552 objects, 4 for 952 (the doors and a few others) and 7 for the 451 objects of subtype 37. The field at offset 20 is the health.

The names in this table come from FreeSynd. They are class B: the counts agree with what a city map needs, but nobody looked at each picture.

| Subtype | Count | Name |
| --- | --- | --- |
| 1 | 71 | Phone booth |
| 5, 6, 7, 8 | 102 | Traffic light, one subtype for each direction |
| 10 | 806 | Neon sign |
| 12 | 866 | Door, closed |
| 13 | 3 | Door, closed |
| 14, 15 | 25 | Door that opens |
| 18 | 58 | Window, open |
| 19 | 1691 | Window, closed |
| 21 | 10 | Window, damaged |
| 22 | 795 | Tree |
| 25 | 133 | Trash bin |
| 26 | 237 | Mail box |
| 31 | 200 | Advertisement on a wall |
| 32 | 418 | Window without light |
| 33 | 4 | Window where the light turns on |
| 35 | 18 | Window with the shadow of a person |
| 36 | 2 | Window with a shadow that hides |
| 37 | 451 | Window without light |
| 38 | 49 | Not known |
| 11, 17, 28 | 16 | Not known |

## The weapon slot

The 60 files have 2171 weapons. Byte 10 is 5 for a weapon that a pedestrian carries and 4 for a weapon on the ground.

The field at offset 34 is 0 or one value for each subtype. A guess (class D) is that it is the range of the weapon, with 256 units for each tile. The libsyndicate table of ranges agrees for 7 subtypes and disagrees for 4. The field is set in only 464 weapons, mostly those of the agents, and the reason is not known.

| Subtype | Name in libsyndicate | Count | Ammunition in the files | Field 34 |
| --- | --- | --- | --- | --- |
| 1 | Persuadertron | 3 | | 256 |
| 2 | Pistol | 114 | 12 | 1280 |
| 3 | Gauss gun | 143 | 1 | 5120 |
| 4 | Shotgun | 432 | 15 | 1024 |
| 5 | Uzi | 1145 | 299 | 1536 |
| 6 | Minigun | 122 | 1599 | 2048 |
| 7 | Laser | 16 | 5 | 3584 |
| 8 | Flamer | 62 | 1199 | 512 |
| 9 | Long range | 124 | 199 | 3072 |
| 10 | Scanner | 1 | | |
| 11 | Medikit | 4 | | 256 |
| 12 | Time bomb | 3 | 199 | |
| 17 | Energy shield | 2 | 9999 | 768 |

## The effects array

Class A: the 7680 bytes of the effects array at offset 89448 are zero in each of the 60 files. Class X: the game has a loop that goes through this array in each turn and handles 53 subtypes of effects. So the game fills the array while it runs, and a level file does not need to put anything there.

## The transparent tiles

Five tiles of `HBLK01.DAT` are fully transparent. Class A, from the 59 maps:

- Tile 3 is the most frequent, with 5.7 million uses. It is never at level 0. The tile above a tile 3 is nearly always a tile 3 or the top of the map. A guess is that tile 3 is open air with nothing above it.
- Tile 0 is the usual tile at level 0. Above level 0, a tile 0 often has a visible tile above it. A guess is that tile 0 is the air below something.
- Tile 4 is at the levels 1 to 9 and often has a tile 0 above it. A guess is that it is a second kind of covered air.
- Tile 2 has the type "Ground" in `COL01.DAT` and forms whole columns in 57 maps. A guess is that it fills the columns outside the area of play.
- Tile 1 has 128 uses in 9 maps, always above a tile of a road side. It is the only tile with the type 16. Its purpose is not known.

The pedestrians of the 60 files stand in a tile 3 (3689 pedestrians), a tile 0 (2653), a tile 4 (1229) or a tile 2 (20). So the game accepts a pedestrian in each of these tiles.

For the Erase tool this means that tile 3 is the better choice above the ground in the open, and tile 0 is the better choice under a roof. This is a deduction from the use in the maps, not a rule of the game.

## Other facts

- `GAME92.DAT` has the map and the map information of `GAME02.DAT`, and `GAME93.DAT` has those of `GAME05.DAT`. Class A.
- The saved games of the game are saves of the campaign, not copies of a level. They do not help to understand the level file.

## What is still not known

- Pedestrian: the field at offset 87.
- Vehicle: the fields at offsets 11, 12, 34, 36 and 41.
- Object: the fields at offsets 12 and 13, the subtypes 11, 17, 28 and 38, and the difference between the subtypes 32 and 37.
- Weapon: why the field at offset 34 is set in only some weapons.
- Task records: the meaning of each kind.
- Setup: the byte at offset 114088.
- The palette of level 50.
- Tile 1 and the tile type 16.

The game program holds more code that reads these fields. The same method can decode them: find the code that uses the memory address of a field, and read what it does.
