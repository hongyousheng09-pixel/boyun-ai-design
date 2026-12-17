import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { BookmarkWalkthrough } from './components/BookmarkWalkthrough';
import { DesignStudy } from './components/DesignStudy';

const pages = new Map<string, React.ComponentType>([
  ['/demo/bookmark', BookmarkWalkthrough],
  ['/demo/design', DesignStudy],
]);
const Main = pages.get(window.location.pathname) ?? App;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Main />
  </StrictMode>
);
