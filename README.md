# Platform Fighter (working title)

A slapstick fighting game for up to four, in the browser: big launches, floppy bodies, and two stages that come apart while
you fight on them. Plain JavaScript modules, drawn in 3D with WebGL 2. No build step, and nothing to install.

**Play: https://jscheffey.github.io/smash-clone/** (GitHub Pages, deployed from `main`)

- **Two stages.** At the Demolition Site the building comes down around you, with a wrecking ball, fuel drums and a storm that moves in as
  night falls. At the Airport there is an engine that swallows people, and the jet leaves at sunrise, with or without you.
- **Five fighters:** Chud, Juice Boy, the Slugger, Napoleon and the Professor. Each has one super a life.
- **Against** CPUs, each other on one keyboard or with controllers, or up to four people in different homes, by a link.
- **Practice** shows every move with the keys for it.

It needs a browser with WebGL 2 (a current Chrome, Edge, Firefox or Safari) and graphics acceleration turned on.

## Controls

| Action | Keyboard | Controller | Touch (landscape) |
| --- | --- | --- | --- |
| Run | A / D or ← / → | stick or d-pad | ◀ ▶ |
| Jump: tap for a short hop, hold for a full hop, press again in the air to double jump | Space | X or Y | JUMP |
| Aim up | W or ↑ | up | ▲ |
| Duck, for as long as it is held; on a platform a press drops through it | S or ↓ | down | ▼ |
| Attack | J or X | A | ATTACK |
| Special | L or C | B | SPECIAL |
| Super, once a life ([docs/supers.md](docs/supers.md)) | I or V, or attack and special together | right stick pressed in | ★ |
| Shield; with a direction a roll, with attack a grab | K or Z | any shoulder button | SHIELD |
| Back to the menu | Esc | Start | ☰ |

M turns the sound on and off, N just the music. Two on one keyboard have keys of their own, which are on the screen as a match starts
([docs/input.md](docs/input.md)). On a phone, play in landscape; Add to Home Screen runs it full screen.

## Develop

```sh
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # the tests (Node 20+, no install step)
```

Moves and rules are plain numbers in `js/config.js` and the stages' own files. See [CLAUDE.md](CLAUDE.md) and [docs/](docs/) for how it all
fits together; URL flags, tests and tools are in [docs/dev.md](docs/dev.md).

## Credits

The 3D models were made with [Meshy](https://www.meshy.ai) (CC BY 4.0), modified. The voices and most other sounds are cut from
recordings that their makers gave to everybody (CC0) on [Freesound](https://freesound.org). All of them: [CREDITS.md](CREDITS.md).
