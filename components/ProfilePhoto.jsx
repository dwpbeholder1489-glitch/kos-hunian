'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/image';
import { currentProfilePhoto, PROFILE_PHOTO_NAMES } from '@/lib/profile-photo.mjs';

async function authHeader() {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error('Silakan masuk lagi.');
  return { authorization: 'Bearer ' + token };
}

export async function saveProfilePhoto(file, id, entity = 'bb_record') {
  const name = PROFILE_PHOTO_NAMES[entity];
  if (!name || !id) throw new Error('Profil tidak ditemukan.');
  const headers = await authHeader();
  const compressed = await compressImage(file, 850, 0.84);
  const photo = await (await fetch(compressed)).blob();
  const form = new FormData();
  form.append('entity', entity);
  form.append('id', id);
  form.append('file', photo, name);
  const response = await fetch('/api/lampiran', { method: 'POST', headers, body: form });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || 'Foto belum tersimpan. Coba unggah ulang dari profil.');
  }
}

export default function ProfilePhoto({ id, name, entity = 'bb_record', avatarClass, editable = false, version, onChanged }) {
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const input = useRef(null);
  const statusId = useId();
  const key = entity + ':' + id;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ entity, id });
    authHeader().then((headers) => fetch('/api/lampiran?' + params, {
      headers, signal: controller.signal, cache: 'no-store',
    })).then((response) => response.ok ? response.json() : null).then((data) => {
      if (!controller.signal.aborted) setResult({
        key, url: currentProfilePhoto(data?.items, entity), canAdd: data?.can_add === true,
      });
    }).catch(() => {});
    return () => controller.abort();
  }, [entity, id, key, revision, version]);

  const active = result?.key === key ? result : null;
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join('').toUpperCase() || '?';
  const avatar = <span className={avatarClass} aria-hidden="true">{active?.url ? <img src={active.url} alt="" /> : initials}</span>;
  if (!editable || !active?.canAdd) return avatar;
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      await saveProfilePhoto(file, id, entity);
      setRevision((n) => n + 1);
      setMessage('Foto profil tersimpan.');
      onChanged?.();
    } catch (error) {
      setFailed(true);
      setMessage(error.message || 'Foto belum tersimpan.');
    } finally {
      setBusy(false);
    }
  }
  return <div style={{ display: 'grid', justifyItems: 'center', gap: 4, flex: 'none' }}>
    {avatar}
    <button type="button" className="sm secondary" disabled={busy} aria-describedby={message ? statusId : undefined}
      onClick={() => input.current?.click()}>{busy ? 'Mengunggah…' : 'Ubah Foto'}</button>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" hidden onChange={upload} />
    {message && <small id={statusId} role={failed ? 'alert' : 'status'}>{message}</small>}
  </div>;
}
