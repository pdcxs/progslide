import { useEffect, useState } from 'react';
import { Hub } from './editor/Hub';
import { Editor } from './editor/Editor';

type Route = { name: 'hub' } | { name: 'editor'; id: string };

function parseHash(): Route {
  const hash = window.location.hash;
  const match = /^#\/editor\/([^/?#]+)/.exec(hash);
  if (match) {
    try {
      return { name: 'editor', id: decodeURIComponent(match[1]) };
    } catch {
      return { name: 'hub' };
    }
  }
  return { name: 'hub' };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openProject = (id: string) => {
    window.location.hash = `#/editor/${encodeURIComponent(id)}`;
    setRoute({ name: 'editor', id });
    window.scrollTo(0, 0);
  };

  const exitHub = () => {
    window.location.hash = '#/';
    setRoute({ name: 'hub' });
    window.scrollTo(0, 0);
  };

  if (route.name === 'editor') {
    return <Editor key={route.id} projectId={route.id} onExitHub={exitHub} />;
  }
  return <Hub onOpenProject={openProject} />;
}
