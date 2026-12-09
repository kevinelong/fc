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

The first slice of aa-1 is in: the declaration, the browser runtime and the three core copies, with
the wasm core's parity still to do (a program that declares a screen announces the JS fallback).
