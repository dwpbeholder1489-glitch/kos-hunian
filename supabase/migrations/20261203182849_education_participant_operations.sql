-- Extend the education template and existing workspaces in place. Student and billing IDs stay intact.
do $$
declare
  modules jsonb := $json$[
    {"key":"program","name":"Program","prefix":"PRG","icon":"📘","title":"nama","fields":[["nama","Nama program","text",true],["keterangan","Keterangan","longtext"]]},
    {"key":"kelas","name":"Kelas","prefix":"KLS","icon":"🎓","title":"nama","fields":[["nama","Nama kelas","text",true],["program","Program","reference",true,null,"program",true,true],["pelatih","Pelatih / tutor","text"]]},
    {"key":"sesi","name":"Jadwal","prefix":"SES","icon":"📅","title":"nama","fields":[["nama","Nama sesi","text",true],["kelas_id","Kelas","reference",true,null,"kelas",true,true],["mulai","Waktu mulai","datetime",true],["lokasi","Lokasi","text"]]},
    {"key":"absensi","name":"Absensi","prefix":"ABS","icon":"📋","title":"peserta","fields":[["peserta","Peserta","reference",true,null,"siswa",true,true],["sesi","Sesi","reference",true,null,"sesi",true,true],["kehadiran","Kehadiran","select",true,["Hadir","Izin","Sakit","Alpa"],null,true,true]]},
    {"key":"evaluasi","name":"Progres","prefix":"EVL","icon":"📈","title":"nama","fields":[["nama","Judul evaluasi","text",true],["peserta","Peserta","reference",true,null,"siswa",true,true],["tanggal","Tanggal","date",true],["progres","Progres (%)","number",true],["catatan","Catatan pelatih","longtext"]]},
    {"key":"materi_tugas","name":"Materi & tugas","prefix":"MTR","icon":"📚","title":"nama","fields":[["nama","Judul","text",true],["peserta","Peserta","reference",true,null,"siswa",true,true],["jenis","Jenis","select",true,["Materi","Tugas"],null,true,true],["catatan","Isi / instruksi","longtext"],["tenggat","Tenggat","date"]]},
    {"key":"sertifikat","name":"Sertifikat","prefix":"SRT","icon":"🏅","title":"nama","fields":[["nama","Nama sertifikat / pencapaian","text",true],["peserta","Peserta","reference",true,null,"siswa",true,true],["tanggal","Tanggal terbit","date",true]]}
  ]$json$;
  identity_fields jsonb := $json$[
    ["tanggal_lahir","Tanggal lahir","date"],["jenis_kelamin","Jenis kelamin","select",false,["Laki-laki","Perempuan"]],
    ["hubungan","Hubungan dengan peserta","select",false,["Ibu","Ayah","Wali","Lainnya"]],
    ["nomor_peserta","No. peserta (opsional)","text"],["status_peserta","Status peserta","select",false,["Baru","Aktif","Selesai"],null,false,true]
  ]$json$;
  enrol_fields jsonb := $json$[
    ["program","Program","reference",false,null,"program",true,true],["kelas_id","Kelas","reference",false,null,"kelas",true,true]
  ]$json$;
  workspace record;
  unit jsonb;
  field jsonb;
  v_object_id uuid;
  student_id uuid;
  reference_id uuid;
  sort_order integer;
  object_order integer;
begin
  -- Order ensures references exist before the template seeder creates each field.
  update public.biz_templates t
  set spec = jsonb_set(t.spec, '{builder_spec,objects}',
    (select jsonb_agg(item order by ord) from (
      select item, ord from jsonb_array_elements(modules) with ordinality m(item,ord) where ord <= 2
      union all
      select case when item->>'key' = 'siswa' then jsonb_set(item, '{fields}', item->'fields' || identity_fields || enrol_fields) else item end, ord + 2
      from jsonb_array_elements(t.spec->'builder_spec'->'objects') with ordinality old(item,ord)
      union all
      select item, ord + jsonb_array_length(t.spec->'builder_spec'->'objects')
      from jsonb_array_elements(modules) with ordinality m(item,ord) where ord > 2
    ) items))
  where t.code = 'bb_pendidikan';

  for workspace in
    select w.kos_id from public.bb_workspace w join public.kos k on k.id = w.kos_id
    where k.business_type = 'kustom' and k.closed_at is null
      and (k.category_code = 'pendidikan' or ((k.category_code is null or k.category_code = 'lainnya')
        and (w.template = 'bb_pendidikan' or k.template_code = 'bb_pendidikan')))
  loop
    select o.id into student_id from public.bb_objects o
    where o.kos_id = workspace.kos_id and o.key in ('siswa','peserta') and o.active
    order by (o.key = 'siswa') desc limit 1;
    if student_id is null then continue; end if;
    object_order := 20;
    for unit in select item from jsonb_array_elements(modules) m(item) loop
      object_order := object_order + 1;
      v_object_id := null;
      insert into public.bb_objects(kos_id,key,name,prefix,icon,title_field,sort,workflow)
      values(workspace.kos_id,unit->>'key',unit->>'name',unit->>'prefix',unit->>'icon',unit->>'title',object_order,false)
      on conflict (kos_id,key) do nothing returning id into v_object_id;
      if v_object_id is null then continue; end if;
      sort_order := 0;
      for field in select item from jsonb_array_elements(unit->'fields') m(item) loop
        sort_order := sort_order + 1;
        select o.id into reference_id from public.bb_objects o where o.kos_id = workspace.kos_id and o.key = field->>5;
        if field->>5 = 'siswa' then reference_id := student_id; end if;
        insert into public.bb_fields(kos_id,object_id,key,label,type,required,choices,ref_object,sort,in_list,searchable,filterable,min_value,max_value)
        values(workspace.kos_id,v_object_id,field->>0,field->>1,field->>2,coalesce((field->>3)::boolean,false),
          array(select jsonb_array_elements_text(coalesce(nullif(field->4,'null'::jsonb),'[]'::jsonb))),
          reference_id,sort_order,coalesce((field->>6)::boolean,sort_order <= 4),
          field->>2 in ('text','phone','longtext'),coalesce((field->>7)::boolean,false),
          case when field->>0 = 'progres' then 0 end,case when field->>0 = 'progres' then 100 end);
      end loop;
    end loop;
    sort_order := 20;
    for field in select item from jsonb_array_elements(identity_fields || enrol_fields) m(item) loop
      sort_order := sort_order + 1;
      select o.id into reference_id from public.bb_objects o where o.kos_id = workspace.kos_id and o.key = field->>5;
      insert into public.bb_fields(kos_id,object_id,key,label,type,choices,ref_object,sort,in_list,searchable,filterable)
      values(workspace.kos_id,student_id,field->>0,field->>1,field->>2,
        array(select jsonb_array_elements_text(coalesce(nullif(field->4,'null'::jsonb),'[]'::jsonb))),
        reference_id,sort_order,coalesce((field->>6)::boolean,false),field->>2 = 'text',coalesce((field->>7)::boolean,false))
      on conflict (object_id,key) do nothing;
    end loop;
  end loop;
end
$$;
