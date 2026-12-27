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
      '<div class="carousel-frame">' + s.image +
      '<div class="carousel-controls" hidden="hidden">' +
      '<button type="button" data-carousel-prev aria-label="Previous image">‹</button>' +
      '<button type="button" data-carousel-next aria-label="Next image">›</button>' +
      '<output class="carousel-count" aria-live="polite" aria-atomic="true">' + (i+1) + ' / ' + slides.length + '</output>' +
      '<button type="button" data-carousel-expand aria-label="Open fullscreen viewer">⤢</button></div></div>' +
      '<figcaption>' + s.caption + s.description + '</figcaption></figure>').join('') +
    '</div></section>';
}
export const carouselCss = `
.wiki-carousel{position:relative;width:100%;margin:0 auto .5rem;padding:0;touch-action:pan-y;text-align:center;border:0}
.wiki-carousel [hidden]{display:none!important}
.carousel-slide{margin:0}
.carousel-frame{position:relative;width:100%;overflow:hidden;border-radius:9px;background:#141d28}
.carousel-frame>img{display:block;width:100%;height:auto;max-height:800px;object-fit:contain;object-position:center;border-radius:inherit;user-select:none;-webkit-user-drag:none}
.carousel-slide figcaption{padding:.35rem 0;text-align:center;overflow-wrap:anywhere;font-size:.88em;font-weight:600;color:var(--wiki-dim,#a6b6c7)}
.carousel-slide figcaption p{margin:.15rem 0!important}
.carousel-slide figcaption p+p{font-size:.9em;font-weight:400}
.carousel-controls{position:absolute;inset:0;pointer-events:none}
.wiki-carousel .carousel-controls button{position:absolute;pointer-events:auto;display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border-radius:50%;border:1px solid #68717c;color:#fff;background:#18212bd9;cursor:pointer;font:inherit;font-size:26px;line-height:1;opacity:.84}
.wiki-carousel .carousel-controls button:hover,.wiki-carousel .carousel-controls button:focus-visible{opacity:1}
.wiki-carousel .carousel-controls button:focus-visible{outline:3px solid #b3d8ff;outline-offset:2px}
.wiki-carousel [data-carousel-prev],.wiki-carousel [data-carousel-next]{top:50%;transform:translateY(-50%)}
.wiki-carousel [data-carousel-prev]{left:8px}
.wiki-carousel [data-carousel-next]{right:8px}
.wiki-carousel [data-carousel-expand]{top:8px;right:8px;font-size:18px;opacity:0}
.wiki-carousel:hover [data-carousel-expand],.wiki-carousel:focus-within [data-carousel-expand],.carousel-dialog .wiki-carousel [data-carousel-expand]{opacity:.95}
.carousel-count{position:absolute;right:8px;bottom:8px;white-space:nowrap;border-radius:12px;padding:2px 7px;background:#000a;color:#fff;font-size:.72em}
.carousel-dialog{max-width:100vw;max-height:100vh;width:100vw;height:100vh;box-sizing:border-box;margin:0;padding:1rem;background:#18191a;color:#ddd;border:0}
.carousel-dialog::backdrop{background:#000c}
.carousel-dialog .wiki-carousel{max-width:1200px;margin:auto}
.carousel-dialog .carousel-frame>img{max-height:85vh}
@media(hover:none){.wiki-carousel [data-carousel-expand]{opacity:.9}}

`;
export const carouselScript = String.raw`
(() => {
  for (const root of document.querySelectorAll('.wiki-carousel')) {
    const slides = [...root.querySelectorAll('.carousel-slide')];
    const controls = [...root.querySelectorAll('.carousel-controls')];
    const expandButtons = [...root.querySelectorAll('[data-carousel-expand]')];
    let current = 0, touchStart = null, dialog = null, marker = null;
    function show(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => { slide.hidden = i !== current; });
      for(const count of root.querySelectorAll('.carousel-count'))count.textContent=(current+1)+' / '+slides.length;
    }
    for(const button of root.querySelectorAll('[data-carousel-prev],[data-carousel-next]')){
      button.addEventListener('click',()=>{const selector=button.hasAttribute('data-carousel-prev')?'[data-carousel-prev]':'[data-carousel-next]';show(current+(selector==='[data-carousel-prev]'?-1:1));slides[current].querySelector(selector)?.focus({preventScroll:true});});
      button.hidden=slides.length<2;
    }
    root.addEventListener('keydown', event => {
      // Quartz search also consumes Escape globally; close the modal at its own boundary.
      if (event.key === 'Escape' && dialog) { event.preventDefault(); event.stopPropagation(); dialog.close(); return; }
      const index=event.key==='ArrowLeft'?current-1:event.key==='ArrowRight'?current+1:event.key==='Home'?0:event.key==='End'?slides.length-1:null;
      if(index===null)return;
      event.preventDefault();
      const focused=document.activeElement;
      const control=focused?.hasAttribute('data-carousel-prev')?'[data-carousel-prev]':focused?.hasAttribute('data-carousel-next')?'[data-carousel-next]':focused?.hasAttribute('data-carousel-expand')?'[data-carousel-expand]':null;
      show(index);
      if(control)slides[current].querySelector(control)?.focus({preventScroll:true});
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
    for(const expand of expandButtons)expand.addEventListener('click', () => {
      if (dialog) { dialog.close(); return; }
      marker = document.createComment('carousel position');
      root.before(marker);
      dialog = document.createElement('dialog');
      dialog.className = 'carousel-dialog';
      dialog.setAttribute('aria-label', 'Portrait fullscreen viewer');
      document.body.append(dialog);
      dialog.append(root);
      for(const button of expandButtons){button.textContent='×';button.setAttribute('aria-label','Close fullscreen viewer');}
      dialog.addEventListener('close', () => {
        marker.replaceWith(root);
        dialog.remove();
        dialog = null;
        marker = null;
        for(const button of expandButtons){button.textContent='⤢';button.setAttribute('aria-label','Open fullscreen viewer');}
        requestAnimationFrame(() => expandButtons[current]?.focus());
      }, {once:true});
      dialog.showModal();
      expand.focus();
    });
    for(const control of controls)control.hidden=false;
    for(const count of root.querySelectorAll('.carousel-count'))count.hidden=slides.length<2;
    show(0);
  }
})();
`;


