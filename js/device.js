// Safari has its own events for the two-finger zoom, besides "touch-action" in the styles.
document.addEventListener('gesturestart', event => event.preventDefault());

// After a rotation, or when the keyboard closes, the iPhone can leave the whole page shifted.
// It settles a little later than the event, so the page goes back in place twice.
const typing = () => document.activeElement?.matches('input, select, textarea');
const backInPlace = () => { if (!typing()) window.scrollTo(0, 0); };
const settle = () => { requestAnimationFrame(backInPlace); setTimeout(backInPlace, 350); };
addEventListener('orientationchange', settle);
document.addEventListener('focusout', settle);
