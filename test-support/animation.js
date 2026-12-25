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

/*
  Adds the animations of a regular car, a door and a tree to the tables, and returns them.
  The animations 446, 448, 450 and 452 of a regular car start at the frames 2000, 2010, 2020 and 2030, and each one
  has 2 frames. The animations 1077 and 1078 of a door are the single frames 3000 and 3010. The animation 558 of a
  tree is the single frame 3100.
*/
export const addRuleAnimations = ({ anims, frames }) => {
  const add = (animation, first, length) => {
    anims[animation] = first;

    for (let step = 0; step < length; step++) {
      frames[first + step] = { next: first + ((step + 1) % length) };
    }
  };

  [446, 448, 450, 452].forEach((animation, position) => add(animation, 2000 + position * 10, 2));
  add(1077, 3000, 1);
  add(1078, 3010, 1);
  add(558, 3100, 1);

  return { anims, frames };
};
