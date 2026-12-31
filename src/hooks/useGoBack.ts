import { useNavigate } from 'react-router-dom';

/** Zurück zur vorigen Seite. Wurde die App direkt hier geöffnet, geht es stattdessen zu `fallback`. */
export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  return () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}
