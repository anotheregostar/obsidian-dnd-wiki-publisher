import { array, record, type ProjectedNote } from '../core/model.js';

interface CarouselContext {
  image(v: unknown): Promise<string>;
  value(v: unknown): Promise<string>;
}
/** Build slides only after asset approval, so even captions of rejected images never enter HTML. */
export async function renderCarousel(note: ProjectedNote, c: CarouselContext): Promise<string> {
  const entries = [
    { image: note.data.primary_image, label: note.title, description: undefined as unknown },
    ...array(note.data.alternate_images).filter(record).map(e => ({
      image: e.image, label: typeof e.label === 'string' && e.label.trim() ? e.label : 'Alternate Image',
      description: e.description,
    })),
  ];
  const slides: { image: string; caption: string; description: string }[] = [];
  for (const e of entries) {
    const image = await c.image(e.image);
    if (!image) continue;
    slides.push({ image, caption: await c.value(e.label), description: await c.value(e.description) });
  }
  if (!slides.length) return '';
  return '<section class="wiki-carousel" aria-roledescription="carousel" aria-label="Portraits" tabindex="0">' +
    '<div class="carousel-slides">' + slides.map((s, i) =>
      '<figure class="carousel-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' of ' + slides.length + '">' +
      s.image + '<figcaption>' + s.caption + s.description + '</figcaption></figure>').join('') +
    '</div><div class="carousel-controls" hidden="hidden">' +
    '<button type="button" data-carousel-prev aria-label="Previous image">‹</button>' +
    '<output class="carousel-count" aria-live="polite" aria-atomic="true">1 / ' + slides.length + '</output>' +
    '<button type="button" data-carousel-next aria-label="Next image">›</button>' +
    '<button type="button" data-carousel-expand aria-label="Open fullscreen viewer">Expand</button></div>' +
    '<div class="carousel-thumbnails" aria-label="Choose portrait" hidden="hidden">' +
    slides.map((s, i) => '<button type="button" data-carousel-index="' + i + '" aria-label="Show image ' + (i + 1) + '" aria-pressed="' + (i === 0) + '">' + s.image + '</button>').join('') +
    '</div></section>';
}
export const carouselCss = `
.wiki-carousel{border:1px solid #555;border-radius:8px;padding:.5rem;touch-action:pan-y}
.wiki-carousel [hidden]{display:none!important}
.carousel-slide{margin:0}
.carousel-slide>img{display:block;width:100%;max-height:800px;object-fit:contain}
.carousel-slide figcaption{padding:.5rem;text-align:center;overflow-wrap:anywhere}
.carousel-controls{display:flex;align-items:center;gap:.5rem;justify-content:center}
.wiki-carousel button{color:inherit;background:#222b3b;border:1px solid #65758a;border-radius:4px;padding:.4rem .65rem;cursor:pointer;font:inherit}
.wiki-carousel button:focus-visible{outline:3px solid #b3d8ff;outline-offset:2px}
.carousel-thumbnails{display:flex;overflow-x:auto;gap:.4rem;margin-top:.5rem}
.carousel-thumbnails button{flex:0 0 56px;padding:3px}
.carousel-thumbnails img{height:48px;width:48px;object-fit:contain}
.carousel-thumbnails [aria-pressed=true]{outline:2px solid #b3d8ff;outline-offset:-2px}
.carousel-dialog{max-width:100vw;max-height:100vh;width:100vw;height:100vh;box-sizing:border-box;margin:0;padding:1rem;background:#18191a;color:#ddd;border:0}
.carousel-dialog::backdrop{background:#000c}
.carousel-dialog .wiki-carousel{max-width:1200px;margin:auto}
.carousel-dialog .carousel-slide>img{max-height:65vh}
`;
export const carouselScript = String.raw`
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
`;


