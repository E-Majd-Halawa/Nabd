import { memo, useEffect, useRef } from 'react';

// مولَّد آلياً من index.html (قسم #why)
function SecWhy() {
  const gaugeRef = useRef(null);
  const titleRef = useRef(null);
  const descRef = useRef(null);

  useEffect(() => {
    const grid = document.getElementById('flipGrid');
    const titleEl = titleRef.current;
    const descEl = descRef.current;
    if (!grid || !titleEl || !descEl) return;

    let selected = 0;

    const getCards = () => Array.from(grid.querySelectorAll('.flip-card'));
    const readCard = (card) => ({
      title: (card.querySelector('.flip-front b')?.textContent || '').trim(),
      desc: (card.querySelector('.flip-back p')?.textContent || '').trim(),
    });
    const indexOf = (node) => {
      const card = node?.closest?.('.flip-card');
      return card ? getCards().indexOf(card) : -1;
    };
    const setGauge = (index) => {
      const cards = getCards();
      if (!cards.length) return;
      const safeIndex = Math.min(Math.max(index, 0), cards.length - 1);
      const { title, desc } = readCard(cards[safeIndex]);
      if (title) titleEl.textContent = title;
      if (desc) descEl.textContent = desc;
      cards.forEach((card, i) => card.classList.toggle('is-active', i === safeIndex));
      if (gaugeRef.current) gaugeRef.current.dataset.feature = String(safeIndex);
    };
    const enhance = () => {
      const cards = getCards();
      cards.forEach((card) => {
        const { title, desc } = readCard(card);
        card.setAttribute('tabindex', '0');
        card.setAttribute('role', 'button');
        card.setAttribute(
          'aria-label',
          [title, desc].filter(Boolean).join('. '),
        );
        card.setAttribute('aria-pressed', card.classList.contains('flipped') ? 'true' : 'false');
      });
      if (cards.length) {
        if (selected >= cards.length) selected = 0;
        setGauge(selected);
      }
    };

    const onPointerOver = (e) => {
      const idx = indexOf(e.target);
      if (idx >= 0) setGauge(idx);
    };
    const onPointerLeave = () => setGauge(selected);
    const onFocusIn = (e) => {
      const idx = indexOf(e.target);
      if (idx >= 0) setGauge(idx);
    };
    const onFocusOut = (e) => {
      if (!grid.contains(e.relatedTarget)) setGauge(selected);
    };
    const onClick = (e) => {
      const idx = indexOf(e.target);
      if (idx < 0) return;
      selected = idx;
      setGauge(idx);
      requestAnimationFrame(() => {
        const card = getCards()[idx];
        if (card) card.setAttribute('aria-pressed', card.classList.contains('flipped') ? 'true' : 'false');
      });
    };
    const onKeyDown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target?.closest?.('.flip-card');
      if (!card) return;
      e.preventDefault();
      card.classList.toggle('flipped');
      card.setAttribute('aria-pressed', card.classList.contains('flipped') ? 'true' : 'false');
      const idx = indexOf(card);
      if (idx >= 0) {
        selected = idx;
        setGauge(idx);
      }
    };

    enhance();
    grid.addEventListener('pointerover', onPointerOver);
    grid.addEventListener('pointerleave', onPointerLeave);
    grid.addEventListener('focusin', onFocusIn);
    grid.addEventListener('focusout', onFocusOut);
    grid.addEventListener('click', onClick);
    grid.addEventListener('keydown', onKeyDown);

    // renderFlip() replaces innerHTML on language change; re-enhance the new cards.
    const observer = new MutationObserver(enhance);
    observer.observe(grid, { childList: true });

    return () => {
      observer.disconnect();
      grid.removeEventListener('pointerover', onPointerOver);
      grid.removeEventListener('pointerleave', onPointerLeave);
      grid.removeEventListener('focusin', onFocusIn);
      grid.removeEventListener('focusout', onFocusOut);
      grid.removeEventListener('click', onClick);
      grid.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <section id="why">
      <div className="wrap why">
        <div className="reveal">
          <div className="gauge-wrap">
            <div className="gauge" id="whyGauge" data-feature="0" ref={gaugeRef} aria-live="polite">
              <div className="gauge-inner">
                <span data-i18n="why_eyebrow">لماذا نبض؟</span>
                <b ref={titleRef}>تأكيد سريع</b>
                <p className="gauge-desc" ref={descRef}>تأكيد الموعد خلال 24 ساعة.</p>
              </div>
            </div>
          </div>
          <div className="flip-grid" id="flipGrid"></div>
        </div>
        <div className="reveal">
          <span className="eyebrow" data-i18n="why_eyebrow">لماذا نبض؟</span>
          <h2 style={{marginTop: '14px', fontSize: 'clamp(1.6rem, 3vw, 2.2rem)'}} data-i18n="why_title">
            تجربة طبية مختلفة، بمعايير عالمية
          </h2>
          <p style={{color: 'var(--ink-soft)', marginTop: '16px'}} data-i18n="why_desc">
            مرّر المؤشر فوق البطاقات المجاورة لتكتشف المزيد من مميزاتنا.
          </p>
        </div>
      </div>
    </section>
  );
}
export default memo(SecWhy);
