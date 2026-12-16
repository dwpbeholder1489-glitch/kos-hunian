import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { authorizedOwner, OWNER_COOKIE } from '@/lib/owner-terminal-server';
import { isSection } from '@/lib/owner-terminal.mjs';
import OwnerTerminal from '@/components/owner-terminal/OwnerTerminal';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Owner Terminal · PRASARA',robots:{index:false,follow:false}};

export default async function OwnerTerminalPage({params}) {
  const {section=[]} = await params;
  const key = section[0] || '';
  if (section.length>1 || !isSection(key)) notFound();
  const token = (await cookies()).get(OWNER_COOKIE)?.value;
  const access = await authorizedOwner(token).catch(()=>({status:503}));
  // With browser-only PRASARA auth, cold URLs render a neutral gate. The
  // existing session must be verified by the server before any private UI.
  return <OwnerTerminal section={key} serverChecked={access.status===200} />;
}
