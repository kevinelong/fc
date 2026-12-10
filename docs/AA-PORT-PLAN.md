# Alien Alley in fc — the port that pays for the next layer of the language

`C:\Users\kevin\aa` holds *Alien Alley* (1994), rebuilt twice: a 1,673-line Rust + macroquad desktop
build and a 5.8 MB single-file HTML, both measured pixel-for-pixel against DOSBox captures of the
original `ALIEN3.EXE` (`aa/docs/FIDELITY.md`). It is a small game with unusually exact demands, which
makes it a good forcing function for fc: every capability it needs is a capability a person making a
1994-shaped game needs, and the fidelity record is a ready-made acceptance test.

Six rows, in `docs/rows/`:

| row | the game's mechanism (evidence in `aa/rust/src`) | what fc gains |
| --- | --- | --- |
| `aa-1-screen-size-declaration` | 320x200 logical screen, integer scaling | `screen size is W by H`; screen ≠ display |
| `aa-2-image-assets-and-frames` | centred tinted blits, blink frames, 5-frame explosion, 8x8 digit atlas, HUD strip | imported art of any size, frames, tint, region blits |
| `aa-3-music-and-sound-files` | three looping Ogg tracks switched by state, 11 kHz WAV effects | audio files, looping music, one-shot sounds |
| `aa-4-save-load-and-name-entry` | ten scores in a `%-20s %d` file; a name typed at game over | save/load, text entry |
| `aa-5-key-edges-timestep-and-seeded-rng` | `is_key_pressed`, `update(dt)`, a seeded star map | pressed-once keys, `delta seconds`, `seed is N` |
| `aa-6-export-with-assets-and-parity` | one HTML with art and music inside; frames compared | export with assets, parity against the 1994 captures |

Order matters: aa-2 and aa-3 sit on aa-1 (coordinates), aa-6 sits on all of them, and aa-4/aa-5 are
independent of the art pipeline but needed before a playable slice is worth exporting.

aa-1 is complete on both engines (2026-12-09). The JavaScript reference core took the declaration first; the
Rust/wasm core caught up the same day - the statement parses into `{"height":H,"type":"screen_size","width":W}`
(ast-diff 102/102), executes and runs (exec-diff 80/80), and the logical size reaches the host through a new
`screen_size()` export (packed `width << 16 | height`) that `index.html` uses to size the canvas *before* the first
frame is painted. The command buffer carries no size, so `draw-diff` still compares like with like. `screen_size` is
covered by `spec/corpus/screen_size.fc`, 104/104 node types are now exercised, and a Playwright run of the shipped
page proves the wasm engine: 320x240 with a pixel at (319,239), then 128x128 for the next undeclared program.

## aa-2 slice 1 (2026-12-09)

`image "name" is "<data uri or base64>"` declares art in the program text, and `draw image "name" at x, y
[size w, h] [on hud]` draws it - native size when no `size` is given. The host decodes each declaration
once per Run into `FC_IMAGES`, because a canvas cannot wait for a load mid-frame; the core only ever
names an image. Measured in Playwright: a 4x4 PNG drawn at `size 80, 80` on a 320x240 screen is red at
(80,90) and at (119,129), black outside, no page errors.

Still in AA2: frames (a strip drawn by index), tint, sub-rectangle blits, and the wasm core's parity -
a program that declares an image runs on the JavaScript core today and the fallback is announced. The
shape pin records `def_image` as the one uncovered node type until the Rust port learns it.

