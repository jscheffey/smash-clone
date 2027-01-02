# Sound: voices, moves, blows, music

Everything that is heard. Cosmetic: it reads the match and its events after each step and never changes it, so online play
and rollback are unaffected. Read before changing any of these.

| File | What it does |
|---|---|
| js/sound.js | `Sound`: starting the audio, the mixer, `sample()` (play a recording), stereo, the echo, `SOUNDS` (one synthesised sound per event), mute |
| js/bank.js, `assets/sound/` | `Bank`: the recordings, one MP3 per fighter or place, cut up by `bank.json`; fetched in the background |
| js/soundbook.js | data: what every fighter's moves, steps, landings and falls sound like |
| js/voices.js | who cries out, how often, and who has to wait (`CRIES`, `ROOM`) |
| js/fightersound.js | `FighterSound`: follows the fighters step by step and plays the book; what happens to them (`EVENTS`) |
| js/foley.js | data: whatever isn't a fighter: walls, girders, drums, glass, the crane, the jet, the items |
| js/room.js | the echo of each place (`ROOMS`): the open deck, between half-built walls, the airport's hall |
| js/impact.js | how heavy a blow is and what it sounds like, sample by sample |
| js/supersound.js, js/demolition/audio.js, js/airport/audio.js | the supers; the breakable stages' synthesised half, rain, thunder, scuffs |
| js/music.js | the music |
| tools/listen.js | what whole matches sound like, on paper |
| tools/sounds.html | every one of them on a button, to be judged by ear: https://jscheffey.github.io/smash-clone/tools/sounds.html |

John (2026-12-28): "We need better audio in general. I want fighter-specific noises for moves, getting hit, jumps, KOs, etc".
Until then everything was synthesised, and every fighter made the same blips.

## How one is put together

- **A recording on top, the synthesised sound's deepest part under it.** Recordings of small things have no bottom to them. When a
  recording is played for an event, what the game synthesises for the same one is played by `Sound.deep`: only sine notes
  below 100 Hz, and blows. While a file hasn't arrived (or never does) the whole synthesised sound stands in, so nothing waits for a download and nothing breaks.
- `FighterSound.event(e)` is asked about every event first and says `'instead'`, `'too'` or nothing; then foley.js is.
- A name in the book is looked for among the fighter's own recordings, then in `common`, then in `stage`
  (`FighterSound.find`). `'common/swing'` asks for exactly that one.
- **No two alike:** a take is never played twice running, and never at quite the same pitch. Two people playing the same fighter
  sound a little higher and lower (`TWINS`).
- **On time:** a move's swing is loudest on the step it hits, begun up to `LEAD` (10) steps ahead; the stages that play moves slower
  move it along (retime.js). Whoever is knocked out of a move falls silent with it (`silence`).
- **Acted out in 3D** (`acted` in the book): Juice Boy's cap going off, the Slugger's gum, Napoleon's horse and the Professor's hair are to be seen on the 3D
  models only ([presentation.md](presentation.md), the signature moves), so what they sound like goes over the move's own page only there: `FighterSound.acted`,
  always on for the breakable stages, and in main.js as long as the 3D renderer is the one drawing.
- **Where:** left and right follow the picture (`look`, `side`), never so far that one ear hears nothing. `room` is how much of a sound the place throws back.
- **Ducking** is a quiet shoe on the way down (`duck`). Four times in quick succession (`BOBS`) is rubbing it in, and gets a taunt to go with it; the
  next one takes another sixteen.
- A knockout's instant replay is heard as well, all but the bell; who cries out in it, and how, is left to chance again.

## The voices

Each fighter has a main performer, so that you know who it was without looking; where that one never screamed or laughed, somebody
else did, brought close in pitch and brightness. They grunt, yelp, laugh and scream far more than they speak: a word that comes
round every few seconds is a joke that dies. All of them are recordings of real people, free for any use ([CREDITS.md](../CREDITS.md)).

| | Voice | What else is theirs |
|---|---|---|
| Chud | a man in his prime, mostly pain, some swagger | leather jacket, trainers, a clapperboard when he comes back, somebody else's scenery when he goes |
| Juice Boy | a very big man, through a jug (`jugIR` in the scripts), slowed to 80% | sloshing, glugs, the cap, splashes |
| the Slugger | a hoarse one with a roar | bat, cleats, dugout, crowd, syringe, bubble gum |
| Napoleon | small, quick, some of it French, sped up to 126% | sabre, glove, boots and medals, horse, cannon, ruff and fanfare |
| the Professor | an old hand's "heh" and "aha" | papers, chalk, violin, pendulum, sparks, a real cat in the box |
| Pip | sped up to 142% | leaves, acorns, slaps, a tiny whip |
| the Looksmaxxer | bored, vain, then very upset | phone, hairspray, trainers on a gym floor, glass when the face goes |

`voices.js` decides who is heard. Every cry has a rank (a blow cuts a shout off, never the other way round), a chance, and a rest
before the same fighter has breath for another. With one other voice going, nobody shouts of their own accord; with two, nobody but a scream gets
through. Aim, from `node tools/listen.js [site|airport|classic] [n] [seed]`: somebody crying out about half the time, 13 to 19 cries a minute from
each fighter, three at once hardly ever. (The first version had 24 to 36 a minute and was at it three quarters of the time.)
A fighter hit hard enough to fly (`SCREAM`, 23 wu a step, one launch in seven) screams until something stops them; a knockout is a scream getting smaller, then whatever they landed in.
The training dummy says nothing.

## How loud

`LOUD` in fightersound.js and foley.js, `gain` in the pages. Measured on whole matches rendered offline (LUFS, everything through the game's own mixer):

| | Demolition Site, four fighters |
|---|---|
| all of it | −19.7, loudest 0.4 s −12.4, peak −1.6 dB |
| blows, recorded / synthesised | −24.7 / −24.6 |
| voices, the stage | −26.5, −26.5 |
| swings | −28.1 |
| steps, music | −38, −35 |

The Airport is about the same, a Classic duel 3 to 5 dB softer. Hits on top, then voices, then swings; nobody should notice the steps until they stop.
More than 30 recordings at once and the quiet ones are left out (`MOST`).

## The files

`bank.json`: `{ mark, files: { <file>: { <kind>: [[at, seconds, loudest], …] } } }`, times in seconds. Every MP3 opens with a click at `mark`
(0.05 s): browsers disagree on whether an MP3's run-in counts, and the click tells (`lateness`). Kinds that go round and round (`rain`, `jet`, `purr`)
are cut to join up. 4.9 MB in all; a page fetches `common`, its fighters, `stage` and its place's own, after everything else has loaded.
Unpacked (44.1 kHz, mono) they take 0.18 MB of memory a second: some 85 MB on a breakable stage's page, which has all five of its fighters.

**Adding or replacing one:** use only recordings that are free for any use (CC0), and add them to CREDITS.md. The Python scripts that chose, cut, cleaned,
levelled and packed these are not in the repository (they are with the project's files, `fighter-sounds/`): one list says who voices whom and
where in which recording each cry starts, another does the same for everything else, and one command rebuilds the MP3s and `bank.json`. A new kind needs
nothing but its name in soundbook.js or foley.js. tests/sounds.test.js checks that whatever is asked for by name is there.

**A new fighter** needs `voice` in config.js, a page in `SOUNDBOOK`, and a file with at least the cries in the test's list.

**A new event** is heard once it has an entry in `EVENTS` (a fighter's), `FOLEY`, `RUIN`, `SITE` or `GATE` (anything else's), or in
`SOUNDS` (synthesised). `GATE` must not repeat what `RUIN` has: the Airport plays both.

## Blows (js/impact.js, pure)

`heft({ damage, strength })` is how heavy one is, 0 to 1, and `blow(weight, rate, seed)` works one out sample by sample, as layers
of an impact: a snap at once, a slap, flesh giving, a thump that drops in pitch, a sub under the heavy ones, and the room
answering. A jab is a slap; the heavier, the longer, the louder and the more of it is low. Six weights, three takes of each, are
worked out just after the first key press (`workOut`, 5 to 9 ms each, one every 40 ms). With a recording on top (what he was hit
*with*: bat, sabre, glove, belly) it is played softer and duller, as the body behind it. Without one, a hard launch adds the
rush of air as they leave (`flight`, after the freeze).

- A heavy blow has the music step back for a moment (`Music.duck`, `MUSIC.duck`).
- After the compressor a soft ceiling (`softly`) rounds off what is left over: three heavy blows in one step crackled.
- The AudioContext starts on the first key, click or touch (browser rule); the iPhone silent switch also mutes it. At most 4
  synthesised sounds per step.

## Music (js/music.js, `TRACKS`, `MUSIC`)

A synthesised loop per stage (`arena` bright and driving at 132 bpm, `construction` a clanky groove at 120) and one for the
menus (`menu`, 108), each a tempo, one chord per bar and 16-step patterns (bass, square arpeggio, kick, snare, hats).
`notesAt(track, step, hurry)` is pure and tested; `Music` schedules notes 0.12 s ahead of the audio clock from a 25 ms timer,
through the Sound's output (so M mutes it) at 0.32 of the effects' volume. `trackFor(screen, game, replaying)`: the stage's loop
in a match, silence after GAME! and over the KO replay, the menu loop on the title, select, room, Gauntlet and results screens.
Overtime: `musicPace(game)` takes the tempo to ×1.12 when the squeeze starts, rising to ×1.3 as the blast zone closes, and hats
fill every off-step. N turns the music alone off and on (remembered, `platform-fighter-music`); `?music=0` starts with it off.

## Checking it

- `npm test` (tests/sounds.test.js, impact, heft, supers-page, music) and `node tools/listen.js site 12 1 "" names` (which recordings are heard, and how often).
- By ear: `tools/sounds.html` (also live) has a button for every cry, move and thing that breaks, by fighter and by stage. It plays them with
  the game's own code, in a small Classic match of their own, so whatever changes in the books is heard there too. ✕ marks one that is
  wrong, *Copy the list* names them all in one line. What the buttons are called is in `tools/soundnames.js`; a test says when a new sound has no name there.
- Claude, who made this, can't hear. What was checked: the recordings' titles and descriptions, their spectra and loudness, a speech recogniser
  (for stray words), a model that matches sounds with descriptions, and whole matches rendered to a file and measured. Whether it is any
  good takes ears.
