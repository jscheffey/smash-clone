// What makes ../demolition/main.js the Airport's page (airport.html): its match, view, sounds and the
// few words that differ from the Demolition Site's (../demolition/venue.js).
import { GateAudio } from './audio.js';
import { AIRPORT_BUILD, ROSTER, airportCast, airportGame, onlineAirportGame } from './match.js';
import { GateView } from './view.js';

export const venue = {
  name: 'Airport',
  View: GateView,
  Audio: GateAudio,
  makeGame: airportGame,
  cast: airportCast,
  onlineGame: onlineAirportGame,
  build: AIRPORT_BUILD,
  roster: ROSTER,
  practice: false,
  music: 'arena', // a key of TRACKS (music.js)
  things: 'a suitcase or anyone out cold', // what there is to lift
  tip: 'Hit the red box on the jet’s nose while its lamp is green to blow out the escape slide',
  tally: (game) => (game.site.roll.mode === 'air' ? 'decided in the air' : game.site.roll.mode === 'roll' ? 'decided on the runway' : 'decided at the gate'),
  /** The fight behind the menu has gone on long enough: start another. */
  backdropOver: (game) => game.frame > 60 * 45,
};
