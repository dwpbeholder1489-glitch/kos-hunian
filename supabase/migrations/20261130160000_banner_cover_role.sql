-- Mark the cover explicitly so catalog and receipt banners can distinguish it from gallery and item photos.
do $$
declare
  definition text := pg_get_functiondef('public.link_banner_snapshot(uuid,text,text,boolean)'::regprocedure);
  fragment text := $old$'path', x.path, 'kind', x.kind) order by x.priority$old$;
begin
  if strpos(definition,fragment)=0 then
    raise exception 'link_banner_snapshot photo projection missing';
  end if;
  execute replace(definition,fragment,
    $new$'path', x.path, 'kind', x.kind, 'isCover', x.priority = 2) order by x.priority$new$);
end $$;
