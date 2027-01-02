// The loading screen of both breakable stages: a picture of where this is going, what it is busy
// with, and how far along it is; and, if it isn't going to get there, why not and what to do. The
// pages have it in them from the start, so it shows at once.

const FADE = 420; // ms it takes to clear (demolition.css)

const el = document.getElementById('loading');
const [picture, name, says, bar, instead] = ['img', 'b', '.d-says', '.d-bar i', '.d-instead'].map((s) => el.querySelector(s));
let leaving = 0;

export const loading = {
  /** The page's code is all here and running: from now on it speaks for itself (see the script in demolition.html). */
  begun() {
    el.dataset.begun = '';
  },

  /** Up it comes, over whatever is there: on the way to `place` ({ name, picture }). */
  show(place, text) {
    clearTimeout(leaving);
    if (picture.getAttribute('src') !== place.picture) picture.src = place.picture;
    name.textContent = place.name;
    says.textContent = text;
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(0)';
    bar.getBoundingClientRect(); // (from nothing, not from where it was)
    el.classList.remove('leaving');
    el.hidden = false;
  },

  /**
   * `k` of the way there (0..1). The bar takes `over` ms to get to it, by itself: while a stage is
   * being built the page is too busy to move anything.
   */
  at(k, over = 300) {
    bar.style.transition = `transform ${over}ms cubic-bezier(0.2, 0.6, 0.4, 1)`;
    bar.style.transform = `scaleX(${k})`;
  },

  /** Ready: it clears. */
  done() {
    this.at(1, 160);
    el.classList.add('leaving');
    leaving = setTimeout(() => (el.hidden = true), FADE);
  },

  /** It never will be: why (trouble.js), and where trying again goes, if not to this same page. */
  failed(text, again = '') {
    clearTimeout(leaving);
    el.classList.remove('leaving');
    el.hidden = false;
    says.textContent = text;
    bar.parentElement.hidden = true;
    instead.hidden = false;
    const first = instead.querySelector('a');
    first.setAttribute('href', again);
    first.focus();
  },
};
