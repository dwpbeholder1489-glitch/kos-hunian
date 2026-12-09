import fs from 'node:fs';
const {PGlite}=await import(process.env.PGLITE_ENTRY || '@electric-sql/pglite');
const db=new PGlite();
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema prasara_private;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table kos(id uuid primary key,closed_at timestamptz,suspended_at timestamptz,setup_status text);
create table kos_members(kos_id uuid,user_id uuid,role text,active boolean);
create table branches(id uuid primary key,kos_id uuid);
create table member_locations(kos_id uuid,user_id uuid,branch_id uuid,locked boolean);
create table notif_prefs(user_id uuid,kos_id uuid,cats jsonb);
create table notif_items(id uuid default gen_random_uuid(),user_id uuid,kos_id uuid,event_type text,event_key text,category text,priority text,title text,body text,module text,source_type text,source_id uuid,link text,unique(user_id,event_key));
create function public.member_can(k uuid,p text) returns boolean language sql stable as $$select exists(select 1 from kos_members m where m.kos_id=k and m.user_id=auth.uid() and m.active and (p<>'team' or m.role='pemilik'))$$;
create function public.member_in(p text,k uuid) returns boolean language sql stable as $$select public.member_can(k,p)$$;
create function public.notif_member_ok(k uuid,u uuid,p text) returns boolean language sql stable as $$select exists(select 1 from kos_members m where m.kos_id=k and m.user_id=u and m.active)$$;
create function public.plan_has(k uuid,p text) returns boolean language sql as $$select true$$;
create function public.prj_user_label(id uuid) returns text language sql as $$select email from auth.users u where u.id=$1$$;
create function public.kos_open_guard() returns trigger language plpgsql as $$begin return new; end$$;
create function prasara_private.finance_period(k uuid,f date,t date,b uuid,advanced boolean,c boolean)
returns jsonb language sql stable as $$select case when f=date '2026-05-01' then '{"revenue":0,"coverage":{"no_cost_sales":0}}'::jsonb
 else jsonb_build_object('revenue',1000,'coverage',jsonb_build_object('no_cost_sales',case when f=date '2026-08-01' then 1 else 0 end),'operating_profit',case when f=date '2026-06-01' then 100 else 200 end) end$$;
insert into auth.users values('f8face00-0000-0000-0000-000000000001','owner@example.test'),('f8face00-0000-0000-0000-000000000002','pic@example.test');
insert into kos values('f8face00-0000-0000-0000-000000000010',null,null,'active');
insert into kos_members values ('f8face00-0000-0000-0000-000000000010','f8face00-0000-0000-0000-000000000001','pemilik',true),('f8face00-0000-0000-0000-000000000010','f8face00-0000-0000-0000-000000000002','pengelola',true);
`);
const dir='supabase/migrations';
const f=fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>x.endsWith('_finance_workspace.sql')),'utf8');
await db.exec(f.slice(f.indexOf('create function'),f.indexOf('create function prasara_private.finance_journal_rows')));
await db.exec(fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>x.endsWith('_finance_insight_followups.sql')),'utf8'));
await db.exec(fs.readFileSync('supabase/tests/finance_insight_followups.sql','utf8'));
console.log('PostgreSQL finance insight follow-up fixture passed');
await db.exec(`
create schema cron;
create table cron.job(jobname text primary key,active boolean);
create function cron.schedule(a text,b text,c text) returns integer language plpgsql as \$\$begin insert into cron.job values(a,true); return 1; end\$\$;`);
await db.exec(fs.readFileSync(dir+'/'+fs.readdirSync(dir).find(x=>x.endsWith('_finance_intelligence_alerts.sql')),'utf8'));
await db.exec(fs.readFileSync('supabase/tests/finance_intelligence_alerts.sql','utf8'));
console.log('PostgreSQL finance intelligence alert fixture passed');await db.close();
