import OwnerTerminal from '@/components/owner-terminal/OwnerTerminal';

export const metadata = {title:'Owner Terminal · PRASARA',robots:{index:false,follow:false}};

// The server-rendered layout contains only a neutral gate. Private data and
// workspace navigation mount only after the authenticated, no-store API verifies
// the session. Persist this layout across section changes to avoid rechecking.
export default function OwnerTerminalLayout({children}) {
  return <OwnerTerminal>{children}</OwnerTerminal>;
}
