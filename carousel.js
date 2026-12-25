
(() => {
  for (const root of document.querySelectorAll('.wiki-carousel')) {
    const slides = [...root.querySelectorAll('.carousel-slide')];
    const thumbs = [...root.querySelectorAll('[data-carousel-index]')];
    const count = root.querySelector('.carousel-count');
    const controls = root.querySelector('.carousel-controls');
    const thumbnails = root.querySelector('.carousel-thumbnails');
    const expand = root.querySelector('[data-carousel-expand]');
    let current = 0, touchStart = null, dialog = null, marker = null;
    function show(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => { slide.hidden = i !== current; });
      thumbs.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
      count.textContent = (current + 1) + ' / ' + slides.length;
    }
    root.querySelector('[data-carousel-prev]').addEventListener('click', () => show(current - 1));
    root.querySelector('[data-carousel-next]').addEventListener('click', () => show(current + 1));
    thumbs.forEach((button, index) => button.addEventListener('click', () => show(index)));
    root.addEventListener('keydown', event => {
      // Quartz search also consumes Escape globally; close the modal at its own boundary.
      if (event.key === 'Escape' && dialog) { event.preventDefault(); event.stopPropagation(); dialog.close(); return; }
      if (event.key === 'ArrowLeft') { event.preventDefault(); show(current - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); show(current + 1); }
      if (event.key === 'Home') { event.preventDefault(); show(0); }
      if (event.key === 'End') { event.preventDefault(); show(slides.length - 1); }
    });
    const frame = root.querySelector('.carousel-slides');
    frame.addEventListener('touchstart', event => {
      touchStart = event.touches.length === 1 ? {x:event.touches[0].clientX,y:event.touches[0].clientY} : null;
    }, {passive:true});
    frame.addEventListener('touchend', event => {
      const end = event.changedTouches[0];
      if (touchStart && end) {
        const x = end.clientX - touchStart.x, y = end.clientY - touchStart.y;
        if (Math.abs(x) >= 40 && Math.abs(x) > Math.abs(y)) show(current + (x < 0 ? 1 : -1));
      }
      touchStart = null;
    }, {passive:true});
    frame.addEventListener('touchcancel', () => { touchStart = null; });
    expand.addEventListener('click', () => {
      if (dialog) { dialog.close(); return; }
      marker = document.createComment('carousel position');
      root.before(marker);
      dialog = document.createElement('dialog');
      dialog.className = 'carousel-dialog';
      dialog.setAttribute('aria-label', 'Portrait fullscreen viewer');
      document.body.append(dialog);
      dialog.append(root);
      expand.textContent = 'Close';
      expand.setAttribute('aria-label', 'Close fullscreen viewer');
      dialog.addEventListener('close', () => {
        marker.replaceWith(root);
        dialog.remove();
        dialog = null;
        marker = null;
        expand.textContent = 'Expand';
        expand.setAttribute('aria-label', 'Open fullscreen viewer');
        requestAnimationFrame(() => expand.focus());
      }, {once:true});
      dialog.showModal();
      expand.focus();
    });
    controls.hidden = false;
    thumbnails.hidden = slides.length < 2;
    root.querySelector('[data-carousel-prev]').hidden = slides.length < 2;
    root.querySelector('[data-carousel-next]').hidden = slides.length < 2;
    show(0);
  }
})();
