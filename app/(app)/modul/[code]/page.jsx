import { ModuleInfoPage } from '@/components/ModuleAccess';

export default async function Page({ params }) {
  const { code } = await params;
  return <ModuleInfoPage code={code} />;
}
