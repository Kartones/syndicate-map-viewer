import { mapFileName, parseGame } from "../parsers/game-parser.js";
import { parseMap } from "../parsers/map-parser.js";
import { composeEntityFrames, listPlacedEntities } from "./level-entities.js";

/*
  fetchDataFile(name) resolves to the bytes of a data file, loadSpriteData() to the parsed sprite files.
  A level decides its own map. Without a level the scene is the selected map, tiles only.
*/
export const createSceneLoader = ({ fetchDataFile, loadSpriteData }) => {
  const loadTileScene = async (mapName) => ({
    mapName,
    map: parseMap(await fetchDataFile(mapName)),
    entities: [],
    composedFrames: new Map(),
  });

  const loadLevelScene = async (levelName, mapNames) => {
    const game = parseGame(await fetchDataFile(levelName));
    const mapName = mapFileName(game.mapNumber);

    if (!mapNames.includes(mapName)) {
      throw new Error(`Level ${levelName} uses ${mapName}, which is not in the data folder`);
    }

    const [tileScene, spriteData] = await Promise.all([loadTileScene(mapName), loadSpriteData()]);
    const entities = listPlacedEntities(game);

    return { ...tileScene, entities, composedFrames: composeEntityFrames(entities, spriteData) };
  };

  return ({ level, map }, mapNames) =>
    level === null ? loadTileScene(map) : loadLevelScene(level, mapNames);
};
