import { useEffect, useState } from 'react';
import { googleSignInEnabled } from '../lib/auth-provider-settings';
export function useGoogleSignIn() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    void googleSignInEnabled().then(value => { if (active) setEnabled(value); });
    return () => { active = false; };
  }, []);
  return enabled;
}
