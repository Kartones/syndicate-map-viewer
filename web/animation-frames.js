/*
  The frames that an entity shows when the viewer plays its animation: it starts at the current frame of the entity
  and follows the next frame of HFRA-0.ANI. The frames form a loop. In the game files a few current frames are not
  in the loop that they lead to.
*/

/*
  The frames from start until a frame comes again: { frames, loopStart }, where frames[loopStart] is the frame that
  follows the last one. frames is the list of parsers/ani-parser.js. A frame that is not in the file ends the list.
*/
export const listLoopFrames = (frames, start) => {
  const sequence = [];
  let frame = start;

  while (frames[frame] !== undefined && !sequence.includes(frame)) {
    sequence.push(frame);
    frame = frames[frame].next;
  }

  return sequence.length === 0 ? { frames: [start], loopStart: 0 } : { frames: sequence, loopStart: Math.max(sequence.indexOf(frame), 0) };
};

/*
  The frame after tick steps from the start of a loop of listLoopFrames
*/
export const frameAtTick = ({ frames, loopStart }, tick) => {
  if (tick < frames.length) {
    return frames[tick];
  }

  return frames[loopStart + ((tick - loopStart) % (frames.length - loopStart))];
};

/*
  True when a loop of listLoopFrames has more than one frame, so the picture of the entity changes with the time
*/
export const isAnimated = ({ frames }) => frames.length > 1;
