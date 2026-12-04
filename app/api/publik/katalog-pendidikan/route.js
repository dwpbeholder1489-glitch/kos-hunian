import {getPublicEducation} from '@/lib/publicPage';

export async function GET(request) {
  const slug=new URL(request.url).searchParams.get('slug');
  if(!slug||!/^[-a-z0-9]{1,80}$/.test(slug))return new Response(null,{status:400});
  const catalog=await getPublicEducation(slug);
  return Response.json(catalog,{status:catalog?200:404,headers:{'Cache-Control':'no-store'}});
}
