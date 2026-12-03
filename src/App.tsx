import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import BlogIndex from './pages/BlogIndex';
import PostPage from './pages/PostPage';
import './App.css';

// Router-free route table, so SSR (ssr-entry.tsx) can render it under a
// MemoryRouter while the browser app uses BrowserRouter.
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<BlogIndex />} />
      <Route path="/:slug" element={<PostPage />} />
    </Routes>
  );
}

function App() {
  return (
    <Router basename="/blog">
      <AppRoutes />
    </Router>
  );
}

export default App;
