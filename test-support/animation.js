/*
  The animation tables of a small sprite set for the tests, in the shape of parsers/ani-parser.js:
  anims[n] is the first frame of animation n, and frames[n].next is the frame after frame n.
  Base animation 100: the animations 100 to 107 stand still in the 8 directions, with the single frames 500 to 507.
  The animations 108 to 115 walk in the 8 directions, with 4 frames each: 600 to 603, 604 to 607, and so on.
*/
export const buildAnimation = () => {
  const anims = [];
  const frames = [];

  for (let direction = 0; direction < 8; direction++) {
    anims[100 + direction] = 500 + direction;
    frames[500 + direction] = { next: 500 + direction };
    anims[108 + direction] = 600 + direction * 4;

    for (let step = 0; step < 4; step++) {
      frames[600 + direction * 4 + step] = { next: 600 + direction * 4 + ((step + 1) % 4) };
    }
  }

  return { anims, frames };
};
