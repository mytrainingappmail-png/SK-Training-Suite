import { useEffect, useState } from 'react';
import { isPlatformOwner } from '../../services/platformTexts/platformTextService';

/** True for the platform owner. Only decides what to show - the database and the server check again. */
export function usePlatformOwner(): boolean {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    let off = false;
    void isPlatformOwner().then((o) => { if (!off) setOwner(o); });
    return () => { off = true; };
  }, []);
  return owner;
}
