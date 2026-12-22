// Every shape is one continuous stroke, because the wire is never cut.
// d: SVG path, y down. z: depth at each point, from its progress s (0..1) and position.
// level: keep it facing the reader.
// eyes: where the two eyes sit, in path coordinates. r: wire radius. eye: eye radius.

const clip = {
  d: 'M-32,-25 V55 A22,22 0 0 0 12,55 V-90 A36,36 0 0 0 -60,-90 V60 A50,50 0 0 0 40,60 V-30',
  // The inner loop runs in front of the paper, the outer loop behind it.
  z: (s) => 9 - 18 * Math.min(1, Math.max(0, (s - 0.46) / 0.1)),
  eyes: [[-60, -80], [12, -80]], r: 5.6, eye: 21,
};

export const shapes = {
  clip,
  name: {
    d: 'M-20,74 C20,78 62,54 62,26 C62,6 50,0 38,0 C14,0 4,26 4,50 C4,80 20,100 44,100 C70,100 92,78 112,30 '
      + 'C130,-12 146,-52 140,-78 C136,-94 116,-92 110,-64 C104,-30 106,60 104,130 C103,166 92,184 78,178 C60,168 84,112 138,82 '
      + 'C176,62 206,50 206,26 C206,6 194,0 182,0 C158,0 148,26 148,50 C148,80 164,100 188,100 C214,100 232,70 240,34 '
      + 'C246,8 258,-4 264,8 C272,26 264,70 264,98 C266,60 282,4 308,2 C330,2 326,40 324,66 C322,90 332,102 348,98 C364,92 372,70 378,46 '
      + 'C386,16 402,0 422,0 C446,0 460,22 460,50 C460,78 444,100 420,100 C396,100 380,78 382,48 C384,18 402,-4 428,4 C452,14 476,16 494,4 '
      + 'C488,40 488,100 514,100 C540,100 548,50 550,14 C548,50 552,100 576,100 C606,100 618,40 604,2 C612,16 630,18 648,8',
    z: (s) => 9 * Math.sin(s * 40),
    eyes: [[402, 5], [440, 7]], r: 4.6, eye: 15,
  },
  tourbine: {
    // A globe wound from pole to pole: every direction of a 360° photo.
    fn: (s) => {
      const lat = (s - 0.5) * Math.PI * 0.94, a = s * Math.PI * 2 * 8.5;
      return [100 * Math.cos(lat) * Math.cos(a), 100 * Math.sin(lat), 100 * Math.cos(lat) * Math.sin(a)];
    },
    eyes: [[-26, -34], [30, -34]], r: 3.4, eye: 17,
  },
  efeGit: {
    // Trunk down, back up as a branch, merged at the top. The eyes are two commits.
    d: 'M0,-150 V-30 A26,26 0 0 1 -52,-30 A26,26 0 0 1 0,-30 V138 A7,7 0 0 0 14,138 V104 C14,66 84,74 84,30 V-30 '
      + 'A26,26 0 0 1 136,-30 A26,26 0 0 1 84,-30 V-66 C84,-108 16,-92 6,-128',
    z: (s) => 16 * s - 8, r: 5, eye: 19, eyes: [[-26, -30], [110, -30]],
  },
  hosting: {
    // Three server units. The eyes are the status lights of the top one.
    d: 'M-112,-58 V-77 Q-112,-91 -98,-91 H98 Q112,-91 112,-77 V-55 Q112,-41 98,-41 H-98 Q-112,-41 -112,-27 V11 Q-112,25 -98,25 '
      + 'H98 Q112,25 112,11 V-11 Q112,-25 98,-25 H-88 Q-102,-25 -102,-11 V77 Q-102,91 -88,91 H98 Q112,91 112,77 V55 Q112,41 98,41 H-88',
    z: (s) => 24 * s - 12, r: 4.2, eye: 15, eyes: [[-72, -66], [-36, -66]],
  },
  ntfy: {
    d: 'M-104,62 C-76,50 -70,20 -70,-20 C-70,-66 -40,-92 -12,-96 C-16,-122 16,-122 12,-96 C40,-92 70,-66 70,-20 C70,20 76,50 104,62 '
      + 'H30 C30,98 -30,98 -30,62 H-98',
    z: (s) => 10 * Math.cos(s * 9), r: 5.2, eye: 18, eyes: [[-62, -44], [62, -44]],
  },
  silverflag: {
    d: 'M-90,150 V-104 C-50,-130 -20,-84 20,-104 C50,-120 74,-114 96,-104 V6 C66,-10 44,-4 16,8 C-20,22 -44,-20 -78,6',
    z: (s, x) => 16 * Math.sin((x + 90) / 30) * Math.min(1, Math.max(0, (x + 90) / 60)),
    r: 5, eye: 16, eyes: [[-34, -108], [10, -101]],
  },
  links: {
    // Two chain links. Each cap passes over the other link once and under it once.
    d: 'M-14,40 A40,40 0 0 0 -20,-40 H-90 A40,40 0 0 0 -90,40 H90 A40,40 0 0 0 90,-40 H20 A40,40 0 0 0 20,40 H52',
    z: (s, x, y) => (s < 0.5 ? -1 : 1) * y * 0.22 * Math.max(0, 1 - Math.abs(x) / 34),
    r: 4.4, eye: 12, eyes: [[-14, -41], [14, -41]], level: true,
  },
  envelope: {
    d: 'M-120,-70 L-10,18 Q0,26 10,18 L112,-64 Q124,-76 124,-60 V66 Q124,80 110,80 H-110 Q-124,80 -124,66 V-64 Q-124,-80 -108,-80 H100',
    z: (s) => 8 - 16 * s, r: 4.6, eye: 16, eyes: [[-34, -1], [34, -1]],
  },
};
