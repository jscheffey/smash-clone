# Platform Fighter (working title)

A browser platform fighter in plain JavaScript and Canvas: no build step, no dependencies.

**Milestone 1:** one fighter on a stage with a solid main platform and two pass-through platforms.
Run, short and full hop, double jump, drop through platforms and a placeholder jab, on a fixed
60 Hz simulation, with keyboard and on-screen touch controls.

**Milestone 2:** combat core.
- Data-driven moves (a jab and a neutral aerial), with hitboxes and hurtboxes.
- Damage percent, knockback that grows with percent, hitstun and hit-pause.
- A training dummy that shows its percent and respawns at the centre when knocked off the stage.
- A view of the hitboxes and hurtboxes.

**CPU opponent:** a rule-based CPU fighter that chases you, climbs and drops through platforms,
jabs and hops in with aerials, and recovers when knocked off. Add `?cpu=0` to the URL for the
training dummy instead.

Play: https://jscheffey.github.io/smash-clone/ (GitHub Pages, deployed from `main`).

## Controls

| Action | Keyboard | Touch (landscape) |
| --- | --- | --- |
| Run | A / D or ← / → | ◀ ▶ |
| Jump: tap for a short hop, hold for a full hop, press again in the air to double jump | Space | JUMP |
| Aim up | W or ↑ | ▲ |
| Duck, for as long as it is held; on a platform a press drops through it | S or ↓ | ▼ |
| Attack | J or X | ATTACK |
| Special | L or C | SPECIAL |
| Super: once a life, for the five fighters who have one ([docs/supers.md](docs/supers.md)) | I or V, or attack and special together | ★ |
| Shield; with a direction a roll, with attack a grab | K or Z | SHIELD |
| Show hitboxes (red) and hurtboxes (blue) | H | small button, top right |
| Debug overlay | ` (backquote) | add `?debug` to the URL |

On a phone, play in landscape. Add to Home Screen runs it full screen.

## Develop

```sh
python3 -m http.server 8000   # then open http://localhost:8000
npm test                      # simulation and combat tests (Node 20+, no install step)
```

URL flags:
- `?touch=1` shows the touch controls on a desktop.
- `?boxes` starts with the hitboxes and hurtboxes shown.
- `?debug` opens the debug overlay.

Moves and combat rules are plain numbers in `js/config.js` (`MOVES`, `COMBAT`). See
[CLAUDE.md](CLAUDE.md) and [docs/](docs/) for the architecture and conventions.

## Credits

The 3D models were made with [Meshy](https://www.meshy.ai) (CC BY 4.0), modified. The voices and most other sounds are cut from
recordings that their makers gave to everybody (CC0) on [Freesound](https://freesound.org). All of them: [CREDITS.md](CREDITS.md).
