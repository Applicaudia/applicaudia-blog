// SSR entry used by scripts/prerender.ts via vite's ssrLoadModule.
// Renders the router-free AppRoutes under a MemoryRouter to a static string.
import { MemoryRouter } from 'react-router-dom';
import { renderToString } from 'react-dom/server';
import { AppRoutes } from './App';
import { getAllPosts } from './utils/markdown';

export { getAllPosts };

export function renderPath(path: string): string {
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}
