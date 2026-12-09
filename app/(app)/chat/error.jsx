'use client';
import { BackLink } from '@/components/NavigationBack';

import { ChatRecovery } from '@/components/chat/ChatRecovery';

export default function ChatError({ error }) {
  return <div className="stack">
    <ChatRecovery error={error} />
    <BackLink href="/buka">Kembali ke beranda</BackLink>
  </div>;
}
