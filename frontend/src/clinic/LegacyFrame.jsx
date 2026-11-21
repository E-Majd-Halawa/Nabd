import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const BASE = '/ClinicWeb/';

// يعرض صفحة قديمة (ClinicWeb/*.html) ويُبقي عنوان React متزامناً معها:
// تنقّل الصفحة القديمة (location.href = 'x.html') يُحدّث الرابط، وتغيير الرابط يحمّل الصفحة.
export default function LegacyFrame() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const ref = useRef(null);
  const page = pathname.replace(/^\/+/, '').replace(/\.html$/, '') || 'dashboard';
  const want = `${BASE}${page}.html${search}`;
  const initial = useRef(want);

  useEffect(() => {
    const w = ref.current?.contentWindow;
    if (!w) return;
    let cur = '';
    try { cur = w.location.pathname + w.location.search; } catch { return; }
    if (cur !== want) w.location.replace(want);
  }, [want]);

  const onLoad = () => {
    const w = ref.current?.contentWindow;
    try {
      const p = w.location.pathname;
      if (!p.startsWith(BASE)) return;
      const name = p.slice(BASE.length).replace(/\.html$/, '');
      const to = `/${name}${w.location.search}`;
      if (to !== pathname + search) navigate(to, { replace: true });
      if (w.document.title) document.title = w.document.title;
    } catch { /* صفحة من نطاق آخر */ }
  };

  return (
    <iframe
      ref={ref}
      src={initial.current}
      onLoad={onLoad}
      title="clinic"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', border: 0 }}
    />
  );
}
