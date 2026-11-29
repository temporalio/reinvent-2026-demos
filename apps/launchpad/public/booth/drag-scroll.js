/** Mouse/pen drag scrolling for kiosk screens that emulate a mouse.
 * Native touch scrolling, wheel input, editable fields and ordinary taps stay native.
 */
(() => {
  const doc = document;
  if (doc.documentElement.dataset.boothDragScroll === 'true') return;
  doc.documentElement.dataset.boothDragScroll = 'true';
  const editable = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"],[role="spinbutton"],.monaco-editor,.cm-editor,[data-no-booth-drag-scroll]';
  let gesture = null;
  let suppressClickUntil = 0;

  function scrollPanes(target) {
    const panes = [];
    for (let el = target; el; el = el.parentElement) {
      const style = doc.defaultView.getComputedStyle(el);
      const root = el === doc.scrollingElement;
      const x = (root || /^(auto|scroll|overlay)$/.test(style.overflowX)) && el.scrollWidth > el.clientWidth + 1;
      const y = (root || /^(auto|scroll|overlay)$/.test(style.overflowY)) && el.scrollHeight > el.clientHeight + 1;
      if (x || y) panes.push({el, x, y});
    }
    return panes;
  }

  function finish(event) {
    if (!gesture || (event?.pointerId !== undefined && event.pointerId !== gesture.id)) return;
    const previous = gesture;
    gesture = null;
    if (previous.axis) {
      suppressClickUntil = Date.now() + 500;
      try { doc.documentElement.releasePointerCapture(previous.id); } catch { /* Pointer already released. */ }
    }
  }

  doc.addEventListener('pointerdown', event => {
    finish();
    suppressClickUntil = 0;
    if (event.pointerType === 'touch' || event.isPrimary === false || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!target || target.closest(editable)) return;
    const panes = scrollPanes(target);
    if (!panes.length) return;
    gesture = {id:event.pointerId, startX:event.clientX, startY:event.clientY,
      lastX:event.clientX, lastY:event.clientY, axis:null, panes};
  }, true);

  doc.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (event.buttons === 0) { finish(event); return; }
    if (!gesture.axis) {
      const x = event.clientX - gesture.startX, y = event.clientY - gesture.startY;
      if (Math.hypot(x, y) < 8) return;
      const axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
      if (!gesture.panes.some(pane => pane[axis])) { gesture = null; return; }
      gesture.axis = axis;
      try { doc.documentElement.setPointerCapture(event.pointerId); } catch { /* Synthetic pointer or older driver. */ }
    }
    event.preventDefault();
    doc.getSelection()?.removeAllRanges();
    const axis = gesture.axis;
    let remaining = axis === 'x' ? gesture.lastX - event.clientX : gesture.lastY - event.clientY;
    for (const pane of gesture.panes) {
      if (!pane[axis]) continue;
      const before = axis === 'x' ? pane.el.scrollLeft : pane.el.scrollTop;
      pane.el.scrollBy({[axis === 'x' ? 'left' : 'top']:remaining, behavior:'instant'});
      const after = axis === 'x' ? pane.el.scrollLeft : pane.el.scrollTop;
      remaining -= after - before;
      if (Math.abs(remaining) < .5) break;
    }
    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
  }, {capture:true, passive:false});

  // An emulated mouse otherwise selects text or starts dragging a link/image.
  for (const type of ['selectstart', 'dragstart']) {
    doc.addEventListener(type, event => { if (gesture) event.preventDefault(); }, true);
  }
  doc.addEventListener('click', event => {
    if (event.detail > 0 && Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClickUntil = 0;
    }
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) doc.addEventListener(type, finish, true);
  doc.defaultView.addEventListener('blur', () => finish());
  doc.defaultView.addEventListener('pagehide', () => finish());
})();
