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

The research scripts and the listings of the game program are not kept. The section "How to repeat the research" at the end of this document gives the method and the addresses in the program.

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

Two special cases exist. For level 50 the game reads one byte after the end of the table, which is 0, and the name is `hpal00.dat`. This file is not in the game folder. The load fails with no message, and the palette of the level before stays. In the multiplayer mode, which uses the levels 90 to 99, the game uses `HPAL01.DAT` for each level.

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
| 114082 | Number of players. Player 0 is the human player, and the players 1 and up are computer players | 0 to 8 |
| 114083 | Number of pedestrian slots of each computer player that become agents, counted from the first agent slot of the player | 8 (44 files), 4 (11), 6 (1), 0 (4) |
| 114084 | Number of game turns between two decisions of the computer agents. 0 and 1 mean each turn | 0 (20 files), then 2 to 22 |
| 114085 | Level of the body modifications of the computer agents, 0 to 3 | 0 (43 files), 1 (13), 2 (3), 3 (1) |
| 114086 | If not 0, each computer agent also gets a time bomb | 1 in 5 files |
| 114087 | If not 0, each computer agent also gets a persuadertron | 0 in each file |
| 114088 | A set of bits: the kinds of pedestrians that the computer agents shoot at | 2 (19 files), 0 (14), 3 (10), 31 (5), 23 (3), 119 (2) and more |
| 114089 | Weapon subtype of the first weapon of the computer agents. If 0, the game selects the weapon | 0 (38 files), 5 (8), 4 (5), 2 (4), 9 (3), 6 (1), 8 (1) |

The bits of the byte at offset 114088 are: 1 for the police, 2 for the agents of the human player, 4 for the agents of other computer players, 16 for civilians, 32 for guards and 64 for criminals. The game does not read the bits 8 and 128.

When the byte at offset 114089 is 0, the game selects the best weapon that the human player already has from research. The order from the worst to the best is pistol, long range, shotgun, uzi, minigun. So the enemy agents get better weapons when the player has better weapons.

The first agent slot of player `p` is the first slot at or after slot `8p` that holds a pedestrian of group 2. For 118 of the 124 computer players in the 60 files, this is exactly the slot `8p`. The code that looks for the slot has no end check. In `GAME21.DAT` the setup names 6 players but two blocks have no such pedestrian, and the effect in the game is not known.

Class A: 1807 pedestrians that are not of group 2 are in the slots 0 to 63, in 49 files. So a pedestrian of a different group in these slots is normal.

For an editor this means that the first 64 pedestrian slots are special. Each pedestrian of group 2 in the 60 files is in the slots 0 to 63. The game uses the first 4 slots of the block of the human player for the squad, and it deletes each of the 8 slots of that block that is not in the squad. The slots 4 to 7 hold a pedestrian of group 2 in each file, and those pedestrians never show in play.

### What the game gives to a computer agent

Class X: when a level starts, the game does this for each computer agent:

- It deletes each weapon that the agent has in the file. 107 of the 924 computer agents of the 60 files have such a weapon, and it has no effect. In `GAME11.DAT` the players 1 and 2 find the same first slot, 16. In `GAME05.DAT` the first slots are 14 and 16, and the two players share the slots 16 to 21.
- It sets the health to 16 and the status to 0.
- It sets the body modifications from the byte at offset 114085: none for 0, and each of the six parts at version 1, 2 or 3 for the values 1, 2 and 3.
- It gives the first weapon from the byte at offset 114089, with a start ammunition from a table in the program: persuadertron 50, pistol 12, gauss gun 2, shotgun 11, uzi 49, minigun 499, laser 4, flamer 999, long range 29, time bomb 199.
- In each turn it fills the ammunition of the first weapon again. So the first weapon of a computer agent never runs out.

### How to make a level harder or easier

These are the values of the level file that control the strength of the computer players. The list comes from the code, and no value was tested in the game.

- More agents: the byte at offset 114083, with enough pedestrians of group 2 in the block of each computer player.
- Faster decisions: a smaller byte at offset 114084.
- Stronger bodies: a higher byte at offset 114085.
- A stronger weapon: the byte at offset 114089.
- More kinds of targets: more bits in the byte at offset 114088.
- Time bombs: the byte at offset 114086, together with a task record of kind 2.
- The orders: the task records.

## The task records at offset 114090

Class X: the game reads 128 records of 15 bytes. A task record is one order for the agents of a computer player. Class A for the counts.

| Offset in the record | Size | Content |
| --- | --- | --- |
| 0 | 2 | Index of the next record of the list. 0 ends the list |
| 2 | 2 | Index of the previous record. 0 marks the first record of a list |
| 4 | 1 | A count of the agents that took the list. The game changes it and does not reset it. It is 0 in each file |
| 5 | 1 | Player: 1 to 7 for one computer player, or 255 for each computer player |
| 6 | 1 | Flags. 64: the game skips the record. 16: the list is complete (the game clears it at the start). 8: only for an agent that carries a time bomb |
| 7 | 1 | Kind of the order |
| 8 | 1 | Second kind. The game reads it only for kind 1 |
| 9 | 6 | Three numbers of 2 bytes, here named a, b and c |

How the game uses the records:

- Nothing points to a list. An agent with no order looks through the records 1 to 127 for a first record of a list with its player number. It takes a list that no agent took before, if there is one.
- At the start, the agents of one player work as a group: each one takes the list that the first one found. An order of kind 5 can end this.
- A list runs one time in a level. When its last order is complete, the game marks each record of the list as complete.
- Record 0 is the default order. An agent that finds no list runs record 0. In 57 of the 60 files, record 0 is "attack the agents of the human player".
- A record with the player number 0 is never taken, because player 0 is the human player. For this reason a record that is all zero is a free record.

| Kind | Order | Use of a, b and c | Complete when | Records in the 60 files |
| --- | --- | --- | --- | --- |
| 0 | Nothing. The list stops here | | Never | 6 |
| 1, second kind 3 | Walk to a position | The position | The agent is there | 20 |
| 1, second kind 4 | Go to an entity | a names the entity | Only when the entity is at the position a, b, c. This is probably an error in the game, and the orders after it do not run | 2 |
| 1, second kind 9 | Get in a vehicle | a names the vehicle | The agent is in the vehicle | 2 |
| 1, second kind 12 | Set a level of the adrenaline bar of the agent | b is the level | At once | 3 |
| 1, second kind 25 | Leave the vehicle | | At once | 2 |
| 2 | Use the time bomb of the agent | | At once | 6, each in a file where the byte at offset 114086 is 1 |
| 3 | Attack the agents of player a | a is the player, and 0 is the human player | No agent of that player is alive | 154 |
| 4 | Do the objectives of the level in their order | | Each objective by its own test | 0 |
| 5 | Set the group mode. With a = 0, each agent takes its own list | a | At once | 10 |
| 6 | Destroy itself. It needs a chest modification | | Never | 1 |
| 7 | Wait. The count a goes down by one for each decision. The order also ends when each agent of the human player is near | a is the count | The count is 0 | 76 |
| 8 | Kill the entity a | a names the entity | The target is dead | 10 |
| 9 | Persuade the pedestrian a | a names the pedestrian | The target follows the agent | 1 |
| 10 | Destroy the entity a | a names the entity | The target is destroyed | 2 |

Kind 1 is special: the game sends the second kind as a command through the same code that handles the commands of the human player.

Two examples from the files. The list "wait 10, then group mode 0" makes the agents wait together and then act alone. In `GAME08.DAT`, one list is "get in the vehicle, drive to a position, leave the vehicle, use the time bomb, attack the human player".

A free record is all zero with the flag 64 in 46 files, and all zero with no flag in the other 14 files. In `GAME18.DAT`, record 0 names record 1 as its next record. The records 1 to 127 of the 60 files hold 234 orders in 114 lists, and each link agrees in both directions.

For an editor, these fields are safe to change: the next and the previous index (keep both directions correct), the player, the kind, the second kind and the three numbers. The count must be 0, and the flags must be 0 or 64. Record 0 must hold only the default order.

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
- 750 entries in 233 chains are not in the script of a pedestrian. With the six entries of the type byte 16, this is 756 entries in 239 chains. 143 of these chains look like a chain in use of the same file. A guess is that they are old copies, or the scripts of pedestrians that the level designers deleted.
- A vehicle has no script. Class B: FreeSynd moves a vehicle with the script of its driver.
- The steps of the types 2, 7 and 9 often hold old position bytes that the code does not read.
- An entry that is not in use holds a filler byte at offset 5 in 20 of the 60 files. The byte is 0 in the other 40 files.

## The pedestrian slot

The table shows each field of the 92 bytes. The 60 files have 8311 pedestrians.

| Offset | Content | Class | Evidence |
| --- | --- | --- | --- |
| 10 | Flags, see "The flags of an entity". 4 on the map, 5 for a driver, 13 for a passenger or a dead body | X | 4 for 7844 pedestrians. 5 for exactly the 112 drivers. 13 for 308 dead pedestrians and 20 passengers |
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

No pedestrian with the status 0 has a script in the 60 files. The 7821 pedestrians with no script have only the status 0, 14, 15, 26, 29, 36 or 41. So a pedestrian with a script must not have the status 0.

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
- A level with an objective of type 3 needs a script with a step of type 11. Four of the 5 files with type 3 have one in the script of a pedestrian. In `GAME95.DAT` the two steps of type 11 are in no script.
- Type 16 must be the last objective. It is the last one in each file.

Class A: in `GAME94.DAT` an objective of type 2 names a slot that is not in use. By the code, this objective never completes.

## What the loader of the game changes

Class X: the game does not reset the pedestrians in general. They start from the bytes of the file. The loader changes these parts:

- The wind block: it writes each byte again.
- The health of each vehicle: it comes from the subtype.
- The agents of the computer players: the loader deletes their weapons from the file and gives them the health 16, the body modifications and the weapons from the setup bytes. It sets their status to 0.
- The map number 0 becomes 1, and a minimum y of the view below 18 becomes 18.
- The block of the human player: the loader deletes each of its 8 slots that is not in the squad, with its weapons.

So an editor does not need to write a correct wind block or a correct vehicle health, and the weapons of enemy agents in the file have no effect.

## A pedestrian inside a vehicle

Class X for the rule, class A for the counts: the 60 files have 112 drivers and 20 passengers, and each one follows the rule.

- A driver has byte 10 = 5, the field at offset 36 names the vehicle, and the vehicle field at offset 28 names the driver. The driver has the x and the y of the vehicle, and its altitude in 110 of the 112 cases. Byte 85 of the driver is equal to byte 40 of the vehicle. The status of a driver is 3 in 102 cases.
- Each of the 112 drivers and each of the 20 passengers has a script. The 20 passengers are in 3 large armored vehicles. No train car holds a pedestrian.
- A passenger has the status 8 and byte 10 = 13. The field at offset 36 names the previous pedestrian of the chain, and the field at offset 34 of that pedestrian names the passenger. The fields at offsets 52 and 54 hold the x and the y of the vehicle.

## Limits from the code

Class X:

- A squad has 4 agents.
- A pedestrian carries 8 weapons at most. The largest number in the files is 6.
- The number of players and the number of agents of each player must be 8 or less.
- Each computer player needs a pedestrian of group 2 at the first slot of its block or after it. The code that looks for it has no end check. In `GAME21.DAT` the setup names 6 players but two blocks have no such pedestrian, and the effect in the game is not known.
- The game wraps a position outside the columns 1 to 126 and the rows 1 to 94. So the border columns and rows of the map are not for entities.

## The flags of an entity

Class X: the bytes 10 and 11 of each entity are one word of flags, with the same meaning for each kind.

| Bit | Meaning |
| --- | --- |
| 1 | The game does not draw the entity. A driver, a passenger, a dead body after its animation and a carried weapon have this bit |
| 2 | The game does not draw the tiles in front of the entity again. Without this bit, a tile in front covers the entity |
| 4 | The entity is in the list of a tile |
| 8 | Not active: dead, destroyed, or a passenger in a vehicle. The entity cannot get a command and does not look around |
| 256 | Destroyed. It cannot be selected or hit |

So byte 10 is 4 for a visible entity, 5 for a weapon that a pedestrian carries, 6 for most objects and 7 for an object that is hidden.

The bytes 12 and 13 of each entity are a word of hits that wait for a reaction. The game clears it. An editor writes 0 there.

## The vehicle slot

The 60 files have 216 vehicles.

| Offset | Content | Class | Evidence |
| --- | --- | --- | --- |
| 14 | For a train car: the picture of the car, 0, 1 or 2 | X | |
| 22 | The attacker of the last hit | X | 0 in each vehicle |
| 25 | Subtype, see the next table | X | |
| 28 | The first pedestrian in the vehicle | X | Set in 112 vehicles, and each driver names the vehicle |
| 32 | The vehicle that this one follows, for the cars of a train | X | Set in 28 vehicles, only for the subtypes 5 and 9 |
| 34, 36, 38 | The distance to the vehicle that it follows, on the three axes. In each turn the game puts the car at the position of that vehicle plus this distance | X | Exact for each of the 28 links |
| 40 | The top speed | X | One value for each subtype in 205 of the 216 vehicles |
| 41 | The direction of travel of a train head. For other vehicles, not known | X | |

The subtypes come in families of four states: two normal states, a state where the vehicle burns, and a wreck. The health comes from the subtype: the game sets it when the level starts.

| Subtypes | Vehicle (name from FreeSynd) | Count | Health | Top speed | First animation |
| --- | --- | --- | --- | --- | --- |
| 1 to 4 | Large armored vehicle. 4 is the wreck | 28 | 600 | 58 | 400 |
| 5 to 8 | Train head | 10 | 100 | 160 | 416 |
| 9 to 12 | Train car | 23 | 80 | 0 | 428 |
| 13 to 16 | Regular car | 90 | 30 | 100 | 446 |
| 17 to 20 | Fire engine | 9 | 40 | 110 | 518 |
| 28 to 31 | Small armored vehicle | 10 | 10 | 48 | 534 |
| 36 to 39 | Police car | 36 | 120 | 120 | 470 |
| 40 to 43 | Ambulance | 10 | 115 | 115 | 494 |

### The picture of a vehicle

Class X: the game computes the animation of a vehicle in each turn from its subtype and its orientation. If the result is different from the field at offset 18, the game writes the field and sets the frame at offset 16 to the first frame of the animation. Class A: the rule gives the current animation of each of the 216 vehicles.

For a vehicle in a normal state, the animation is the first animation of its family plus a direction index from 0 to 7:

```
direction index = ((orientation + 16) >> 5) & 7
```

A train car is different. Its animation is `428 + 6 x base animation + ((orientation + 32) >> 6) & 1`.

The game also changes the orientation of a vehicle in a normal state to the nearest of 0, 64, 128 and 192 in each turn. So a vehicle has 4 directions in practice, and a regular car uses the animations 446, 448, 450 and 452. The orientation 0 points to larger rows, 64 to larger columns, 128 to smaller rows and 192 to smaller columns.

To turn a vehicle, an editor writes the orientation as 0, 64, 128 or 192, the animation from the rule, and the first frame of that animation.

### The cars of a train

Class A, for each of the 28 links: the first train head has no link. Each car links to the vehicle in front of it, and a head at the end links to the last car. The usual distance is one tile on one axis. A pedestrian that gets in a train car is a passenger, not a driver.

## The object slot

The 60 files have 5955 objects. The field at offset 20 is the health.

Class X: the game has one handler for each subtype, and it computes the animation in each turn, like for a vehicle. For most objects the animation depends on a direction index with two values:

```
direction index = ((orientation + 32) >> 6) & 1
```

So the orientations 0 and 128 give one picture, and 64 and 192 give the other. Class A: the rules give the current animation of 5927 of the 5955 objects.

| Subtypes | Object | Animation | Count of the first subtype |
| --- | --- | --- | --- |
| 1, 2, 3 | Phone booth: normal, on fire, wreck | 618, 620, 622, plus the index | 71 |
| 5, 6, 7, 8 | Traffic light. The four subtypes are the four phases of one light. The orientation byte is a timer, not a direction | 1040 to 1043 | 102 in total |
| 10 | Neon sign | Base animation plus the index | 806 |
| 12, 13, 14, 15 | Door: closed, opens, open, closes. It opens when a pedestrian is near | Base animation plus 0, 2, 4 or 6, plus the index. The base animation is 1077, 1085, 1093, 1101 or 1109 and sets the style of the door | 866 |
| 18, 19 | Window, in two styles. A hit breaks it | 552 or 550, plus the index | 58 and 1691 |
| 20, 21 | Window that breaks, and broken window | 554, 556, plus the index | |
| 22, 23, 24 | Tree: normal, on fire, burnt. It has no direction | 558, 227, 230 or 233, by the base animation | 795 |
| 25 | Trash bin | 561 | 133 |
| 26, 27 | Mail box, and its state after a hit | 562, 563 | 237 |
| 31 | Advertisement on a wall | The base animation | 200 |
| 32 to 37 | Window of a building with a light that goes on and off at random. 37 is the phase where the game does not draw the object. 32 is the same picture, drawn | 1959 to 1967, plus the index | 418 and 451 |
| 38 to 41 | Gate for vehicles: closed, opens, open, closes. It opens when a vehicle is near | 395 for the orientations 0 and 128, 392 for the others | 49 |
| 11, 17, 28 | Not known | | 16 |

To turn a door, a window or a neon sign, an editor writes the orientation and the animation from the rule. A traffic light must not be turned, because its orientation is a timer.

These objects change when they are hit: the phone booth, the two windows, the tree and the mail box. No code was found that makes an object stop a pedestrian.

## The weapon slot

The 60 files have 2171 weapons. Byte 10 is 5 for a weapon that a pedestrian carries and 4 for a weapon on the ground.

Class X: the program holds a table for each weapon subtype.

| Subtype | Name in the program | Range | Full ammunition | Animation on the ground |
| --- | --- | --- | --- | --- |
| 1 | Persuadertron | 256 | 50 | 367 |
| 2 | Pistol | 1280 | 12 | 368 |
| 3 | Gauss gun | 5120 | 2 | 369 |
| 4 | Shotgun | 1024 | 11 | 370 |
| 5 | Uzi | 1792 | 49 | 371 |
| 6 | Mini-gun | 2816 | 499 | 372 |
| 7 | Laser | 4096 | 4 | 373 |
| 8 | Flamer | 512 | 999 | 374 |
| 9 | Long range | 6144 | 29 | 375 |
| 10 | Scanner | 4096 | 19 | 376 |
| 11 | Medikit | 256 | 0 | 377 |
| 12 | Time bomb | 1000 | 199 | 378 |
| 13 | Access card | 256 | 0 | 379 |
| 16 | Auto mapper | 256 | 0 | 380 |
| 17 | Energy shield | 768 | 199 | 381 |

The range has 256 units for each tile. The program also holds the price, the weight and the cost of ammunition of each subtype. A weapon with a weight above 1000 makes its owner slower. No table of damage was found.

More facts:

- The animation of a weapon on the ground is 366 plus the subtype for the subtypes 1 to 13. The game sets it in each turn.
- In each turn the game moves a carried weapon to the position of its owner and copies the orientation of the owner.
- To pick up a weapon, a pedestrian must be on its position, with an altitude difference of 128 at most. The game cuts the ammunition to the value of the table.
- A pedestrian carries 8 weapons at most. The code has this limit in two places. The largest number in the files is 6.
- A time bomb on the ground counts its ammunition down in each turn and explodes below 0.
- The program does not use the field at offset 34 as a range. The values in the files agree with the range table for 7 subtypes and are older values for 4. A guess is that an older version of the game wrote the field.

## The floor and the roads

Class X: the game has a function that gives the height of the floor in a tile. It uses the type of the tile from `COL01.DAT`.

| Type | Floor |
| --- | --- |
| 0 | No floor |
| 1, 2, 3, 4 | A slope. The height goes from the bottom of the tile to the middle of the tile along one axis |
| 5 to 11, 13, 14, 15 | The top of the tile |
| 12 | Blocked. A pedestrian cannot stand on it or be in it |
| 16 | The top of the tile, but only if a train is on the tile |

The tile number 0 never has a floor, for each type. A pedestrian can step to a tile when the floor there is not more than 32 units above or below its own height.

Roads have a second rule. A pedestrian that is not an agent cannot step on a tile of type 6, 7, 8, 9, 11 or 15, unless it already stands on a road. Type 14 is a crossing, and each pedestrian can use it.

A vehicle drives only on roads, and the type gives the direction: type 8 to larger rows, 9 to smaller rows, 7 to larger columns, 6 to smaller columns. Type 11 permits each direction.

Class A: the floor function puts 7664 of 7804 pedestrians on a floor, which is 98.2%. The rule of the libsyndicate documentation gives 7471. The count leaves out the pedestrians at altitude 1536 or above. Two of those are at exactly 1536, in `GAME32.DAT`, and the floor function does not put them on a floor.

## The five transparent tiles

Class X: the game never draws the tiles 0 to 4, and its code treats them in different ways.

- Tile 0: no floor.
- Tile 2: an invisible solid floor. A passenger cannot leave a vehicle there.
- Tile 3: open air. The game does not draw the tiles in front of an entity again there, so nothing covers the entity.
- Tile 4: the game does not draw an entity that is in this tile. In the 60 files, 1229 pedestrians, 8 vehicles and 3 weapons on the ground are in a tile 4 and are hidden.
- Tile 1: it has the type 16, the floor for trains.

So tile 3 is the correct tile for open air, and tile 4 is the tile for the inside of a building, where the game hides the entities.

## The map in the game

Class X: the size of a map is fixed in the code of the game at 128 columns, 96 rows and 12 levels. The game does not read the three sizes at the start of the map file. A map of a different size breaks each lookup.

The game keeps the shared stacks of the map file as they are. It loads the file into a buffer of 85152 bytes, so a map can hold 2999 different stacks at most. `MAP06.DAT` has 2673.

The game moves an entity that is outside the columns 1 to 126 or the rows 1 to 94 to the other side of the map.

## How the game draws

Class X. The view is 16 x 25 cells of 32 x 16 pixels.

The position of the picture of an entity is:

```
x = 32 + (tileI - tileJ) / 8
y = (tileI + tileJ) / 16 - tileK / 8 + 16
```

This is relative to the picture of the tile at column 0, row 0 and level 0. The editor uses the same formula. The number 16 was a value from a visual comparison in the editor, and the code confirms it.

The game draws the tiles first. Then it sorts the entities by `tileI + tileJ` and draws them from the back to the front. The altitude is not in the sort. After each entity, the game draws again the tiles that are in front of it and at its level or above. For this reason a wall in front covers a pedestrian.

The game finds the entities through the lists of the tiles. An entity that is in no list is never drawn and never hit. It draws 391 entities in one image at most.

The editor has the same main cases. The editor draws an entity in a tile 4 with a tint, or hides it. Two things are different in the game: an entity in a tile 3 is not covered, and the game covers by parts of a tile, not by whole tiles.

## The minimap of the game

Class X: the scanner of the game uses the type of the tile at level 0 only. The types 1 to 4 and 13 have one color, 5 and 14 a second color, the road types a third color, and type 10 is black. A vehicle, a weapon and each group of pedestrians have their own color.

## The effects array

Class A: the 7680 bytes of the effects array at offset 89448 are zero in each of the 60 files. Class X: the game has a loop that goes through this array in each turn and handles the subtypes 0 to 52. The game makes each effect itself, in a free slot. So a level file does not need to put anything there. A level file can hold an effect, and the game then runs it.

The subtypes come in groups of three: start, run and delete. The names in this table are a guess from the weapon that makes the effect. What the code does is class X.

| Subtypes | Effect | Made by |
| --- | --- | --- |
| 7 to 9 | Fire on the ground, for 40 to 49 turns | An explosion |
| 10 to 12 | Large explosion that hits 4 x 4 tiles | A rocket |
| 13 to 15 | Medium explosion that hits 2 x 2 tiles | A time bomb |
| 16 to 18 | Small explosion | A time bomb |
| 29 to 31 | Bullet | Pistol, shotgun, uzi, minigun, long range |
| 32 to 34 | Flame, which the wind moves | Flamer |
| 38 to 40 | Beam | Laser |
| 41 to 43 | Particle of an explosion, which the wind moves | An explosion |
| 44 to 46 | Rocket | Gauss gun |
| 47 to 49 | Trail of a rocket | A rocket |
| 50, 51 | Area of the persuadertron | Persuadertron |
| 52 | Very large explosion | Time bomb |

The subtypes 0, 19 to 28 and 35 to 37 have no handler. Nothing in the code makes the subtypes 1 to 6.

## What the level file does not hold

Class X: the code reads no other part of the file after the scenario array than the wind block, the map information, the objectives, the setup bytes and the task records. So the level file has no mission timer, no reward and no difficulty value. The 436 bytes after the wind block are not used.

The program selects these things by the level number: the palette, the level file and the file with the mission text (`MISSxx.DAT`). It also holds a table of the 50 territories of the world map, where each territory names its level number.

The three numbers at the start of the file do not need a special value. The seed sets the sequence of the random numbers of the level, so a different seed gives a different run of the same level.

## Other facts

- `GAME92.DAT` has the map and the map information of `GAME02.DAT`, and `GAME93.DAT` has those of `GAME05.DAT`. Class A.
- The saved games of the game are saves of the campaign, not copies of a level. They do not help to understand the level file.

## What is still not known

- Pedestrian: the field at offset 87.
- Vehicle: the field at offset 41 for a vehicle that is not a train, and the difference between the two normal states of a family.
- Object: the subtypes 11, 17 and 28, and how an object stops a pedestrian or a shot.
- Weapon: the damage of each subtype, and who wrote the field at offset 34.

The game program holds more code that reads these fields. The same method can decode them: find the code that uses the memory address of a field, and read what it does.

## How to repeat the research

This section lets a person find again the code behind a finding of class X.

The program is `MAIN.EXE` in the `SYNDICAT` folder of the game, with a size of 518713 bytes. It is in the LE format (the format of 32-bit programs for DOS). The format has a table of fixups (the places in the code that hold the address of a piece of data).

The method has four steps:

1. Read the table of fixups of the program.
2. Convert the file offset of a field to a memory address: the level file is loaded at the data object 4 plus 0x108, so the address is the file offset plus 0x108.
3. Find the fixups that point to that address. Each one is a place in the code that uses the field.
4. Disassemble the code around each place, for example with `ndisasm`, and read it. A linear disassembly loses its position at a jump table, so start again after each table.

This method finds only the code that uses a fixed address. Code that gets the address of a slot as an argument does not show under the address of a field. Follow the callers to find it.

The addresses in this table are addresses in the code object of the program. The offset in the file of the program is the address plus 0x5c00.

| Address | Code |
| --- | --- |
| 0x10290 | Main loop: draws the background and the entities |
| 0x104c0, 0x10510 | Set the "failed" flag and the "success" flag of the mission |
| 0x105e0, 0x10750 | Mission end and the loop over the 8 objectives |
| 0x10e20 | Random number from the seed |
| 0x12400, 0x122d0 | Floor height of a tile, and the search for the floor |
| 0x125f0 | Floor rule for roads |
| 0x12880 | Area hit, which sets the hit flags |
| 0x15560, 0x15660 | Setup of the computer players, and the setup of one player |
| 0x15b10, 0x15c60 | Decision of the computer players, and of one agent |
| 0x16e40, 0x16d20 | Search for a task list, and the end of a list |
| 0x1d450, 0x1d532 | Draws the entities, and the position of a picture |
| 0x1e300 | Keeps the view inside the view limits |
| 0x1eb80 | Update of the effects, with one handler for each subtype |
| 0x235d0 | Loads a map file |
| 0x23650 | Sets the health of each vehicle from its subtype |
| 0x24c80 | Gives health, body modifications and weapons to an agent |
| 0x25020, 0x25232 | Loads a level, and writes the wind block |
| 0x251ad | Selects the palette of the level |
| 0x25a10 | Commands of a player, 58 cases |
| 0x292d0, 0x29330 | Updates the wind, and adds it to a position |
| 0x29530 | Sets the position of an entity and its place in the list of a tile |
| 0x2b940 | Update of the objects, with one handler for each subtype |
| 0x2fd20 | Test of one step of a pedestrian |
| 0x30120, 0x30180 | Speed of a pedestrian |
| 0x30250 | End of an action of a pedestrian: selects the next status |
| 0x302a0 | Persuasion |
| 0x30600 | Reaction of a pedestrian to a hit |
| 0x31830 | Perception: what a pedestrian does about what it sees |
| 0x31fc0 | Runs one step of a script |
| 0x32300, 0x32480 | A pedestrian gets in a vehicle, and leaves it |
| 0x34110 | Update of the pedestrians, with one handler for each status |
| 0x36c20, 0x36730 | Road rules for a vehicle |
| 0x39890 | Update of the vehicles, which sets the animation |
| 0x39f10 | Adds a weapon to a pedestrian, with the limit of 8 |
| 0x3a960 | Update of the weapons |
| 0x43806 | Draws again the tiles in front of an entity |

Tables in the data of the program, as offsets in the file of the program:

| Offset | Table |
| --- | --- |
| 0x59d70 | Palette number of each level, 50 bytes |
| 0x59ac0 | Order of the weapons that the game selects for the computer agents |
| 0x60c60 | The 50 territories of the world map, 19 bytes each, with the level number at byte 17 |

The tables of the weapons are in the data object 2 of the program: the range at 0xa6c2, the cost of ammunition at 0xa712, the full ammunition at 0xa73a, the price at 0xa764 and the weight at 0xa7b4.

The measurements of class A need only the 60 level files and the parsers of this repository. The tests with `real-files` in their name hold many of the counts as fixed numbers, so they repeat those measurements in each test run.

