import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import LegacyFrame from './LegacyFrame.jsx';
import pages from './pages/index.js';

function Page() {
  const { page } = useParams();
  const Ported = pages[page];
  return Ported ? <Ported /> : <LegacyFrame />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/:page" element={<Page />} />
    </Routes>
  );
}
