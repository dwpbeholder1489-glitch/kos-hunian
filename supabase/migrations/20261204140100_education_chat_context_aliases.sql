-- cx_thread already declares pr as a products row for the retail branch.
do $$
declare
  src text := pg_get_functiondef('public.cx_thread(uuid,text,jsonb)'::regprocedure);
  before_program text := 'select pr.title from edu_eval_people(c.kos_id) p join bb_records pr on pr.id=p.programs[1] and pr.kos_id=c.kos_id';
  before_class text := 'select pr.title from edu_eval_people(c.kos_id) p join bb_records pr on pr.id=p.class_id and pr.kos_id=c.kos_id';
begin
  if position(before_program in src) = 0 or position(before_class in src) = 0 then
    raise exception 'Education chat context changed';
  end if;
  src := replace(src, before_program, 'select program_record.title from edu_eval_people(c.kos_id) p join bb_records program_record on program_record.id=p.programs[1] and program_record.kos_id=c.kos_id');
  src := replace(src, before_class, 'select class_record.title from edu_eval_people(c.kos_id) p join bb_records class_record on class_record.id=p.class_id and class_record.kos_id=c.kos_id');
  execute src;
end $$;
