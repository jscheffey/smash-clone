// The breakable stages a page can show, and an online room can move between without a new link: the
// host's rules name one (`place`). Only the stage in use is loaded (its view, sounds and words, a venue.js); how
// each builds an online match is known from the start, and so is one build stamp for them all.
import { checksum } from '../snapshot.js';
import { AIRPORT_BUILD, onlineAirportGame } from '../airport/match.js';
import { SITE_BUILD, onlineSiteGame } from './match.js';

export const PLACES = {
  site: { name: 'Demolition Site', picture: './assets/title/demolition-wide.jpg', load: () => import('./venue.js'), game: onlineSiteGame },
  airport: { name: 'Airport', picture: './assets/title/airport-wide.jpg', load: () => import('../airport/venue.js'), game: onlineAirportGame },
};

/** Two pages only play together if every stage is the same on both. */
export const ROOM_BUILD = checksum({ site: SITE_BUILD, airport: AIRPORT_BUILD });

export const placeOf = (key) => (Object.hasOwn(PLACES, key ?? '') ? key : 'site');

/** The game an online 'start' message describes. */
export const onlineGame = (spec) => PLACES[placeOf(spec.place)].game(spec);
