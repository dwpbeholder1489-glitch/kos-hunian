'use client';

import Link from 'next/link';
import { ChatRecovery } from '@/components/chat/ChatRecovery';

export default function ChatError({ error }) {
  return <div className="stack">
    <ChatRecovery error={error} />
    <Link href="/buka">Kembali ke beranda</Link>
  </div>;
}
