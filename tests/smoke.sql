\set ON_ERROR_STOP on
-- Synthetic disposable database only; socket connection inside isolated container.
DO $$ BEGIN
 IF current_database() <> 'prasara_b2_test' OR current_setting('application_name') <> 'prasara_b2_disposable' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Not disposable local database'; END IF;
END $$;
BEGIN;
CREATE TEMP TABLE products(id int PRIMARY KEY, master numeric NOT NULL, branch numeric NOT NULL);
CREATE TEMP TABLE moves(id bigint GENERATED ALWAYS AS IDENTITY, product_id int NOT NULL, delta numeric NOT NULL, value numeric NOT NULL, kind text NOT NULL);
CREATE TEMP TABLE sales(id int PRIMARY KEY, paid numeric NOT NULL, hpp numeric NOT NULL);
CREATE TEMP TABLE lines(id int PRIMARY KEY, sale_id int NOT NULL, product_id int NOT NULL, qty numeric NOT NULL, conv numeric NOT NULL, cost numeric NOT NULL, target_conv numeric NOT NULL, target_cost numeric NOT NULL);
CREATE TEMP TABLE opening_note(id int PRIMARY KEY, qty numeric NOT NULL, value numeric NOT NULL, protected boolean NOT NULL DEFAULT false);
CREATE TEMP TABLE journal(id bigint GENERATED ALWAYS AS IDENTITY, source text UNIQUE, debit numeric, credit numeric, CHECK(debit=credit));
CREATE TEMP TABLE applied(marker text PRIMARY KEY);
CREATE FUNCTION pg_temp.branch_sync() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN UPDATE pg_temp.products SET branch=branch+NEW.delta WHERE id=NEW.product_id; RETURN NEW; END$$;
CREATE TRIGGER sync_branch AFTER INSERT ON moves FOR EACH ROW EXECUTE FUNCTION pg_temp.branch_sync();
CREATE FUNCTION pg_temp.guard_note() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF OLD.protected THEN RAISE EXCEPTION 'opening locked'; END IF; IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END$$;
CREATE TRIGGER guard_opening BEFORE UPDATE OR DELETE ON opening_note FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_note();
INSERT INTO products SELECT i,100,90 FROM generate_series(1,15)i;
INSERT INTO products SELECT i,100,100 FROM generate_series(101,158)i;
INSERT INTO sales SELECT i,10000,0 FROM generate_series(1,19)i;
INSERT INTO lines
SELECT i,(i-1)%19+1,i+100,1,1,CASE WHEN i<=5 OR i>9 THEN 0 ELSE 200 END,
 CASE WHEN i<=9 THEN (ARRAY[12,11,10,10,16,10,16,6,6])[i] ELSE 1 END,200
FROM generate_series(1,58)i;
UPDATE sales s SET hpp=(SELECT sum(l.qty*l.conv*l.cost) FROM lines l WHERE l.sale_id=s.id);
INSERT INTO opening_note SELECT i,5,0,false FROM generate_series(1,7)i;
CREATE FUNCTION pg_temp.apply_test(p_fail boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; dq numeric; dv numeric;
BEGIN
 INSERT INTO pg_temp.applied VALUES ('once');
 FOR r IN SELECT * FROM pg_temp.products WHERE id BETWEEN 1 AND 15 ORDER BY id LOOP
  dq:=r.master-r.branch; dv:=dq*100;
  INSERT INTO pg_temp.moves(product_id,delta,value,kind) VALUES(r.id,dq,dv,'awal');
  INSERT INTO pg_temp.journal(source,debit,credit) VALUES('opening:'||r.id,dv,dv);
 END LOOP;
 FOR r IN SELECT * FROM pg_temp.lines ORDER BY id LOOP
  dq:=-r.qty*(r.target_conv-r.conv); dv:=r.qty*(r.target_conv*r.target_cost-r.conv*r.cost);
  UPDATE pg_temp.products SET master=master+dq WHERE id=r.product_id;
  INSERT INTO pg_temp.moves(product_id,delta,value,kind) VALUES(r.product_id,dq,-dv,'jual');
  UPDATE pg_temp.lines SET conv=r.target_conv,cost=r.target_cost WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT s.id,s.hpp old_hpp,sum(l.qty*l.conv*l.cost) new_hpp FROM pg_temp.sales s JOIN pg_temp.lines l ON l.sale_id=s.id GROUP BY s.id,s.hpp LOOP
  UPDATE pg_temp.sales SET hpp=r.new_hpp WHERE id=r.id;
  INSERT INTO pg_temp.journal(source,debit,credit) VALUES('sale:'||r.id,r.new_hpp-r.old_hpp,r.new_hpp-r.old_hpp);
 END LOOP;
 FOR r IN SELECT * FROM pg_temp.opening_note LOOP
  UPDATE pg_temp.opening_note SET value=500,protected=true WHERE id=r.id;
  INSERT INTO pg_temp.journal(source,debit,credit) VALUES('note:'||r.id,500,500);
 END LOOP;
 INSERT INTO pg_temp.journal(source,debit,credit) VALUES('prior:1',300,300),('prior:2',300,300);
 IF p_fail THEN RAISE EXCEPTION 'injected failure'; END IF;
END $$;
DO $$ DECLARE rejected boolean:=false; BEGIN
 BEGIN PERFORM pg_temp.apply_test(true); EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'injected failure' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected OR EXISTS(SELECT 1 FROM applied) OR EXISTS(SELECT 1 FROM moves) OR EXISTS(SELECT 1 FROM journal) THEN RAISE EXCEPTION 'rollback failed'; END IF;
END $$;
SELECT pg_temp.apply_test(false);
DO $$ DECLARE rejected boolean:=false; BEGIN
 IF (SELECT count(*) FROM lines)<>58 OR (SELECT count(*) FROM sales)<>19 OR (SELECT count(*) FROM journal)<>43 THEN RAISE EXCEPTION 'count mismatch'; END IF;
 IF (SELECT sum(delta) FROM moves WHERE kind='jual')<>-88 THEN RAISE EXCEPTION 'quantity mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM products WHERE master<>branch) OR EXISTS(SELECT 1 FROM products WHERE id BETWEEN 1 AND 15 AND master<>100) THEN RAISE EXCEPTION 'stock mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM sales WHERE paid<>10000) OR (SELECT sum(qty) FROM opening_note)<>35 THEN RAISE EXCEPTION 'payment/quantity changed'; END IF;
 IF EXISTS(SELECT 1 FROM sales s WHERE hpp<>(SELECT sum(l.qty*l.conv*l.cost) FROM lines l WHERE l.sale_id=s.id)) THEN RAISE EXCEPTION 'hpp mismatch'; END IF;
 BEGIN PERFORM pg_temp.apply_test(false); EXCEPTION WHEN unique_violation THEN rejected:=true; END;
 IF NOT rejected OR (SELECT count(*) FROM journal)<>43 THEN RAISE EXCEPTION 'duplicate not blocked'; END IF;
 rejected:=false;
 BEGIN DELETE FROM opening_note WHERE id=1; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'opening locked' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected OR (SELECT count(*) FROM opening_note)<>7 THEN RAISE EXCEPTION 'opening guard failed'; END IF;
END $$;
SELECT 'PASS: synthetic smoke test only' AS result;
ROLLBACK;
