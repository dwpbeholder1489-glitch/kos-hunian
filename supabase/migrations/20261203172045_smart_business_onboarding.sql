-- Konfigurasi tersimpan terpisah dari hak akses. Paket aktif dihitung pada tiap permintaan.
create or replace function public.module_on(p_kos uuid, p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select (m.core or exists (
      select 1 from business_modules b where b.kos_id = k.id and b.module_code = m.code and b.active
    )) and (
      not (k.setup_meta ? 'smart_setup_request')
      or m.entitlement is null or plan_has(k.id, m.entitlement)
      -- Proyek lama tetap boleh diselesaikan sesuai aturan prj_guard().
      or (m.code = 'u_proyek' and exists (select 1 from prj_projects p where p.kos_id = k.id))
    )
    from kos k cross join modules m where k.id = p_kos and m.code = p_code
  ), false);
$$;

-- RPC atomik dan idempoten untuk pendaftaran baru. Opsi paket tidak berasal dari klien.
create function public.smart_setup_create(p_request uuid, p_identity jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  k kos;
  tp biz_templates;
  v_answers jsonb := '{}';
  v_modules text[];
  it setup_items;
  v_previous text := coalesce(current_setting('prasara.setup_ok', true), '');
begin
  if v_user is null then raise exception 'Harus login terlebih dahulu'; end if;
  if p_request is null or jsonb_typeof(p_identity) is distinct from 'object' then
    raise exception 'Isi identitas bisnis dan kategori';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_request::text, 0));
  select id into v_id from kos
  where owner_id = v_user and setup_meta->>'smart_setup_request' = p_request::text;
  if found then return v_id; end if;

  if p_identity->>'category' in ('retail', 'distribusi', 'ecommerce') then
    v_answers := jsonb_build_object('sales_mode', case
      when p_identity->>'category' = 'distribusi' or p_identity->>'subcategory' = 'retail_grosir' then 'Grosir'
      else 'Eceran & grosir' end);
  end if;
  v_id := setup_create(jsonb_build_object(
    'name', p_identity->>'name', 'location', p_identity->>'location', 'phone', p_identity->>'phone',
    'category', p_identity->>'category', 'subcategory', p_identity->>'subcategory', 'answers', v_answers
  ));
  select * into strict k from kos where id = v_id;
  select * into strict tp from biz_templates where code = k.template_code;
  perform dna_save(v_id, dna_default(v_id), 'Pendaftaran bisnis otomatis', 'onboarding');

  -- Template + aturan relevansi yang digunakan Pusat Konfirmasi, termasuk modul di luar paket.
  with recursive chosen(code) as (
    select m.code
    from jsonb_array_elements(relevance_core(v_id)->'modules') r
    join modules m on m.code = r->>'code'
    where m.status = 'available' and m.impl_status not in ('planned', 'in_development', 'testing', 'deprecated')
      and (m.core or coalesce(tp.spec->'modules', '[]') ? m.code or jsonb_array_length(r->'rules') > 0 or (r->>'score')::int >= 60)
    union
    select d.code from chosen c join modules m on m.code = c.code
    join modules d on d.code = any(m.depends_on)
    where k.business_type = any(d.applies_to) and d.status = 'available'
      and d.impl_status not in ('planned', 'in_development', 'testing', 'deprecated')
  )
  select coalesce(array_agg(code), '{}') into v_modules from chosen;

  perform set_config('prasara.setup_ok', '1', true);
  update kos set setup_meta = setup_meta || jsonb_build_object('smart_setup_request', p_request) where id = v_id;

  insert into business_modules(kos_id, module_code, active, updated_by)
    select v_id, m.code, m.code = any(v_modules), 'sistem'
    from modules m where k.business_type = any(m.applies_to) and not m.core and m.status = 'available'
  on conflict (kos_id, module_code) do update set active = excluded.active, updated_by = excluded.updated_by;

  -- Data yang membutuhkan angka/praktik nyata (harga, stok, kamar, jenis layanan) tetap dapat diisi setelah masuk.
  update setup_items set status = 'approved', updated_at = now()
  where kos_id = v_id and ((kind = 'modul' and spec->>'module' = any(v_modules))
    or (kind <> 'modul' and complete and input <> 'pending'));

  if k.business_type = 'kustom' then
    if not bb_ready(v_id) then raise exception 'Template jenis usaha ini belum siap'; end if;
    perform bb_activate(v_id);
  end if;

  for it in select * from setup_items where kos_id = v_id and status = 'approved' and kind <> 'modul'
    order by case kind when 'info' then 1 when 'alur' then 2 when 'layanan' then 3 else 4 end, sort
  loop
    perform setup_apply(it.id);
  end loop;
  perform acct_ensure(v_id);
  update setup_items set status = 'active', updated_at = now() where kos_id = v_id and status = 'approved';

  -- Gunakan pengaturan trial produksi yang sama dengan setup_activate().
  update kos set setup_status = 'active', activated_at = now(),
    trial_until = case when k.activated_at is null and paid_until is null
      then (now() at time zone 'Asia/Jakarta')::date + setting_int('trial_days', 14) else trial_until end
  where id = v_id;
  perform config_log(v_id, 'setup_aktifkan', k.name, null, jsonb_build_object('modul', v_modules),
    'Pendaftaran bisnis otomatis', 'tinggi', actor_email());
  perform set_config('prasara.setup_ok', v_previous, true);
  return v_id;
end $$;

revoke execute on function public.smart_setup_create(uuid, jsonb) from public, anon;
grant execute on function public.smart_setup_create(uuid, jsonb) to authenticated;

-- Tampilan informasi ini tidak berisi data transaksi dan dibatasi ke anggota bisnis.
-- Fitur halaman yang sudah dijaga RPC-nya tetap berbeda dari modul inti yang bisa digunakan semua paket.
create or replace function public.my_module_access(p_kos uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with business as (
    select k.* from kos k join kos_members km on km.kos_id = k.id
    where k.id = p_kos and km.user_id = auth.uid() and km.active and k.setup_status = 'active'
  ), registry as (
    select m.code, m.name, m.description, m.benefit,
      case when m.code = 'p_portal' then array['/penghuni'] else m.paths end as paths,
      m.area, m.entitlement as feature, m.sort, m.code = 'p_portal' as feature_only
    from business k join modules m on k.business_type = any(m.applies_to)
    left join business_modules b on b.kos_id = k.id and b.module_code = m.code
    where m.status = 'available' and m.impl_status not in ('planned', 'in_development', 'testing', 'deprecated')
      and (m.core or b.active)
    union all
    select f.*, true from business k cross join (values
      ('fitur_portal', 'Portal bisnis', 'Publikasikan katalog dan terima permintaan atau pesanan dari pelanggan.', 'Pelanggan bisa melihat informasi dan menghubungi bisnis dari satu tautan.', array['/halaman'], 'settings', 'portal_bisnis', 100),
      ('fitur_integrasi', 'Integrasi', 'Sambungkan formulir website dan aplikasi lain ke PRASARA.', 'Kiriman formulir masuk ke daftar prospek.', array['/integrasi'], 'settings', 'integrasi', 101),
      ('fitur_otomatisasi', 'Otomatisasi', 'Jadwalkan pemeriksaan dan pengingat rutin.', 'Pantau hal yang perlu ditindaklanjuti dari hasil pemeriksaan otomatis.', array['/otomatisasi'], 'settings', 'otomatisasi', 102),
      ('fitur_anggaran', 'Anggaran & realisasi', 'Susun anggaran bulanan dan lihat realisasi biaya.', 'Pantau selisih pengeluaran dari anggaran.', array['/anggaran'], 'finance', 'anggaran', 103),
      ('fitur_investor', 'Laporan investor', 'Susun laporan yang merangkum keuangan, KPI, risiko, dan skenario.', 'Simpan laporan yang sudah disetujui pemilik.', array['/laporan-investor'], 'finance', 'laporan_investor', 104)
    ) f(code,name,description,benefit,paths,area,feature,sort)
    where f.code <> 'fitur_portal' or k.business_type in ('properti','retail','jasa')
  ), catalog as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'key', p.key, 'name', p.name, 'features', v.features
    ) order by p.sort, p.key), '[]') as plans
    from plans p cross join lateral (select (plan_current(p.key)).features) v
    where p.public and p.active and not p.is_free
  )
  select jsonb_build_object('smart', k.setup_meta ? 'smart_setup_request', 'plan', kos_plan(k.id), 'plans', c.plans, 'modules',
    (select coalesce(jsonb_agg(jsonb_build_object(
      'code', r.code, 'name', r.name, 'description', r.description, 'benefit', r.benefit,
      'paths', r.paths, 'feature', r.feature, 'featureOnly', r.feature_only,
      'locked', r.feature is not null and not plan_has(k.id, r.feature),
      'existingAccess', case r.code
        when 'u_proyek' then exists (select 1 from prj_projects p where p.kos_id = k.id)
        when 'fitur_integrasi' then exists (select 1 from integration_connections i where i.kos_id = k.id)
        else false end
    ) order by r.sort, r.code), '[]') from registry r
      where coalesce(r.area, '') = '' or member_can(k.id, r.area)))
  from business k cross join catalog c;
$$;

revoke execute on function public.my_module_access(uuid) from public, anon;
grant execute on function public.my_module_access(uuid) to authenticated;

-- Endpoint publik mengecek hak portal saat dipanggil, termasuk di antara jadwal penutupan portal.
-- plan_has tetap menghormati legacy_features.
do $$
declare
  fn regprocedure;
  definition text;
  predicate text;
begin
  for fn, predicate in select signature::regprocedure, condition from (values
    ('public.public_page_view(text)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.public_submit(text,text,text,text,jsonb,boolean,text,integer)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.public_apply(text,jsonb,text,integer)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.public_order_create(text,jsonb,text,integer)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.public_resv_create(text,jsonb,text,integer)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.public_order_status(text,text,text)', 'from public_pages where slug = lower(p_slug) and enabled'),
    ('public.portal_public_page(text)', 'where pg.slug = lower(p_slug) and pg.enabled'),
    ('public.portal_shop_orders(text,text)', 'where pp.slug = lower(p_slug) and pp.enabled'),
    ('public.public_pay_info(text)', 'when pg.show_payment and pg.enabled')
  ) rules(signature, condition)
  loop
    definition := pg_get_functiondef(fn);
    if strpos(definition, predicate) = 0 then
      raise exception 'Pemeriksaan portal tidak ditemukan di %', fn;
    end if;
    execute replace(definition, predicate, predicate || ' and public.plan_has(' ||
      case fn
        when 'public.portal_public_page(text)'::regprocedure then 'pg.kos_id'
        when 'public.portal_shop_orders(text,text)'::regprocedure then 'pp.kos_id'
        when 'public.public_pay_info(text)'::regprocedure then 'pg.kos_id'
        else 'public_pages.kos_id'
      end || ', ''portal_bisnis'')');
  end loop;
end $$;
