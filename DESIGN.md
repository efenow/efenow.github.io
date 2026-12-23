---
name: efenow.xyz
description: One steel wire in a dark photo studio, bent into every project.
colors:
  ground: "#0a090e"
  text: "#f3f1fa"
  soft: "#bdb8d4"
  steel: "#d9d5f0"
  paper: "#f3e36b"
  ink: "#251c3d"
  wire-flat: "#a9a3cc"
typography:
  display:
    fontFamily: Anybody
    fontWeight: 750
    lineHeight: 1
  body:
    fontFamily: Anybody
    fontSize: 1.125rem
    lineHeight: 1.5
rounded:
  button: 16px
  small: 8px
  focus: 6px
---

# Design

Reading this as: a personal portfolio for developers, in a studio product-film style, dial ENERGY 3 / RHYTHM 3 / MOTION 3.

## Idea
One continuous wire is the only actor on the page. It arrives straight, bends into the mascot, writes the name, becomes each project and ends clipped to a yellow note. Nothing else competes with it: no cards, no icons, no badges.

## Reasons
- **Dark ground:** the owner chose a dark studio. Chrome needs a dark room with hard lights to look like metal.
- **Lavender steel:** the metal colour of the old mascot image.
- **Yellow (accent):** the notepad under the old mascot. It appears once, on the contact note, plus focus rings, pressed links and text selection.
- **Anybody:** its letters are built on the same superellipse as a paperclip loop, and its width axis lets headings stretch while the wire bends.
- **Logos:** tourbine, efeGit, efenow Hosting and SilverFlag use their logos as headings. The efenow logo sits in the header and as a print on the contact note. Never recolour or stretch them, except tourbine, which turns white on dark ground as on its own site.
- **No cards:** each project is its own wire object and its own composition.

## Wire (js/)
- `shapes.js` holds one stroke per scene as an SVG path or a function. `eyes`, `r` and `eye` are in path units.
- `bend.js` blends directions, not points, so the wire bends and never melts.
- `phone.js` hangs an iPhone in every `.phone` box, on loose springs. It swings with scroll, leans to the pointer and gives a few degrees when dragged. The box fades and blurs its lower part, so text can sit over it. The screen is the `<img>` inside the box.
- `wire.js` is plain WebGL2. The wire fills the `.stage` box of the current scene, so CSS alone decides the layout.
- New project: add a shape, then copy a `.scene` section with a matching `data-shape`.

## Motion
- Scroll bends the wire. Pointer moves the gaze. Clicking, or hovering a link, plucks the wire.
- Five quick pokes at the paperclip on the contact note open `legacy/`, the old site.
- The pause button and `prefers-reduced-motion` both stop all idle movement. Shapes then switch without bending.

## Layout
- Phone: wire on top, text below. From 760px every scene has its own 12-column placement.
- The phones are hidden when the window is too low to show them without covering text.
- Text is always real HTML above the canvas. Without WebGL the shapes are flat SVG drawings.
