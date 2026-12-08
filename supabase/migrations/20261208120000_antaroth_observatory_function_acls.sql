-- Correção das ACLs após as duas migrações do Observatório.
-- No projeto oficial o ajuste equivalente já foi executado no vínculo da mestra.
-- Reproduz o estado efetivo sem criar vínculos nem mudar funções ou dados.
begin;
set local search_path = pg_catalog;

DO $repair$
DECLARE
  executor name := session_user;
  owners text[] := ARRAY['antaroth_observatory_reader','antaroth_comms_agent'];
  signatures text[] := ARRAY[
    'antaroth_private.observatory_sheets()',
    'antaroth_private.comms_audience()', 'antaroth_private.comms_history()',
    'antaroth_private.comms_inbox(text)', 'antaroth_private.comms_pin(uuid,boolean)',
    'antaroth_private.comms_read(text,uuid)', 'antaroth_private.comms_send(uuid,text,text,text,text[])'
  ];
  target_owner text;
  item text;
  existing oid;
  affected oid[];
  pending text[] := ARRAY[]::text[];
  original_memberships jsonb;
  final_memberships jsonb;
  original_definitions jsonb;
  final_definitions jsonb;
  needed_set boolean;
BEGIN
  IF current_user<>executor THEN
    RAISE EXCEPTION 'A conexão deve iniciar com o papel executor.';
  END IF;
  -- Aceite somente o estado já corrigido ou a ACL padrão observada.
  FOR i IN 1..cardinality(signatures) LOOP
    item:=signatures[i];
    target_owner:=owners[CASE WHEN i=1 THEN 1 ELSE 2 END];
    existing:=to_regprocedure(item);
    IF existing IS NULL OR NOT EXISTS (
      SELECT FROM pg_proc p WHERE p.oid=existing AND p.prokind='f'
        AND pg_get_userbyid(p.proowner)=target_owner
        AND p.prosecdef AND p.proconfig=ARRAY['search_path=""']
    ) THEN
      RAISE EXCEPTION 'Proprietário ou configuração divergente em %.', item;
    END IF;

    IF NOT EXISTS (
        SELECT FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE p.oid=existing AND a.grantee=0 AND a.privilege_type='EXECUTE'
    ) THEN
      IF NOT EXISTS (
        SELECT FROM pg_proc p, LATERAL aclexplode(p.proacl) a
        WHERE p.oid=existing AND a.grantor=p.proowner AND a.grantee='authenticated'::regrole
          AND a.privilege_type='EXECUTE' AND NOT a.is_grantable
      ) THEN
        RAISE EXCEPTION 'ACL esperada para authenticated ausente em %.', item;
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT FROM pg_proc p WHERE p.oid=existing AND
          (SELECT count(*) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a)=2
          AND NOT EXISTS (
            SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
            WHERE a.grantor<>p.proowner OR a.grantee NOT IN (0,p.proowner)
                OR a.privilege_type<>'EXECUTE' OR a.is_grantable
          )
      ) THEN
        RAISE EXCEPTION 'ACL fora do padrão que pode ser corrigido em %.', item;
      END IF;
      pending:=array_append(pending,item);
    END IF;
    affected:=array_append(affected,existing);
  END LOOP;
  SELECT jsonb_object_agg(p.oid::text,pg_get_functiondef(p.oid)) INTO original_definitions
  FROM pg_proc p WHERE p.oid=ANY(affected);
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.oid),'[]') INTO original_memberships
  FROM pg_auth_members a WHERE a.roleid IN (SELECT oid FROM pg_roles WHERE rolname=ANY(owners));

  FOREACH target_owner IN ARRAY owners LOOP
    IF NOT EXISTS (
      SELECT FROM pg_proc p
      WHERE p.oid=ANY(affected) AND p.proowner=target_owner::regrole
        AND EXISTS (SELECT FROM unnest(pending) st WHERE to_regprocedure(st)=p.oid)
    ) THEN
      CONTINUE;
    END IF;
    needed_set:=NOT pg_has_role(executor,target_owner,'SET');
    IF needed_set THEN
      -- Use somente a autoridade administrativa que o executor já possui.
      -- A concessão, sem herança, é removida dentro da mesma transação.
      IF EXISTS (
        SELECT FROM pg_auth_members a WHERE a.roleid=target_owner::regrole
          AND a.member=executor::regrole AND a.grantor=executor::regrole
      ) THEN
        RAISE EXCEPTION 'O acesso temporário substituiria uma associação existente para %.', target_owner;
      END IF;
      EXECUTE format('GRANT %I TO %I WITH INHERIT FALSE, SET TRUE, ADMIN FALSE GRANTED BY %I',
                     target_owner,executor,executor);
      IF NOT pg_has_role(executor,target_owner,'SET') THEN
        RAISE EXCEPTION 'O executor não pode assumir % com sua autorização atual.', target_owner;
      END IF;
    END IF;
    EXECUTE format('SET LOCAL ROLE %I',target_owner);
    FOR i IN 1..cardinality(signatures) LOOP
      IF target_owner=owners[CASE WHEN i=1 THEN 1 ELSE 2 END] AND signatures[i]=ANY(pending) THEN
        item:=signatures[i];
        EXECUTE 'REVOKE EXECUTE ON FUNCTION '||item||' FROM PUBLIC, anon, service_role';
        EXECUTE 'GRANT EXECUTE ON FUNCTION '||item||' TO authenticated';
      END IF;
    END LOOP;
    RESET ROLE;
    IF needed_set THEN
      EXECUTE format('REVOKE %I FROM %I GRANTED BY %I',target_owner,executor,executor);
    END IF;
  END LOOP;

  SELECT jsonb_object_agg(p.oid::text,pg_get_functiondef(p.oid)) INTO final_definitions
  FROM pg_proc p WHERE p.oid=ANY(affected);
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.oid),'[]') INTO final_memberships
  FROM pg_auth_members a WHERE a.roleid IN (SELECT oid FROM pg_roles WHERE rolname=ANY(owners));
  IF final_memberships IS DISTINCT FROM original_memberships
     OR final_definitions IS DISTINCT FROM original_definitions THEN
    RAISE EXCEPTION 'Definições ou associações de papéis mudaram; desfazendo a operação.';
  END IF;
  FOR existing IN SELECT unnest(affected) LOOP
    IF NOT has_function_privilege('authenticated',existing,'EXECUTE')
       OR has_function_privilege('authenticated',existing,'EXECUTE WITH GRANT OPTION')
       OR has_function_privilege('anon',existing,'EXECUTE')
       OR has_function_privilege('service_role',existing,'EXECUTE')
       OR EXISTS (
           SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
           WHERE p.oid=existing AND (a.grantor<>p.proowner OR a.grantee NOT IN (p.proowner,'authenticated'::regrole))
       )
       OR EXISTS (
         SELECT FROM pg_proc p
         WHERE p.oid=existing AND (
           has_function_privilege('antaroth_observatory_reader',existing,'EXECUTE')
             IS DISTINCT FROM (p.proowner='antaroth_observatory_reader'::regrole)
           OR has_function_privilege('antaroth_comms_agent',existing,'EXECUTE')
             IS DISTINCT FROM (p.proowner='antaroth_comms_agent'::regrole)
         )
       )
    THEN
      RAISE EXCEPTION 'ACL final divergente em %.', existing::regprocedure;
    END IF;
  END LOOP;
END
$repair$;

commit;
