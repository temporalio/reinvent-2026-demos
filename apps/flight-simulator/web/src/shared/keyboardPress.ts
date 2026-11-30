/** Act on the press even when a kiosk driver omits the following click. */
export function keyboardPress(action: () => void): Record<string, EventListener> {
  let pendingClicks = 0;
  return {
    onpointerdown: (event) => {
      const pointer = event as PointerEvent;
      if (pointer.isPrimary === false || pointer.button !== 0) return;
      event.preventDefault();
      pendingClicks += 1;
      action();
    },
    onclick: (event) => {
      event.preventDefault();
      if ((event as MouseEvent).detail === 0) pendingClicks = 0;
      else if (pendingClicks > 0) { pendingClicks -= 1; return; }
      action(); // Native keyboard and assistive activation do not need a pointer.
    },
    onkeydown: (event) => {
      if (['Enter', ' '].includes((event as KeyboardEvent).key)) {
        pendingClicks = 0;
        event.stopPropagation(); // Let the button activate without typing/submitting twice.
      }
    },
    onpointercancel: () => { pendingClicks = Math.max(0, pendingClicks - 1); },
  };
}
