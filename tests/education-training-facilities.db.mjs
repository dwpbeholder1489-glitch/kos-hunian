// Optional disposable PostgreSQL WASM fixture, no production credentials.
// Run with PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/education-training-facilities.db.mjs
const {PGlite}=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const db=new PGlite();
await db.exec(`
create role anon; create role authenticated; create schema private;
create table kos(id uuid primary key);
create table staff(id uuid primary key,kos_id uuid,name text,active boolean);
create table edu_instructors(staff_id uuid,kos_id uuid,schedule_name text,available_days smallint[]);
create table staff_shifts(id uuid primary key,staff_id uuid,kos_id uuid,work_date date,start_time time,end_time time);
create table session_fixture(id uuid,kos_id uuid,trainer text,location text,start_at timestamptz,minutes integer,status text);
create function kos_open_guard() returns trigger language plpgsql as $$begin return new;end$$;
create function edu_schedule_key(text) returns text language sql immutable as $$select regexp_replace(lower(trim(coalesce($1,''))), '[[:space:]]+', ' ', 'g')$$;
create function bb_kustom(uuid,text) returns void language plpgsql as $$begin if $1::text<>'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' or ($2='settings' and current_setting('test.readonly',true)='yes') then raise exception 'denied';end if;end$$;
create function edu_ready(uuid) returns boolean language sql as $$select true$$;
create function private.edu_setting_enabled(uuid,text,text) returns boolean language sql as $$select true$$;
create function config_log(uuid,text,text,jsonb,jsonb,text,text,text) returns void language plpgsql as $$begin end$$;
create function actor_email() returns text language sql as $$select 'fixture'$$;
create function edu_schedule_rows(p_kos uuid) returns setof session_fixture language sql as $$ select * from session_fixture where kos_id=p_kos $$;
create function edu_schedule_people(uuid,uuid,uuid[]) returns table(id uuid) language sql as $$select unnest($3)$$;
create function edu_schedule_conflicts(uuid,uuid,timestamptz,integer,uuid,text,text,uuid[]) returns jsonb language sql as $$select '[]'::jsonb$$;
create function edu_schedule_record_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare s record; collisions jsonb;
begin
  select new.id as id,new.location as location,null::uuid as class_id,new.participants as participants,new.start_at as start_at,new.minutes as minutes,new.trainer as trainer into s;
  collisions:=edu_schedule_conflicts(new.kos_id,s.id,s.start_at,s.minutes,s.class_id,s.trainer,s.location,s.participants);
  return new;
end $$;
create function edu_schedule_input(p_kos uuid,p_id uuid,p jsonb) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare cid uuid; roster uuid[]; place text:=p->>'location';
begin
  roster:=array(select value::uuid from jsonb_array_elements_text(p->'roster') x(value));
  return jsonb_build_object('class_id',cid,'location',place);
end $$;
create table builder_fixture(id uuid default gen_random_uuid(),kos_id uuid,location text,participants uuid[],start_at timestamptz default now(),minutes integer default 60,trainer text default '');
create trigger builder_guard before insert on builder_fixture for each row execute function edu_schedule_record_guard();
insert into kos values('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into staff values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Pelatih A',true),('22222222-2222-2222-2222-222222222222','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Pelatih B',true),('33333333-3333-3333-3333-333333333333','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Pelatih C',true);
insert into edu_instructors select id,kos_id,name,array[1,2,3,4,5,6,7]::smallint[] from staff;
insert into staff_shifts values (gen_random_uuid(),'11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','2026-12-25','08:00','12:00'),(gen_random_uuid(),'22222222-2222-2222-2222-222222222222','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','2026-12-25','08:00','12:00');
insert into session_fixture values ('dddddddd-dddd-dddd-dddd-dddddddddddd','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Pelatih A','kolam utama','2026-12-25 09:00+07',60,'Terjadwal'),(gen_random_uuid(),'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','Pelatih B','Kolam B','2026-12-25 09:00+07',60,'Dibatalkan');
`);
await db.exec(await fs.readFile(new URL('../supabase/migrations/20261225121500_education_training_facilities.sql',import.meta.url),'utf8'));
const a='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const val=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
let passed=0;
const ok=(label)=>{passed++;console.log('PASS',label);};
const save=async(name,id=null,extra={})=>val('select edu_facility_save($1,$2,$3::jsonb)',[a,id,JSON.stringify({name,address:'alamat',capacity:2,rental_per_session:25000,active:true,...extra})]);
const pool=await save('Kolam Utama');await save('Kolam B');
assert.equal((await val('select edu_facility_list($1)',[a])).length,2);ok('master facility persists');
await assert.rejects(save('  KOLAM UTAMA  '));ok('normalized duplicate denied');
await assert.rejects(val('select edu_facility_list($1)',[b]));ok('cross-tenant read denied');
await assert.rejects(save('Kolam Utama','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'));ok('cross-tenant or missing id denied');
await db.exec("set test.readonly='yes'");await assert.rejects(save('Kolam C'));await db.exec("set test.readonly='no'");ok('settings writes restricted');
const avail=async(start,end,skip=null)=>val("select edu_training_availability($1,'2026-12-25',$2,$3,$4)",[a,start,end,skip]);
let v=await avail('09:00','10:00');let map=Object.fromEntries(v.coaches.map(x=>[x.name,x.status]));assert.deepEqual(map,{'Pelatih A':'busy','Pelatih B':'free','Pelatih C':'unknown'});assert.equal(v.facilities.find(x=>x.name==='Kolam Utama').status,'busy');assert.equal(v.facilities.find(x=>x.name==='Kolam B').status,'free');ok('overlap, cancelled session and unknown shift');
v=await avail('10:00','11:00');assert.equal(v.coaches.find(x=>x.name==='Pelatih A').status,'free');ok('back-to-back slots');
v=await avail('07:00','08:30');assert.equal(v.coaches.find(x=>x.name==='Pelatih A').status,'outside');ok('outside shift');
v=await avail('09:00','10:00','dddddddd-dddd-dddd-dddd-dddddddddddd');assert.equal(v.coaches.find(x=>x.name==='Pelatih A').status,'free');ok('editing own session skip');
const input=(location,roster)=>val('select edu_schedule_input($1,null,$2::jsonb)',[a,JSON.stringify({location,roster})]);
const ids=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333'];
await input('Kolam Utama',ids.slice(0,2));await assert.rejects(input('  kolam UTAMA ',ids),/Kapasitas fasilitas/);ok('capacity checked in existing schedule input');
await assert.rejects(db.query('insert into builder_fixture(kos_id,location,participants) values($1,$2,$3::uuid[])',[a,'Kolam Utama',ids]),/Kapasitas fasilitas/);ok('Builder trigger enforces same capacity');
await save('Kolam Utama',pool,{active:false});await assert.rejects(input('Kolam Utama',[]),/Fasilitas nonaktif/);await input('Old classroom',ids);ok('inactive denied and legacy location preserved');
await db.exec('set role anon');await assert.rejects(val('select edu_facility_list($1)',[a]));await db.exec('reset role');ok('anon cannot execute RPC');
console.log(passed+' checks passed');
await db.close();
