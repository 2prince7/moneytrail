// Safari has its own events for the two-finger zoom, besides "touch-action" in the styles.
document.addEventListener('gesturestart', event => event.preventDefault());

// After a rotation, or when the keyboard closes, the iPhone can leave the whole page shifted.
// It settles a little later than the event, so the page goes back in place twice.
const typing = () => document.activeElement?.matches('input, select, textarea');
const backInPlace = () => { if (!typing()) window.scrollTo(0, 0); };
const settle = () => { requestAnimationFrame(backInPlace); setTimeout(backInPlace, 350); };
addEventListener('orientationchange', settle);
document.addEventListener('focusout', settle);

// The iPhone draws the keyboard over the page. Its height goes to the styles, so "Salva" stays right above it.
const visible = window.visualViewport, page = document.documentElement;
function followKeyboard() {
  const height = Math.round(page.clientHeight - visible.height - visible.offsetTop), open = height > 100; // less than that is a bar of the browser
  page.style.setProperty('--keyboard', `${open ? height : 0}px`);
  if (open === page.classList.contains('keyboard')) return;
  page.classList.toggle('keyboard', open);
  if (open && typing()) document.activeElement.scrollIntoView({ block: 'nearest' }); // the field stays above "Salva"
}
visible?.addEventListener('resize', followKeyboard);
visible?.addEventListener('scroll', followKeyboard);
