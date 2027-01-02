# Status and history

What each milestone built, what still needs a human playtest, and what is deliberately not built yet.

Every entry says how things were on its day. **The 2D game is gone since 2027-01-02** (the last entry), and with it Pip, the
Looksmaxxer, the Gauntlet, party items and mutators, the tutorial, the clips to save, the Hover Deck, the Construction Site, the
bobblehead art and `?render=3d`: what is said of them below is history. The last commit that has them is `646b757`.

**Milestone 1 (done):** one fighter; a stage with a solid main platform and two pass-through
platforms; run, short and full hop, double jump, drop-through, placeholder jab; fixed 60 Hz
simulation; keyboard and touch controls; debug overlay; tests.

**Milestone 2 (done):** combat core.
- Data-driven moves: a jab and a neutral aerial.
- Hitboxes and hurtboxes; each use of a move hits a given target once.
- Damage percent, knockback that grows with percent, hitstun, and hit-pause scaled to the hit.
- A stationary training dummy with its percent above its head. It respawns at the centre after
  a KO.
- A hitbox/hurtbox view (H key, touch toggle, `?boxes`).
- Tests.

**Slapstick pass (done):** bouncing launches off floors, platforms, walls and ceilings; faster KO
tuning; cosmetic ragdoll tumbling with floppy limbs; comic hit and bounce words (removed in Sprint 2 G); screen shake; KO
flare and `ko` event; tests.

**Local two players (done):** P1 and P2 on one keyboard (2 key or `?players=2`), per-player
input frames, spawns and colours, P1/P2 percent tags.

**CPU opponent (done):** a rule-based CPU, the default one-player opponent (`?cpu=0` brings back the dummy).

**Data-driven characters (done):** stats and moves per character in `CHARACTERS`,
`makeCharacter`, per-slot characters in `Game`; self-hit and same-frame hit rules tested.

**Match loop (done):** 3 stocks (now 2), blast zones on all four sides, respawn invincibility (bubble),
HUD cards with percent and stocks along the top centre, a name tag over each fighter, title screen
(VS CPU, 2 players, training), 3-2-1-GO countdown, slow-motion GAME! finish, winner screen,
rematch.

**Feel and polish (done):** launch particles, shield (with breaks), roll, air dodge, a lying-flat
hurtbox, synthesised sound effects, idle/run/fall/attack/hurt poses; tests.

**Mechanics v2 (merged to main as PR #9):** everything below, built
on `claude/project-thread-mo5s0m` and retuned together.
- Foundation: up/special inputs with tap-jump, full movesets with fallbacks, multi-hitbox moves
  (sweet spots, hit groups), charge, motion, landing lag, helpless, armor, onLand, weight,
  fast-fall, projectiles, floaty physics (full hop ~1.1 s).
- Characters of different sizes: body rigs (`body`, `deriveBoxes`), the rig-driven renderer
  (figure.js), scaled ragdolls and effects, slot rims, Kettle (heavy) and Pip (small, seed shot and
  leaf-a-rang), the character select, `?p1`/`?p2`.
- Match pace and recovery: ledges (auto grab, hang, climb, getup attack, ledge jump, anti-stall),
  2 stocks, match clock, overtime squeeze, CPU vs CPU games and tools/matchlength.js, CPU ledge
  recovery.
- Grabs and throws for every character: grab, pummel, four throws, thrown-body hits, CPU grabs;
  Kettle's slow wide grab and heavy throws, Pip's quick grab and combo throws; ledge attacks for
  all.
- Signature mechanics: momentum hits, rally (throws and thrown bodies count), wall splat, flail.
- Balance for people (then growthScale 1.15, charge × 1.25, overtime to × 5 in 12 s): see "What the
  defaults give" in [combat.md](combat.md). CPU specials (projectiles from range, dashes, armored swings, rare slams).
- Touch: a ◀ ▲ ▼ ▶ cross and SHIELD / ATTACK / SPECIAL / JUMP on the right; grab = SHIELD + ATTACK.
- Needs a human playtest: feel of the floatiness, whether KOs at ~100% feel right, Kettle's and
  Pip's balance, overtime pressure, and the touch layout on a real iPhone.

**Party brawler (merged to main as PR #10, from the CRO research):**
- The four fixes: overtime launch growth capped at × 1.75 and shown on the clock; the victim's
  wriggle-free escape and a 3× stronger, visible flail; CPU levels (easy/normal/hard) with
  shielding, spacing, finishers and mistakes; the 60-second tutorial and the "Two lives" tagline.
- Party: 3–4 fighter free-for-all (people and CPUs), gamepads, items (bomb, soap, spring, anvil,
  glove) and mutators (moon, bouncy castle, big hits, ice rink), rules on the select screen.
- Needs a human playtest: whether KOs now come from fighting before overtime, the wriggle's
  strength, item frequency, 4-player readability on a phone.

**Sprint 1, workstreams A + B (hits decide matches; tight controls):**
- Controls: 4-frame coyote time, jump + attack on the same frame = short-hop aerial on the
  takeoff frame, a run-start burst (0.6 × run speed on the first frame), and press-to-response
  tests through `InputState` (see [simulation.md](simulation.md)).
- CPU: follow-ups on launches, edge-guards (strongs at the ledge, sometimes an aerial off it),
  aim that leads the target, a shorter reaction to launched targets, no aerials that land before
  their hitbox, sharper normal (reaction 8, cooldown 10, finisher from 90%) (see [cpu.md](cpu.md)).
- Pace: growthScale 1.15 → 1.4, overtime from 48 s over 9 s, Pip's side strong as a finisher
  (~110% on the brawler) and ~20% more damage on Pip's normals. CPU vs CPU: mean 66 → 53 s, p90
  99 → 63 s, KOs before overtime 13% → 57%, Pip mirror 95 → 63 s (see [combat.md](combat.md)).
- Needs a human playtest: whether KOs at ~78% (side strong) feel too early with people, Kettle
  vs Pip (side strong KOs at 44%), and whether coyote time / the hop aerial feel right.

**Bobblehead art (merged to main as PR #11):** the fighters' new look, see "Bobblehead
art" in [presentation.md](presentation.md). `?art=classic` keeps the old one for comparison.

**Camera and KO punch-in (Sprint 1 workstream C):** a camera that frames the fighters within
the stage's camera box, a freeze, zoom and big word on hits that will KO, and an instant replay of
the final KO before the winner screen. See "Camera, KO punch-in and instant replay" in
[presentation.md](presentation.md).
- Needs a human playtest: zoom range and speed, whether the 0.3 s freeze feels good or
  interrupts, and the replay's length.

**Construction Site stage (Sprint 1 workstream D):** a second stage with a wrecking ball on a
timer, a seesaw that catapults, and girder walls to splat on; a stage pick on the select screen;
the CPU jumps the ball. Pace goals hold on both stages (CPU vs CPU).
- Needs a human playtest: is the ball too frequent (every 11 s) or too strong (KOs ~97%), does
  the seesaw catapult feel worth setting up, do the girders save too many launches.

**Rollback netcode core (Sprint 2 workstream A):** `game.snapshot()` / `game.restore()`,
`Math.hypot` out of the simulation plus a determinism lint, js/netplay.js (input delay 2,
prediction, rollback up to 8 frames, checksums every 30 frames, resync from the host, frame
advantage), effects shown once through rollbacks, a fake network and `tools/netsim.js` (100
seeded matches at 100 ms / 150 ms jitter / 5% loss: 100 identical, 0 desyncs), and `?netsim=120`.
See [netplay.md](netplay.md). No server or real network yet (workstream C).
- Needs checking: the same input log in Safari (iPhone) gives the same checksum as Chromium;
  how rollbacks look by eye (`?netsim=120`, `?netsim=200&jitter=60`).

**The Slugger (Sprint 2 workstream B):** a fourth character with a bat (the longest reach),
Fungo, Charge the Mound, Pole Vault and The Juice down special (8 s juiced, 3 s crashed, once per
stock, KO* for juiced KOs); the CPU uses the Juice once the target is at 60% or it is behind. See
[characters.md](characters.md). Pace with four characters (`matchlength 10 1 roster`): Hover Deck
mean 52.7 s, p90 60.5, 58% of KOs before overtime; Construction Site 53.5 s, p90 62.0, 55%; the
slowest pairing is still the Pip mirror (61.1 s). Every pairing ≤ 65 s is now in the pace test.
CPU-vs-CPU win share (20 seeds each way): Slugger ~50% vs the brawler, ~60% vs Kettle, ~45–50%
vs Pip.
- Needs a human playtest: whether the Juice is a good joke or a must-use buff (if he wins by
  juicing straight away, drop `launchMul` to 1.2), whether the 3 s crash is enough punishment,
  and whether the bat reads at phone size.

**The Looksmaxxer (Sprint 2 workstream E):** a fifth character (key `looks`), a light, quick
jawline influencer with no projectile: Ring Light (a ~40-frame stun flash, 90-frame cooldown) into
Jaw Check is his KO setup; Selfie Stick (tip sweet spot at ~104 wu); Clout Chase; Mog (a shove plus
a 4 s glow-up, his hits × 1.1, 8 s cooldown). His glass face launches him × 1.2 with +4 frames of
hitstun and ends the glow-up (no comic word). The CPU uses all three specials. See
[characters.md](characters.md). Pace with five characters (`matchlength 10 1 roster`): Hover Deck
mean 54.5 s, p90 62.3, 55% of KOs before overtime; Construction Site 55.0 s, p90 61.5, 50% (both
right at the bar: the next character will need a pace retune). CPU-vs-CPU win share (20 seeds
each way, Hover Deck / Construction): ~50/45% vs the brawler, ~48/73% vs Kettle, ~23/30% vs Pip,
~55/45% vs the Slugger (Pip beats every bot; Kettle and the Slugger do worse against it).
- Needs a human playtest: whether the Ring Light stun feels fair (cut `hitstunMul` 15 if Jaw
  Check follow-ups are free), whether the glass face is fun or just a weakness (×1.1 if it
  frustrates), and whether the jaw and phone read at phone size.

**Big hits and anti-spam (Sprint 2 workstream G, from John's first playtest):** stale moves
(the same move landing again hits softer, down to × 0.45), cooldowns on Pip's seed (40 frames,
at most 2 out) and on every up special from the ground (2.5 s; the air one always works), the
CPU mixing fresh moves; growthScale 1.4 → 1.45 to keep the pace. Per-hit comic words are gone.
KO hits get a flash, shockwave, camera kick and heavy boom inside their own hit-pause; only the
match-winning hit adds a 4-step hold, zoom and slow motion. See [combat.md](combat.md) and
[presentation.md](presentation.md). Pace (`matchlength 30 1 roster`): Hover Deck mean 54.3 s,
54% of KOs before overtime; Construction Site 54.3 s, 51%. Spam bots win 0–2 of 20 against the
normal CPU (Kettle's rocket spam won 6–7 of 20 before).
- Needs a human playtest: is stale decay noticeable but not punishing, is 2.5 s on a grounded up
  special too long, are KOs loud enough now that the words are gone, is the winning hit's slow
  motion too long.

**Online play from a room link (Sprint 2 workstream C):** the screens moved out of main.js
into js/screens.js; a room server in server/ (Cloudflare Worker + one Durable Object per room:
6-character codes, a host key, two single-use seats, Origin check, per-IP rate limits, expiry);
WebRTC data channels with STUN, optional TURN, and the server's WebSocket as the last-resort
relay; js/session.js for picks, host rules, start, rematch, change fighter, ping, version check
and lost connections; the ONLINE screen with the IP notice. See [online.md](online.md). Tested
with the fake network in Node and with two Chromium pages against `wrangler dev` (direct and
relayed, 0 desyncs).
- Deployed 2026-12-20 with John's yes (STUN only, no TURN key):
  https://platform-fighter-rooms.joscheffey.workers.dev, set as `ONLINE.server`. Checked live from
  two Chromium pages: direct and relayed, 0 desyncs.
- Needs a real test: two homes (the sprint goal: 5 matches, no desyncs or disconnects), Safari
  on an iPhone against Chromium, a network that needs TURN.

**The Gauntlet (Sprint 2 workstream D):** a solo run of six fights from the title (GAUNTLET →
pick a fighter): easy, normal, 2-v-1 vs two easy CPUs, a mutator round, hard, and a boss: a
double-size Kettle (`bigKettle`, `scaleCharacter`) at hard level on the Construction Site. Three
continues (each costs 25% of the score), a score from time, damage taken and style, a local best,
and a results card naming the run's best KO. Lineup `team`s make the 2-v-1 work.
`node tools/gauntlet.js 60`: a hard CPU clears 35–42% of runs, a run takes ~8.8 min (p90 10.2).
- Needs a human playtest: boss difficulty for a person, the continue cost, the score weights.

**Clips and music (Sprint 2 workstream F):** the final KO's instant replay is recorded as a
~3 s video (WebM, MP4 on Safari) with sound, saved from the results screen (SAVE KO CLIP / P).
A synthesised loop per stage and one for the menus, faster in overtime; N toggles the music,
`?music=0` starts without it. See [presentation.md](presentation.md).
- Needs a playtest: is the music annoying after ten matches (volume, loop length), is the clip
  worth sending, Safari's MP4 recording (untested here: Chromium only).

**Demolition Site showpiece (2026-12-23):** `demolition.html`, a destructible 3D test version
of the Construction Site (Chud against Juice Boy): floors give way, walls can be smashed through,
barrels explode, a load of beams drops, and big hits knock fighters limp. See
[demolition.md](demolition.md).
- John (2026-12-23): the direction is good, keep iterating until he says it's good. First round:
  the wrecking ball is now a real pendulum on a crane (it was a scripted sweep), matches are two
  lives and about 54 s with the wreckage building toward the end, and there is a frame-rate readout.
- Four fighters (the default, CPUs in the empty places; a duel is a menu choice).
- John (2026-12-24): the site is too chaotic to get a feel for the fighters and moves. A slower pace
  is now the default there, with a switch back to the original to compare (`pace.js`). He likes it,
  so it stays the default; the regular game's pace is unchanged.
- A practice mode: any fighter against a dummy, every move named and ticked off, half speed.
- Hits bend the body where they land; fighters fly loose, turn over to land on their feet and pick themselves up off the floor.
- Fighters notice things: they watch the action, duck under the ball and what is thrown, rock when the floor shakes, teeter at edges, slump as damage mounts and windmill on a long fall.
- Drums, blocks, lumps of wall and floor and a steel beam can be picked up and thrown (`props.js`).
  Needs a playtest: whether people find it, and whether a block is worth the slower legs.
- The Slugger's 3D model is on this page too (its own baseballs in white); matches still run
  about 55 s.
- Online from this page only: room links, up to four, CPUs in the empty places, using the main
  game's room server and netcode. Tested between headless browsers against a local room server,
  not between homes; the live server needed no change.
- Seventh round: rubble is smaller and dustier, gets kicked aside, and no longer piles up.
- Sixth round: the winner dances with the camera on them, and the results sit under them.
- Fifth round: the match-winning blow plays slowly with the camera on whoever is flying, and a
  knockout is a burst of their colour rather than a glassy ring.
- Fourth round: drums go up as fireballs that cool into smoke, a big hit flashes as a ragged
  burst rather than a ring, and the camera sits closer.
- Third round: a finale. About 40 s in, the tower crane groans, its jib comes down across the
  right of the site and breaks up, and the ball drops. Deterministic (jib.js).
- Second round: heavier rubble with dust and a thump where it lands, beams and drums that tip and
  bounce, limbs that trail on a limp body, less fog from breaking concrete, about a quarter fewer
  draw calls. Not known: how it runs on real hardware and phones.

**Four-player online (2026-12-23):** up to four people join one room from a link (a star round
the host), pick on one select, and the host fills empty places with CPUs and presses START.
Someone who drops is taken over by a CPU; a late joiner is in the next match; 2D and 3D pages
play together. See [online.md](online.md). Tested with four Chromium pages against `wrangler
dev`, not across homes.
- The four-seat room server was deployed 2026-12-23 with John's yes; checked from four Chromium
  pages on the live site, 0 desyncs.
- Needs a real test: three or four homes, how 100-150 ms feels with four, Safari on a phone.
- Not built: host migration (the host leaving ends the room), TURN, spectating.

**Demolition Site, light and scenery (2026-12-24):** after John kept the slower pace and asked for
better graphics. Evening falls during the match (sunset to floodlit night), the sky and city are
rebuilt, the concrete is wet and reflects the fight, and things cast contact shadows. Cosmetic only:
the simulation is unchanged. Unchecked: frame rate on real hardware, Safari, the lamps' sound by ear.

**Demolition Site, a closer camera (2026-12-24):** late in a match of four the camera was pulled far
back about a third of the time, mostly by one fighter sent flying or coming back, and everyone was
tiny. It now stays with the fight and leaves a straggler to an arrow with their name; a person's own
fighter is always in the picture. Playtest: does it ever lose somebody you were watching?

**The Airport (2026-12-24):** John asked for a stage "loosely modeled on Terminal" from another game.
Built as our own airport on its own test page (airport.html, [airport.md](airport.md)): an engine on the
jet's tail that swallows people and spits them through the lounge, a runaway buggy, and a finale where
the jet takes off with everyone on it. Awaits his playtest: is the engine fair, does the take-off come
at the right time, and is it different enough from the Demolition Site.

**The Airport, round two (2026-12-24):** the first half was a warm-up: the engine only reached people on the
roof, where few were, and the suitcase standing there kept choking it. Its blast now blows over the bridge
and, once the glass bursts, through the lounge; it runs twice before the jet leaves; it and the buggy hit
harder; the taxi is shorter. First knockout at 22 s rather than 32 (four CPUs). Playtest: is being blown
about funny or a nuisance, and is the engine now too strong?

**The Airport, the escape slide (2026-12-24):** nobody had a say in what the stage did. A red box on the jet's
nose now blows out an inflatable slide, once a match, into whoever hangs from the edge or stands below; then
it is something to bounce on. Playtest: is the box noticed, and is it worth going for?

**Demolition Site, attack trails (2026-12-24):** each fighter's attacks leave their own trail (teal
slashes, thick juice, purple and gold bat arcs; red on the Juice), a glint warns of a big hit, and hit
bursts are smaller, point the way of the blow and carry its owner's colours. Cosmetic only. Unchecked:
frame rate on real hardware, Safari.

**Demolition Site, the crane's controls (2026-12-24):** the site did little to decide a match and
nobody had a say in it. A box now hangs over the middle: hit it while its lamp is green and the wrecking
ball swings, on the side of the arrow. The same number of swings as before, but called. Playtest: is it
noticed and understood without being told, and is it too easy to be the one under it?

**Demolition Site, a portable toilet (2026-12-24):** halfway through a match there was nothing left to knock
anybody through. The crane now sets one down at about 22 s, and again later: knock somebody through it, or
break it and throw the bowl. Playtest: is it funny the fifth time, and is it ever just in the way?

**Demolition Site and Airport, front page and results (2026-12-24):** the fighters stand on the front page to be
picked, in place of a dark list of buttons; the key help is legible; the results show places, knockouts,
damage and pieces broken instead of lying over the damage cards.

**Marks on the fighters (2026-12-24):** soot after a blast, dust after going through a wall or floor, scuffs as
damage builds; they wear off. Drawing only, on both breakable stages.

**Fighters take up room (2026-12-24):** on both breakable stages two fighters no longer stand inside each
other: on their feet they ease apart, and when they cross, one passes in front. Playtest: does being
nudged ever feel like the controls are fighting you?

**Not built yet (deliberately):**
- Directional influence (DI; flail replaces it); knockdowns and techs; air grabs.
- Ledge trumping, ledge rolls; a respawn platform.
- Teams.

**The Slugger in 3D (2026-12-23):** John's sculpt is in `?render=3d` as the third skinned model,
with his bat, syringe, fungo ball and tied-back dreads built by the game and key poses for his
moves. See [presentation.md](presentation.md).
- John's verdict on the first version: "Be way more ambitious with Slugger. He should look
  incredibly smooth and fun and cool. Steroids should make him have visible rage. His moveset is
  kinda boring. IMO most of his moves should be with two hands on the bat, including his idle."

**Napoleon and the Professor on the Demolition Site and the Airport (2026-12-25):** all five fighters with a
model can be played on both, offline and online, with everything they set down (gear.js).
- CPU vs CPU at the slower pace (400 matches a setting, 25% or 50% is even): four fighters on the site Chud 18,
  Juice Boy 26, the Slugger 36, Napoleon 20, the Professor 26%, median 80.7 s; on the Airport 24 / 22 / 28 /
  18 / 33%, 75.9 s. Duels 39 / 47 / 58 / 51 / 56% (75.5 s) and 47 / 53 / 48 / 46 / 56% (65.0 s). The Slugger led
  the site before they came.
- Needs a human playtest: whether the cannon and the holes are readable among everything else that moves.
  Phone frame rate and Safari are unchecked.

**The Professor (2026-12-25):** a seventh fighter (key `professor`), in 3D as John's sculpt (the fifth skinned
model) and in 2D a stand-in body. Three different attacks landed in a row charge his hair, and his gravity
well becomes Critical Mass; also a wormhole anyone can use, a bubble of slow time and a violin nobody
wants to hear. See [characters.md](characters.md).
- Changed from the design for balance: weight 100 (not 94), a faster run and faster attacks; as designed he won
  7.5% of CPU matches.
- CPU vs CPU (200 each): he wins 50% vs Chud, 54% vs Juice Boy, 39% vs Pip, 40% vs the Slugger, 69% vs
  the Looksmaxxer, 36% vs Napoleon; 48% overall. Pace with seven (`matchlength 10 1 roster`): Hover Deck
  mean 53.9 s, p90 61.1, 55% of KOs before overtime; Construction Site 54.4 s, 60.8, 55%.
- Needs a human playtest: whether mixing attacks for the charge is fun or fiddly, whether half speed in the
  bubble is annoying to be in, whether people use his holes against him. Sounds have not been heard by anyone.

**Napoleon (2026-12-24):** a sixth fighter (key `napoleon`), in 3D as John's sculpt (the fourth skinned
model, [presentation.md](presentation.md)) and in 2D still a stand-in body. His hat comes off in a big hit and he is in a tantrum until he has it back;
a field cannon anyone can turn round; a stick horse; an aimed barrel recovery; a counter. See
[characters.md](characters.md).
- CPU vs CPU (200 each): he wins 49% vs Chud, 59% vs Juice Boy, 50% vs Pip, 37% vs the Slugger, 61% vs
  the Looksmaxxer; 51% overall. Bareheaded a third of the time. Pace with six (`matchlength 10 1 roster`):
  Hover Deck mean 54.0 s, p90 61.6, 55% of KOs before overtime; Construction Site 54.4 s, 62.6, 53%.
- His 3D look awaits John's verdict: the size of the hat, the angry face, the frame round the Portrait.
- Needs a human playtest: whether the tantrum is fun or something to milk (raise `takenMul`), whether
  people turn the cannon round, whether the horse is too hard to stop. The CPU rarely lands the horse, the
  cannonball or the counter, so those numbers have hardly been tested.

**Slugger overhaul (2026-12-24):** two hands on the bat for his stance, run and swings; five Mixamo
clips; visible rage on the Juice; and a new moveset (Triple Play, Moonshot, Earthshaker, a two-turn
Batting Circle, Stake Driver with a pogo, Dizzy Bat in place of Charge the Mound, batting
projectiles back, a roar). The moves and their effects are in the 2D game too; its art is unchanged
apart from the new effects.
- CPU vs CPU (60 a side): he wins 61% vs Chud, 57% vs Juice Boy, 55% vs Pip, 54% vs the
  Looksmaxxer (before: 54 / 58 / 23 / 47%). Playtest whether he is now too strong.
- Unchecked: phone frame rate (the rage adds a second skinned draw while juiced), Safari, sound by
  ear, and how the new moves feel in the hand.
- John on a close-up of his idle, against a photo of Manny Ramirez at the plate: "His hands and the
  bat are all wrong." So (same day): real gripping hands in batting gloves, a bat with a thin handle,
  a knob and a slimmer barrel, a proper batting stance, moves that start from it with the left foot
  leading, a closed mesh with clean colour edges, and a timing bug fixed that froze his captured
  swing and roar between keys. Cosmetic only: no move's numbers changed.

**Smoother breakable stages (2026-12-25):** half the draw calls for the same picture, everything built
on the loading screen instead of mid-fight, rubble, smoke, floppy bodies and ropes drawn between steps,
and a picture that turns itself down and up to keep the frame rate. See Smooth running in
[demolition.md](demolition.md). Also fixed: at the Airport sooty fighters didn't smoke, and each rematch
kept the last match's models in graphics memory. Needs a person: the frame rate on a real computer and phone.

**Breakable stages, looked at closely (2026-12-25):** 418 stills of two matches and 100 matches without
pictures, for what looks wrong. Score cards with the fighters' faces instead of see-through boxes; a face
badge for whoever is off the screen or behind the cards; no "CPU" over every head; the keys out of the
middle of the picture; no grey fog on a night knockout; dimmer city windows behind the fighters at night;
work lamps with lamps in them; the toilet's roof dark once it is off; every fighter and the crane's move
visible in the practice panel; two and two in a phone's results. And CPUs coming up through a hole pick a
side and stick to it (two of them once hopped past each other for 19 seconds; `SITE_PROTOCOL` 11).

**Breakable stages, smooth motion (2026-12-25):** every joint of all five fighters measured step by step over
four matches. Turning round comes past the camera instead of flipping in one step; spins cut short,
attacks from the air and forearms no longer jump; nobody skates when they run; and CPUs waiting their
turn no longer twitch left and right (25 times a minute each before, `SITE_PROTOCOL` 12, the Airport's 6).
The camera sets off and stops gently.

**Smoother still, and in `?render=3d` (2026-12-25):** John: "some of their animations still look too choppy". Causes
found: legs going round at twenty steps a second with a stop in every step, key poses that came to rest on every key
(all but the Slugger's), whoever landed a hit shaking and flashing along with whoever took it, a body coming round
that swung past upright and back, and `?render=3d` turning everyone in one step. All fixed, in both; jerks per 1000 poses 117 to 60.
Chud and Juice Boy were repainted from their sculpts with clean borders, and the paint that came through Juice Boy's
window is gone. `?quality=low` no longer stops the breakable stages from starting. The main game's CPUs were not looked at.

**Breakable stages, limp bodies (2026-12-25):** how long a fighter is out of its player's hands, measured over 180
matches. Any button on the way down brings a limp fighter round once its time is up (the marker over
its head flashes), and repeat hits on a limp body count for less (`SITE_PROTOCOL` 13, the Airport's 7).
Needs a person: whether the flash is noticed, and whether it takes the fun out of a long fall.

**The Slugger on the Demolition Site (2026-12-25):** he won too often there, so (John's OK) he weighs 110 instead of
125 on that stage at the slower pace (`HERE`, js/demolition/match.js; `SITE_PROTOCOL` 14); moves and look unchanged.
Four CPUs, 900 matches each way (25% is even): the Slugger 33.1 → 25.6%; now Chud 21, Juice Boy 26, Napoleon 23, the
Professor 30%. Duels (400): 67 → 57%. The Professor now leads four-way; left alone.

**Jumps (2026-12-25):** every fighter held two still poses for a whole jump and turned over like a plank for the
second. Now a jump flows from the push off to the landing (js/airborne.js; `?render=3d` too), with a leap off a run,
a tucked somersault (a pirouette for Napoleon) and knees that take the landing. Also: nobody flips over in one
step when they jump while coming round, a body knocked cold at an edge no longer sinks through it, and the low sun
no longer washes out whoever is in front of it (post.js: glare and bloom near the sun mostly stay behind the fight).

**Rolls, dodges and ledges (2026-12-25):** in 3D a roll was a straight body turning over in mid-air, an air dodge one still
pose, and on a ledge one hand held on to nothing and the climb was a lift. Now (js/evade.js) Chud and the Professor
tuck and roll, Juice Boy tumbles, the Slugger slides feet first and Napoleon turns on his toes; a dodge curls up and
spins; and they hang from both hands and climb knee first. Only the picture: timings and hurtboxes are as they were.

**A safe night with friends (2026-12-25):** from a review by six agents (plan: "Smash Clone: next steps"). No more
regrab loops ([grabs.md](grabs.md)); an online match goes on while someone's tab is in the background; the host can
start without whoever wandered off, or remove them; guests are told when the match is waiting; and all five fighters
can be picked in the breakable stages' rooms. `ONLINE.protocol` 9. See [online.md](online.md).

**Bowling (2026-12-25):** on the breakable stages a launched fighter knocks over whoever is in the way (about 8 times
a match of four on the Demolition Site, 3 or 4 at the Airport; match length unchanged). `SITE_PROTOCOL` 15, the
Airport's 8. Needs a person: whether it reads as funny or as being hit by nothing.

**Picking people up (2026-12-25):** a fighter who is knocked out on the breakable stages can be lifted overhead,
carried about and thrown (js/demolition/lug.js). `SITE_PROTOCOL` 16, the Airport's 9. Needs a person: whether there is
time to get to them, and whether being carried is funny or annoying.

**One front door (2026-12-25):** John: "Yes, and put 3D up front". The title leads with the Demolition Site and the
Airport, a room link for friends and practice; the 2D game's modes are a small row under "Classic 2D". The 3D pages no
longer call themselves tests, link back, and every page has a picture when its link is pasted in a chat. Old links and
flags work as before. Also: match reports to copy and "Test this computer" ([demolition.md](demolition.md)).

**One room for the evening (2026-12-25):** the host of a breakable-stage room can change stage without a new link,
people can type a name, and the room keeps count of who has won. `ONLINE.protocol` 10. See "An evening in one room" in
[online.md](online.md). Checked with two pages over real data channels on one computer. Needs people: two homes.

**What a machine can check (2026-12-26):** John was away, so this round took only what needs nobody's hands.
- tools/soak.js: over 1,000 random matches on every stage, no crash, endless match or rollback difference. It found
  CPUs at the Airport walking against the lounge glass or the cockpit for 15 s and more in about 1 match in 10; now they
  break the glass or jump (`unblock`, gatecpu.js). The Airport's `PROTOCOL` 10, `ONLINE.protocol` 11.
- The same matches in Bun, which runs on JavaScriptCore, Safari's engine, come out identical to Node's. That covers
  the simulation, on one kind of processor; Safari's drawing, sound and connections are still untried.
- tools/combos.js: Juice Boy had no real second hit on most rivals, the Professor none on Juice Boy, and Ring Light did
  not lead into Jaw Check on four of seven. Fixed with a few frames on Juice Boy's and the Professor's down throws and Ring
  Light. The longest string found is five hits.
- CPUs use the down throw under `uthrowPercent` (`dthrowChance`), and follow it up about one time in four.
- Phones (Chromium at iPhone sizes): the small iPhone's menu button is clear of the score cards, the buttons read over
  the white jet, and text boxes no longer make an iPhone zoom in.
- Found and left alone: in the 2D game Pip wins about two CPU duels in three (63 to 73%).

**Four reviewers (2026-12-26):** John: "Keep working on the gameplay, graphics and physics. Use several different
perspectives to identity bugs/potential improvements". Four agents (physics, play, art, animation) found 27 things in
the live game; these are fixed. `ONLINE.protocol` 12, `SITE_PROTOCOL` 17, the Airport's 11.
- Physics: loose things no longer hang past edges or sink through floors, and the ball and the buggy knock them about;
  the finale's ball lands on the site (0 of 20 matches before, 20 of 20 now); weight and strength count.
- Play: a direction let go a few frames early still counts; shield, direction and attack is a grab in either order; up
  specials go the way held; the Airport's engine ends 16% of lives, not 23%; its blast no longer keeps people from
  getting back to the leaving jet (falls behind it down by a third); a winner can't lose a life after the end; the
  Professor's up strong hits a short rival in front of him.
- Animation: nobody spins round on being picked up; a slam reaches the floor; the Professor's Shortcut takes the body along.
- Picture: fighters who can't be hit stay readable on a bright sky; no white glare at the Airport; a still front menu.
- Left alone: Juice Boy's juice strip changes side at once when he turns.

**Movement and hits (2026-12-26):** John: "Keep working on the game's feel. Movement should feel tight and responsive and
natural. Landing a hit should feel rewarding and have weight to it." John was away, so it was judged by measuring,
footage and CPU matches. Every mode; the picture's part is mostly the breakable stages'. `ONLINE.protocol` 13, `SITE_PROTOCOL` 18, the
Airport's 12.
- Moving, at the Slower pace: a run stops in 4 or 5 steps (was 7 to 9) and 9 or 10 wu (was 15 to 25), and is going the other
  way at speed after 4 or 5 (was 8 or 9). In the air, letting go of the direction pulls up; a jump keeps its hang and its height, and
  comes down quicker; a tap is a short hop more reliably; ▼ pressed on the way up falls from the top. On a 60 Hz screen the
  picture shows a press one frame sooner (loop.js). Bodies lean into starts, stops and turns, and turn round in 10 steps, not 15.
  Getting back from off the stage is no harder, and every KO percent is as it was.
- Hits: the freeze goes by the damage as well as the launch (a jab 4 steps, the heaviest 18, was 16); a hard launch
  covers its first steps twice as fast, then flies the same path; the camera is knocked the way the blow went; the
  struck body shudders that way, leaves with the first step and trails smoke; blows sound like blows (js/impact.js), not a bonk and
  a slide whistle; controllers rumble (js/rumble.js).
- CPU matches: four at the site 83 to 85 s, at the Airport 82 to 85 s; Classic duels 55 to 54 s; the Gauntlet cleared as
  often. 100 random matches on every stage came out the same in Node and Bun, and online ones over a bad link stayed in step.
- Found on the way: tools/soak.js compared a hash that was nearly always 0, so its "identical" of PR 110 proved
  little. It compares the real one now, and they are.
- Unchecked: how any of it feels in the hand, the sounds by ear, a real controller, a real graphics card, Safari.

**The look of the 3D game (from 2026-12-26, in rounds):** John, after the round above: "Looks great, let's keep going. Be even more
ambitious. I want it to look amazing". The picture only: no move, timing or collision changes. Judged from footage by Claude, not by John yet.
- Fighters: baked creases and shadows, and cloth, skin, hair, metal, glass and leather that each take the light their own way
  (js/materials3d.js, tools/shade.js); the blur of the far city no longer puts a halo round heads.
- Light, both breakable stages: it comes from behind, so shadows fall toward you; haze with beams of light and shadows in it; smoke and
  fire that are lit and cast in shadow; blows, blasts, fires and knockouts light what is round them; new colours for the sunset, the night and the morning.
- The Demolition Site's storm: cloud, wind and rain come in as night falls, the floor floods into a mirror, everything and everybody gets
  wet, lightning, one of which strikes the crane that then falls. Picture and sound only (js/demolition/storm.js, rain.js).
- The Airport: an oak and terrazzo lounge, a jet of painted and bare metal with proper wings and fans, a terminal with people in it, a
  wet apron that mirrors the lamps, trees, hangars and mist along the runway, and real clouds to climb through into the sunrise.
- Blasts and knockouts: fire and smoke are film of a simulation of ours (tools/film.js), lit live by the stage around them: drum
  blasts that choke on their own smoke, knockouts as a burst of burning gas in the loser's colour, always in the picture and
  pointing into it, spilt fuel burning, soot on the floor, dust and smoke that roll and come apart; heavy blows drive the air on ahead;
  hot air shimmers over fires and behind the Airport's engines.
- Round the fight: a title that is two stopped moments with the camera going round them, and loading screens to match; matches open on a
  flight in and end with lamps, a slow turn and golden sparks on the winner; streets, houses, traffic and towers round the site.
- Found by looking closely: stripes of false shade on whatever is seen at a slant, rubble like dice, player colours flashing up on
  faces behind flying bits, a cardigan that looked like pixels, fire as pale as a peach under the lamps, knockouts that washed out over
  the Airport's bright sky, a yellow one turning olive as it cooled.

**Supers (2026-12-27):** John: "I think maybe some of the fighters should have more 'super' moves, like Captain Falcon's Falcon Punch
or Luigi's Misfire. Something that's high risk, high reward, but super hype to land in a 4 player match". The five fighters with 3D
models have one each, one a life, on attack + special together; every mode and page ([supers.md](supers.md)). `ONLINE.protocol` 14,
`SITE_PROTOCOL` 19, the Airport's 13.
- Read as: five different gambles, not five big punches. Chud commits, Juice Boy aims, the Slugger waits, Napoleon sets down
  something nobody controls, the Professor holds his nerve. No words on the screen: a star on the score card, a stance, a sound.
- CPU matches of four are 3 or 4 s shorter (77 s at the site, 75 s at the Airport). A super makes one knockout in four at the site, one
  in six at the Airport. CPUs keep theirs until somebody is hurt enough to fly.
- Found on the way: on their way down they cut the Demolition Site's hung beams loose, which took the middle of the floor out early on in
  half the matches. They go by in front of them now. Three knockouts at once were a strobe (`Glares`, blows.js), and past 100% the lives
  stuck out of the score cards on smaller windows.
- Unchecked: by hand, by ear, on a real controller, phone or graphics card. Whether the wind-ups are tense or just long is the
  first thing to ask.
- 2026-12-28, John: "The CPUs don't use the supers". True one on one (none in 4 of 5 Classic duels, 2 of 3 Gauntlet fights, about half
  of those on the breakable stages): only matches of four CPUs had been measured. They now look for a moment with time to wind up,
  don't die with it unused, and are quicker about it against one opponent; Napoleon knocks his own gun round at whoever got behind it.
  tools/superuse.js counts it with a person in the match. `ONLINE.protocol` 15, `SITE_PROTOCOL` 20, the Airport's 14.

**Sound (2026-12-28):** John: "We need better audio in general. I want fighter-specific noises for moves, getting hit, jumps, KOs, etc".
Until now everybody made the same synthesised blips. How it works and how to change it: [sound.md](sound.md). `ONLINE.protocol` 16,
`SITE_PROTOCOL` 21, the Airport's 15.
- A voice for each of the seven, each with a main performer of its own, and sounds of their own for every move, step, landing and fall: 666 takes cut out of
  348 recordings of real people and things, all free for any use (CC0, [CREDITS.md](../CREDITS.md)). They are the first recordings in the game; the rule in
  CLAUDE.md says so now. Mostly grunts, yelps, laughs and screams; words are rare.
- The stages too: rubble, steel, glass, drums, rain, thunder, the crane, the jet, a boxing bell to start and end. Left and right follow the picture, and each
  place has its own echo. Menus tick; each fighter has a line when picked and another when it wins.
- One mouth per fighter and room for one or two voices at a time: the first version had somebody crying out three quarters of the time.
- 4.9 MB, fetched after everything else; until it is there the old sounds stand in.
- Found on the way: late in overtime the top edge came down to where people come back, so coming back could cost the next life too (once it left a
  match without an end); and the picture's forecast of a knockout ran down the real fighter's cooldowns, so that a hard hit brought a special back
  early, and online the two sides disagreed until the next resync. Both fixed.
- Unchecked: all of it by ear; `tools/sounds.html` has every sound on a button, to be marked. What to ask John: which voice doesn't fit, what gets on his nerves after ten minutes, whether it is too loud or too much.

**Chud's forward air (2026-12-28):** John sent a picture of it ("slapstick flying hip-thrust"), with numbers: a deep C of a back, arms and
legs flung behind, a golden burst off the star on his belt on a clean hit, and a wink. Only how it looks has changed: its reach, timing,
damage and launch are as they were (`sweet: true` on the belt's hitbox tells the picture which hits are clean ones; it is in the online
build's fingerprint, like everything in config.js).
- His numbers are in `TRACKS.fair`, but for two. `nod` 0.55 would have put his chin on his chest (it turns the other way round from how it
  sounds): it is 0.05, and the chin comes up with the wink. The far foot can't get as far back as −0.65: that leg is out straight.
- The painted buckle is too small to see in a match, so a star swells out of it for the move, and is gone after it.
- At full stretch there was still air between the star and whoever it hit. John, asked whether the hit should get shorter for it: "Yeah please
  shorten it". So the belt's box now ends where the star does, 28 wu ahead of him (it was 45), and is 18 wide, which leaves as many of his hits
  clean ones as before (69%). Drifting forward he hits Juice Boy from 115 wu away, counted from the press (it was 132). In 100 hits each out of
  CPU duels, as drawn: more than 3 wu of air in 24 of 55 clean ones before, in 6 of 55 with that. The rest is people drawn narrower than their
  boxes (17 wu at the Slugger's waist), so the picture does the last of it: his hips are drawn driven all the way in while the hit freezes
  (docs/demolition.md). From the star to their trunk, arms left out, that leaves more than 3 wu in 1 of 54, and in 25 of 55 at the start.
- What that does to matches: Chud wins 44% of 1,200 duels between normal CPUs (43% before), but a CPU swings it about half as often (0.8 times
  a duel, was 1.5), because it only swings what reaches.

**A signature move each (2026-12-31):** John: "Let's keep cooking", and nothing more, so what to do was picked for him, with his notes on Chud's
forward air as the measure: one ordinary move each for Juice Boy, the Slugger, Napoleon and the Professor with as much to look at as that one.
What each does is in [presentation.md](presentation.md). Picture and sound only: no number in config.js has changed, nor anything else of the simulation,
and it needs no new online version.
- Which moves: 28 of the 36 ordinary attacks of these four are like Chud's in at least five of six things (how many boxes, angle, damage, which sides it
  reaches, how soon it hits, whether it shoots), much as a reviewer once claimed of the whole roster, and the back airs most of all. So three back airs, and Juice Boy's up air, since that is where his
  cap is. The Slugger blows bubble gum and bats without looking, Napoleon is thrown by his own painting, the Professor rubs up his hair.
- Hits that landed with air to be seen between the two (what John had shortened Chud's reach for): in 44 duels of CPUs 19% of 1,049 blows had more than
  8 wu of it, on every fighter. Making every move shorter would have changed who wins, so the picture closes the gap: whoever lands a blow lunges or drifts right up
  against whoever they hit while it freezes ([demolition.md](demolition.md)). 4% are left, most of them shocks through the floor, papers and sparks.
- Found on the way: Chud's jab left its light on the wrong fist and Juice Boy's and the Slugger's ledge attacks on a foot, when they hit with a head and a bat;
  the back foot of a lunge hovered; a trail stopped short of the fist that had just been moved.
- Of their sounds only the gum is a new recording (the cork, the neigh and the crackle were in the bank); the voices are heard as often as before.
- Unchecked: by hand and by ear. What to ask John: which of the four isn't funny after the tenth time, and whether the lunges read as weight or as sliding.

**Ducking, and jumping on Space only (2027-01-02):** John: "Let's make up not be jump, just space. Also, let make down be duck like in smash (also so
you can t-bag)." `ONLINE.protocol` 17, `SITE_PROTOCOL` 22, the Airport's 16. The rules are in [simulation.md](simulation.md), the keys in [input.md](input.md),
the look in [presentation.md](presentation.md).
- Up only aims now, on the keyboard and on a pad's stick and cross (X and Y jump). Two on one keyboard can't share a Space bar: player two jumps with Enter.
- Down and up again take about four steps each in the picture, so that it can be tapped as fast as a thumb goes. All five 3D fighters duck in a way of
  their own. Four quick ones get a taunt.
- It is a real dodge, but a small one: the hurtbox goes to 65%, which is as low as they are drawn. Some thrown things go over it, grabs and low strongs never do.
- Found on the way: CPUs ducked by accident whenever they held down for something else; the Slugger's, Napoleon's and the Professor's stood over
  somebody on the Demolition Site's lower level for good, hammering a down special that does nothing to a floor; a winner started the victory dance
  between two ducks; and a last duck or jump of the fight pressed a button on the results.
- Unchecked: by hand, on a real pad and by ear. What to ask John: whether Enter is the right key for player two, and whether the duck is low and quick enough.

**The 2D game is gone (2027-01-02):** John: "Finally, let's completely get rid of the 2D version". Asked about what existed only there, he chose
to drop all of it rather than to keep it until it was in 3D or to build the Gauntlet again in 3D. What is left is a front page, the Demolition Site
and the Airport, and the five fighters who have a 3D model. `ONLINE.protocol` 18; the numbers of the two stages are as they were.
- Out: the 2D page and its renderer, `?render=3d`, Pip, the Looksmaxxer, the Gauntlet and its boss, party items and mutators, the tutorial, the
  clips to save, the Hover Deck, the Construction Site, two on one keyboard as a mode of its own there (the breakable stages have theirs), and the recordings
  only they used (136 of 668). The old flat stage is still in js/stage.js, for the tests and the tools.
- Old links still lead somewhere: a room's goes to that room, the rest to the nearest thing on the Demolition Site (the script in index.html).
- There is nothing to fall back to any more, so whoever's computer can't run it is told what is wrong and what helps ("When it can't run",
  [demolition.md](demolition.md)).
- Nothing else was to change, and it was compared with the game of the day before: matches of CPUs on both stages step for step, 53,000
  poses, every sound, the pages' styles. One thing did, on purpose: the results no longer mark a knockout made on the Juice ("KO*"), which
  only the 2D game showed.
- Unchecked: by hand. What to ask John: whether the front page says enough to a friend who has never seen the game.
