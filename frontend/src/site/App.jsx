import { useEffect } from 'react';
import blocks from './components/index.js';

let booted = false; // StrictMode يشغّل التأثير مرتين في التطوير؛ السلوك الحي يجب أن يبدأ مرة واحدة

export default function App() {
  useEffect(() => {
    if (booted) return;
    booted = true;
    import('./legacy/icons.js').then(() => import('./legacy/script.js'));
  }, []);

  return (
    <>
      {blocks.map((Block, i) => (
        <Block key={i} />
      ))}
    </>
  );
}
