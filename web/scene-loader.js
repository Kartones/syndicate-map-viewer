import { mapFileName, parseGame } from "../parsers/game-parser.js";
import { parseMap } from "../parsers/map-parser.js";
import { composeEntityFrames, listPlacedEntities } from "./level-entities.js";
import { parseMapSource } from "./map-source.js";

/*
  fetchDataFile(name) resolves to the bytes of a data file, fetchEditedFile(name) to the bytes of a file that the
  editor saved, loadSpriteData() to the parsed sprite files.
  A level decides its own map. Without a level the scene is the selected map, tiles only.
  The selected map is a map source (see map-source.js). A level uses the original file of its map, but it keeps the
  selected source when that source is its own map, so the user can see a level on the edited copy of its map.
*/
export const createSceneLoader = ({ fetchDataFile, fetchEditedFile, loadSpriteData }) => {
  const fetchMap = ({ name, isEdited }) => (isEdited ? fetchEditedFile(name) : fetchDataFile(name));

  const loadTileScene = async (mapSource) => {
    const source = parseMapSource(mapSource);

    return {
      mapName: source.name,
      mapSource,
      map: parseMap(await fetchMap(source)),
      entities: [],
      composedFrames: new Map(),
    };
  };

  const loadLevelScene = async (levelName, selectedSource, mapNames) => {
    const game = parseGame(await fetchDataFile(levelName));
    const mapName = mapFileName(game.mapNumber);

    if (!mapNames.includes(mapName)) {
      throw new Error(`Level ${levelName} uses ${mapName}, which is not in the data folder`);
    }

    const mapSource = parseMapSource(selectedSource).name === mapName ? selectedSource : mapName;
    const [tileScene, spriteData] = await Promise.all([loadTileScene(mapSource), loadSpriteData()]);
    const entities = listPlacedEntities(game);

    return { ...tileScene, entities, composedFrames: composeEntityFrames(entities, spriteData) };
  };

  return ({ level, map }, mapNames) =>
    level === null ? loadTileScene(map) : loadLevelScene(level, map, mapNames);
};
