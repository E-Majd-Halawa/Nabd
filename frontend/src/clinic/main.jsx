import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';

// HashRouter: الروابط العميقة (/clinic/#/patients) تعمل على أي استضافة ثابتة دون إعادة توجيه من الخادم.
createRoot(document.getElementById('root')).render(
  <HashRouter>
    <App />
  </HashRouter>
);
