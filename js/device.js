// Safari has its own events for the two-finger zoom, besides "touch-action" in the styles.
document.addEventListener('gesturestart', event => event.preventDefault());

// After a rotation, or when the keyboard closes, the iPhone can leave the whole page shifted.
// It settles a little later than the event, so the page goes back in place twice.
const typing = () => document.activeElement?.matches('input, select, textarea');
const backInPlace = () => { if (!typing()) window.scrollTo(0, 0); };
const settle = () => { requestAnimationFrame(backInPlace); setTimeout(backInPlace, 350); };
addEventListener('orientationchange', settle);
document.addEventListener('focusout', settle);

// The iPhone draws the keyboard over the page, and also moves the page up. The part still visible goes to the styles,
// so the whole page stays inside it: the way back at the top, "Salva" right above the keyboard.
const visible = window.visualViewport, page = document.documentElement;
let lastHeight = 0;
function followKeyboard() {
  const height = Math.round(visible.height), hidden = page.clientHeight - height, open = hidden > 100; // less than that is a bar of the browser
  page.classList.toggle('keyboard', open);
  page.style.setProperty('--view-top', `${Math.min(hidden, Math.max(0, Math.round(visible.offsetTop)))}px`);
  page.style.setProperty('--view-height', `${height}px`);
  if (open && height !== lastHeight) showField();
  if (!open) returnToStart();
  lastHeight = height;
}
// The field being written stays between the bar at the top and "Salva", or the keyboard
function showField() {
  const screen = document.querySelector('#screen'), field = document.activeElement, bar = screen.querySelector('.top-bar'), save = screen.querySelector('.save-bar');
  if (!typing() || !screen.contains(field) || !bar) return;
  const { top, bottom } = field.getBoundingClientRect(), highest = bar.getBoundingClientRect().bottom + 30, lowest = (save ? save.getBoundingClientRect().top : screen.getBoundingClientRect().bottom) - 14;
  if (bottom > lowest) screen.scrollTop += bottom - lowest;
  else if (top < highest) screen.scrollTop -= highest - top;
}

// Adding a movement: opening the keyboard moves the form, closing it puts the form back where it was,
// unless the field just written would go out of sight, the form was moved by hand or a list was opened.
let start = null; // { top, name }: the position before the keyboard, and the last field written
document.addEventListener('focusin', ({ target }) => {
  const screen = document.querySelector('#screen');
  if (!typing() || !target.dataset.draft || !screen.querySelector('.save-bar')) return;
  if (start) start.name = target.dataset.draft;
  else if (!page.classList.contains('keyboard')) start = { top: screen.scrollTop, name: target.dataset.draft };
});
document.addEventListener('touchmove', ({ target }) => { if (target !== document.activeElement) start = null; }, { passive: true });
function returnToStart() {
  if (!start || typing()) return;
  const { top, name } = start, screen = document.querySelector('#screen'), save = screen.querySelector('.save-bar'), field = screen.querySelector(`[data-draft="${name}"]`);
  start = null;
  if (!save || !field || screen.querySelector('.menu, .list[open]')) return;
  const bottom = field.getBoundingClientRect().bottom - screen.getBoundingClientRect().top + screen.scrollTop - top;
  if (bottom < page.clientHeight - save.offsetHeight) screen.scrollTo({ top, behavior: 'smooth' });
}
document.addEventListener('focusout', () => requestAnimationFrame(returnToStart));

visible?.addEventListener('resize', followKeyboard);
visible?.addEventListener('scroll', followKeyboard);
