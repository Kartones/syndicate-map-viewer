import { mapFileName, parseGame } from "../parsers/game-parser.js";
import { parseMap } from "../parsers/map-parser.js";
import { parseSource } from "./file-source.js";
import { composeEntityFrames, listPlacedEntities, toAnimation } from "./level-entities.js";

const NO_LEVEL = Object.freeze({ levelName: null, levelSource: null, level: null, animation: null });

/*
  fetchDataFile(name) resolves to the bytes of a data file, fetchEditedFile(name) to the bytes of a file that the
  editor saved, loadSpriteData() to the parsed sprite files.
  The selected map and the selected level are sources (see file-source.js): the original file or its edited copy.
  A level decides its own map. Without a level the scene is the selected map, tiles only.
  A level uses the original file of its map, but it keeps the selected map source when that source is its own map,
  so the user can see a level on the edited copy of its map. This rule is the same for a level and for its edited copy.
  A scene is { mapName, mapSource, map, levelName, levelSource, level, entities, composedFrames, animation }, where
  level is the bytes of the level file and animation is the animation tables for a change of direction, or null.
*/
export const createSceneLoader = ({ fetchDataFile, fetchEditedFile, loadSpriteData }) => {
  const fetchSource = ({ name, isEdited }) => (isEdited ? fetchEditedFile(name) : fetchDataFile(name));

  const loadTileScene = async (mapSource) => {
    const source = parseSource(mapSource);

    return {
      mapName: source.name,
      mapSource,
      map: parseMap(await fetchSource(source)),
      ...NO_LEVEL,
      entities: [],
      composedFrames: new Map(),
    };
  };

  const loadLevelScene = async (levelSource, selectedMapSource, mapNames) => {
    const source = parseSource(levelSource);
    const level = await fetchSource(source);
    const game = parseGame(level);
    const mapName = mapFileName(game.mapNumber);

    if (!mapNames.includes(mapName)) {
      throw new Error(`Level ${source.name} uses ${mapName}, which is not in the data folder`);
    }

    const mapSource = parseSource(selectedMapSource).name === mapName ? selectedMapSource : mapName;
    const [tileScene, spriteData] = await Promise.all([loadTileScene(mapSource), loadSpriteData()]);
    const entities = listPlacedEntities(game);

    return {
      ...tileScene,
      levelName: source.name,
      levelSource,
      level,
      entities,
      composedFrames: composeEntityFrames(entities, spriteData),
      animation: toAnimation(spriteData),
    };
  };

  return ({ level, map }, mapNames) =>
    level === null ? loadTileScene(map) : loadLevelScene(level, map, mapNames);
};
