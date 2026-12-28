// What makes main.js the Demolition Site's page: the match, the picture, the sound and the few words
// that differ from one stage to another (../airport/venue.js is the other one).
import { SiteAudio } from './audio.js';
import { SITE_BUILD, SITE_ROSTER, siteCast, siteGame } from './match.js';
import { DemolitionView } from './view.js';

export const venue = {
  place: 'site', // its key in venues.js
  name: 'Demolition Site',
  View: DemolitionView,
  Audio: SiteAudio,
  makeGame: siteGame,
  cast: siteCast, // who stands on the front page to be picked
  build: SITE_BUILD,
  roster: SITE_ROSTER,
  practice: true,
  music: 'construction', // a key of TRACKS (music.js)
  room: 'construction', // what it all sounds like in there: a key of ROOMS (../room.js)
  sounds: ['site'], // and its own files of recordings (../bank.js)
  tip: 'Hit the hanging box while its lamp is green to swing the wrecking ball',
  things: 'a drum, a block or anyone out cold', // what there is to lift
  tally: (game) => `${game.site.broken} pieces wrecked`,
  /** The fight behind the menu has gone on long enough: start another. */
  backdropOver: (game) => game.site.broken > 16 || game.frame > 60 * 50,
};
