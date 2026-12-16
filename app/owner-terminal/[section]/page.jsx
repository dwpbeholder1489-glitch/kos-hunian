import { sections } from '@/lib/owner-terminal.mjs';

export const dynamicParams = false;
export function generateStaticParams() {
  return sections.filter(([section])=>section).map(([section])=>({section}));
}
// These route placeholders contain no private props or business data.
export default function OwnerTerminalSectionPage() { return null; }
