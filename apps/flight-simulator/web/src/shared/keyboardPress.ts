/** Act on the press even when a kiosk driver omits the following click. */
export function keyboardPress(action: () => void): Record<string, EventListener> {
  let pressed = false;
  return {
    onpointerdown: (event) => {
      const pointer = event as PointerEvent;
      if (pointer.isPrimary === false || pointer.button !== 0) return;
      event.preventDefault();
      pressed = true;
      action();
    },
    onclick: (event) => {
      event.preventDefault();
      if (pressed) { pressed = false; return; }
      action(); // Native keyboard and assistive activation do not need a pointer.
    },
    onkeydown: (event) => {
      if (['Enter', ' '].includes((event as KeyboardEvent).key)) {
        pressed = false;
        event.stopPropagation(); // Let the button activate without typing/submitting twice.
      }
    },
    onpointercancel: () => { pressed = false; },
  };
}
