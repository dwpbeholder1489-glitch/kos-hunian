import { useEffect, useRef, useState } from 'react';
import { errMsg } from '@/lib/format';
import { savePurchaseDraft } from '../purchase-data';

export function usePurchaseDraft({ kosId, id, init, snapshot, paused }) {
  const signature = JSON.stringify(snapshot);
  const initial = useRef(signature);
  const last = useRef(init?.saved ? signature : null);
  const revision = useRef(init?.revision || 0);
  const queue = useRef(Promise.resolve());
  const [number, setNumber] = useState(init?.number || null);
  const [state, setState] = useState(init?.saved ? 'Draf tersimpan' : '');
  const changed = signature !== initial.current || Boolean(number || (init && !init.saved));

  function flush() {
    const task = queue.current.catch(() => {}).then(async () => {
      if (last.current === signature) return revision.current;
      setState('Menyimpan draf…');
      try {
        const result = await savePurchaseDraft(kosId, id, revision.current, snapshot);
        last.current = signature;
        revision.current = result.revision;
        setNumber(result.number);
        setState('Draf tersimpan');
        return result.revision;
      } catch (error) {
        setState(errMsg(error));
        throw error;
      }
    });
    queue.current = task;
    return task;
  }
  useEffect(() => {
    if (paused || !changed || last.current === signature) return;
    const timer = setTimeout(() => flush().catch(() => {}), 550);
    return () => clearTimeout(timer);
  }, [signature, paused, changed]);

  return { flush, number, state: changed && last.current !== signature && state === 'Draf tersimpan' ? 'Perubahan belum tersimpan' : state, changed };
}
