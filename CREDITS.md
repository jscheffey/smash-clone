# Credits

- **Chud's 3D model** (`assets/chud.glb`, used by `?render=3d`): sculpt made with
  [Meshy](https://www.meshy.ai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified for this game: reduced to 27k triangles, coloured, given a face and a skeleton,
  and reproportioned slightly.
- **Juice Boy's 3D model** (`assets/juiceboy.glb`, used by `?render=3d`): sculpt made with
  [Meshy](https://www.meshy.ai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified for this game: reduced to 29k triangles, coloured, given a new screw cap, a juice gauge
  and a skeleton, and made a little wider.
- **Slugger's 3D model** (`assets/slugger.glb`, used by `?render=3d`): sculpt made with
  [Meshy](https://www.meshy.ai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified for this game: reduced to 36k triangles, coloured, given eyes, new gloved hands, a skeleton
  and a slightly bigger head. His bat, syringe and extra dreads are built by the game.
- **Napoleon's 3D model** (`assets/napoleon.glb`, used by `?render=3d` and the 3D test pages): sculpt made with
  [Meshy](https://www.meshy.ai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified for this game: reduced to 34k triangles, coloured, given eyes, two faces, new hands,
  buttons and a skeleton. His hat, coat tails and props are built by the game.
- **The Professor's 3D model** (`assets/professor.glb`, used by `?render=3d` and the 3D test pages): sculpt made with
  [Meshy](https://www.meshy.ai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified for this game: reduced to 39k triangles, coloured, given eyes, a mouth, new hands, buttons,
  a tie and a skeleton. What he fights with is built by the game.
- **Chud's run, jog and jab motion** (`assets/chud-clips.json`): from Quaternius's
  [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html), CC0,
  retargeted onto Chud's skeleton.
- **Chud's standing guard, leg sweep and ground pound** (in the same file): animations from Adobe's
  [Mixamo](https://www.mixamo.com), cut, retargeted onto Chud's skeleton and turned toward his
  opponent. Mixamo's original files are not included.
- **Slugger's stance, run, swing, roar and leap** (`assets/slugger-clips.json`, used by
  `?render=3d`): animations from Adobe's [Mixamo](https://www.mixamo.com), cut, retargeted onto the
  Slugger's skeleton and turned for the side view, with his bat's path worked out from their hands,
  and the stance re-posed.
  Mixamo's original files are not included.
- **The sounds** (`assets/sound/`): the fighters' voices, and most of what they swing, hit and break, were cut,
  cleaned, pitched and mixed for this game out of recordings on [Freesound](https://freesound.org) that their
  makers gave to everybody ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). That asks for no credit;
  here it is all the same, by file, each recording by its number (`https://freesound.org/s/<number>/`). They were
  fetched from [a copy of Freesound for research](https://huggingface.co/datasets/benjamin-paine/freesound-laion-640k),
  which gives the licence of each. The music, and whatever else is heard, is synthesised by the game.

  <!-- sounds -->
  - `brawler.mp3` (Chud). Voice: unfa 155861, 155883, 155886, 155887, 155891, 171080, 188085, 188488, 188489, 188490,
    198248, 198250, 198251, 198254, 211098, 213232, 221538, 221542, 245599, 270301, 468890, 468898, 536227, 588557,
    610991, 610998; kcassady 533765. The rest: Joao_Janz 493291, 493360, 493430, 493463, 493492; Rob_Marion 541996,
    541999, 542017; Anthousai 406277, 406278; RutgerMuller 104355, 155858; Sheyvan 523286, 569691; anochrist 238949;
    khenshom 539163; mf_gloom 517851; mitmy 186909; MWsfx 574150; rsellick 545543; SamsterBirdies 581596; shakaharu
    88502; td6d 533946; Yoyodaman234 166507.
  - `kettle.mp3` (Juice Boy). Voice: Volvion 609784, 609785, 609786, 609795, 609796, 609797; SuddenDice 558485,
    558492, 558512, 558518; Artmasterrich 345434; bandooga 543778. The rest: MrFossy 589564, 589891, 589946, 589947,
    589970, 589995; Profispiesser 583004, 583008, 583009, 583010; a deleted account 164594; AGFX 538893; alegemaate
    364700; anochrist 238949; Bandslam33 545465; bolkmar 475135; caroliney 174624; Churd-Tzu 8834; cribbler 380390;
    ecedede 513081; giddster 386434; hubyduby 147900; hy96 48175; lmbubec 118800; nanascho3 66945; nilbul 404829;
    sabbyt2 400374; Sheyvan 569414; ssierra1202 391966; Vehicle 319592.
  - `slugger.mp3` (the Slugger). Voice: SuddenDice 621858, 621865, 621872, 621873, 621875, 621886, 621890, 621892,
    621897, 621898; WelvynZPorterSamples 621335, 621341, 621342, 621385, 623441. The rest: martinimeniscus 162866,
    162877, 162878, 162882, 164531; Nightflame 422506, 422507, 422508, 422510, 422513; Joao_Janz 493291, 493360,
    493463; a deleted account 148958, 324890; Sheyvan 540248, 569482; bolkmar 475135; Brokenphono 343756; C_Rogers
    203375; cabled_mess 563968; crcavol 154636; Delta12Studio 608784; ecfike 128919; jayfrosting 333405; jmdh 181177;
    JustInvoke 138477; KerryPeter 626742; LampEight 400639; Lorenz01 632698; Nic3_one 434872; qubodup 188797; Raclure
    405550; RowanT.Films 496000; RoyalRose 560258; rsellick 545525; toddcircle 442344; Tokyoshowdown 264893; Vehicle
    319592; worthahep88 319205.
  - `napoleon.mp3` (Napoleon). Voice: SuddenDice 558583, 558590, 558594, 558595, 558598, 558604, 558612, 558617,
    558618; Artmasterrich 345455; Darkspriteangels 444478; laurent3.0 466086. The rest: Eponn 547036, 547040, 547042;
    Samulis 374063, 374089, 374160; Joao_Janz 493291, 493430; ReadeOnly 186930, 186951; SpliceSound 218314, 218333;
    benniknop 317849; Chelly01 541088; EugeneEverett 596478; Forpus_Prod 391321; FOSSA11 49306; haratman 414513;
    khenshom 539163; krnfa 413634; lucabia 276872; Nic3_one 434872; pfranzen 522596; RowanT.Films 496000; rsellick
    545525; saturdaysoundguy 388031; shadoWisp 269571; Sheyvan 570062; skitchscharff 204961; squareal 237406;
    toddcircle 442344; vhschool2019 462654; vibe_crc 51441; Warrick_Lendon 542643.
  - `professor.mp3` (the Professor). Voice: jhyland 539641, 539642, 539643, 539644, 539646, 539648, 539649, 539650,
    539666; Volvion 609788, 609794; Mordecai666 579818. The rest: Anthousai 406277, 406278; saturdaysoundguy 388021,
    388031; 16FPanskaRollerova_Adriena 498844; alienistcog 125739; andrussy44 560042; anochrist 238949; AntBD 489887;
    BigKahuna360 160421; bmusic92 232912; Bricklover 560766; Caitlin_100 365477; csaszi 346008; Ferguido 272489;
    GameAudio 220193; giordrix 511173; idabrandao 383078; ingudios 119509; jimmygu3 338179; Joao_Janz 493492;
    jocaMarino 614263; JoelAudio 136542; LamaMakesMusic 403637; Luke100000 476918; mario1298 155345; megashroom
    391491; mf_gloom 517851; mickdow 320913; neezen 503799; nekomimi07 410988; Nic3_one 434872; nuncaconoci 496875;
    one more 155651; Podcapocalipsis 559600; radwoc 256820; Rickmk2 164315; RowanT.Films 496000; rsellick 545525;
    Rudmer_Rotteveel 336006; Samulis 375115; SpaceJoe 484906; StormMiguel 191938; toddcircle 442344.
  - `pip.mp3` (Pip). Voice: SuddenDice 572031, 572038, 572041, 572045, 572059, 572060, 572063, 572064, 572065. The
    rest: Sheyvan 523286, 569482; a deleted account 330278; alienistcog 124981; anochrist 238949; Anthousai 406277;
    burnsie289 152413; caitlynbananas 563601; Cam-shaft 558276; edzie777 367076; EricsSoundschmiede 514086; erkanozan
    51755; JayRom01 615761; khenshom 539163; LampEight 400639; Matislav 521447; noahpardo 352398; qubodup 188797;
    rsellick 545543; Scottrex05 593493; TRP 616859; Vehicle 319592.
  - `looks.mp3` (the Looksmaxxer). Voice: SuddenDice 558536, 558539, 558540, 558542, 558544, 558548, 558550, 558552,
    558564, 558565, 558575, 559745. The rest: Joao_Janz 493291, 493430, 493463; rsellick 545525, 545543; a deleted
    account 325263; animationIsaac 234118; anochrist 238949; Brokenphono 343756; C_Rogers 203375; fernandohzilio
    587153; greenlinker 484994; haratman 414513; jeremydbrooks 207148; khenshom 539163; LamaMakesMusic 403587;
    LampEight 259671; matthiastidlund 249750; megashroom 391491; mf_gloom 517851; MichelleGrobler 410559;
    nataliacampos 430942; Nic3_one 434872; qubodup 182855; Rob_Marion 542019; RowanT.Films 496000; RutgerMuller
    155858; shakaharu 88502; Sheyvan 523286; tnk 538142; toddcircle 442344.
  - `common.mp3` (everybody: blows, swings, the bell). Joao_Janz 493291, 493360, 493430, 493463, 493492, 504282,
    504285, 504286, 504287, 563996; kyles 451896, 452667; rsellick 545525, 545545; SamsterBirdies 581596, 591998;
    Sheyvan 569414, 569425; toddcircle 442344, 443878; anochrist 238949; Anthousai 406278; bolkmar 475135; breiti
    342976; Brokenphono 343756; bspiller5 478155; craigsmith 438306; cribbler 380390; ecfike 128919; haratman 414513;
    Herkules92 520998; horcasitas 445980; jeremydbrooks 207148; jmdh 181177; johnfolker 269022; khenshom 539163; krnfa
    413634; LampEight 259671; Lorenz01 632698; mf_gloom 517851; MrFossy 589564; newagesoup 369093; Nic3_one 434872;
    pan14 334034; qubodup 171971; ReadeOnly 186965; rodincoil 321143; RowanT.Films 496000; td6d 533946; Tokyoshowdown
    264893; ZoshP 541795.
  - `stage.mp3` (both breakable stages). Sheyvan 569497, 569500, 569502, 569505, 569508, 569691; kyles 450374, 452576,
    452579, 452647, 452667; devlab 170507, 170508; RutgerMuller 104353, 104355; SamsterBirdies 581596, 591998;
    13FPanská_Tolar_David 378670; alienistcog 125739; BehanSean 422437; Bon_Vivant_Pictures 449081; breiti 342976;
    Brokenphono 343756; DeVern 524817; dichardson 570964; Gammelsmurfen778 474008; goose278 174819; idabrandao 383078;
    JamesCato101 542330; LamaMakesMusic 403645; LampEight 400653; mcpable 131930; metrostock99 147069; mick martin
    151530; mickyman5000 340533; N.A.N.I 128618; neirbonad1 178052; newagesoup 337855; Profispiesser 583064; ReadeOnly
    186965; rodincoil 321143; Tim_Verberne 576108; toddcircle 443878; ZoshP 541795.
  - `site.mp3` (the Demolition Site). chris5s 595879; kentspublicdomain 476943; mickyman5000 340634; s-light 427417;
    Samulis 242013; strathamer 416944; vonz 188767.
  - `gate.mp3` (the Airport). AtevonHes 275058, 275059; craigsmith 437911, 437927; mcpable 131932, 131934; AmishRob
    423990; bigpickle51 219466; Brokenphono 343756; C_Rogers 203375; fractanimal 614627; Gniffelbaf 82124; hareball101
    326756; hsaunier10 254678; m_cel 534856.
  <!-- /sounds -->
- **Barlow Condensed** (`assets/fonts/`, the interface's typeface): © 2017 The Barlow Project
  Authors, [SIL Open Font License 1.1](assets/fonts/OFL.txt). Latin subset, unmodified.
- **Three.js** r170 (`js/vendor/three.module.js`): MIT licence, © Three.js authors.
- **Rapier** 0.21.0 (`js/vendor/rapier.mjs`, the `@dimforge/rapier3d-compat` build, its source map
  comment removed): physics for the rubble on `demolition.html`. [Apache-2.0](js/vendor/rapier.LICENSE),
  © Dimforge.
