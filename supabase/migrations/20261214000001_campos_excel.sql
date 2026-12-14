-- PorciControl: campos para importar el Excel antiguo (Postgres estándar).
-- Todo opcional. traspasos y tratamientos son jsonb con default NULL (nunca '[]').

alter table madres
  add column raza text,
  add column color text,
  add column procedencia text,
  add column numero_tetas int check (numero_tetas is null or numero_tetas >= 0),
  add column linea_abuela boolean,
  add column peso_descarte numeric(6,2) check (peso_descarte is null or peso_descarte >= 0),
  add column destino_descarte text;

alter table ciclos
  add column ballicos int check (ballicos is null or ballicos >= 0),
  add column sala text,
  add column jaula text,
  add column causa_bajas text,
  add column traspasos jsonb,
  add column tratamientos jsonb;

-- Igual que en 20261128000001_trabajadores.sql, con UN cambio en la rama de ciclos UPDATE:
-- en 'traspasos' y 'tratamientos' el operario puede AGREGAR elementos, no quitar ni cambiar los existentes.
create or replace function restringir_operario() returns trigger
language plpgsql as $$
declare
  v_old    jsonb;
  v_new    jsonb;
  v_clave  text;
  v_libres constant text[] := array['estado_ciclo', 'actualizado_en', 'actualizado_por', 'creado_en'];
begin
  if usuario_actual() is null or es_dueno(new.granja_id) then
    return new;
  end if;

  if tg_table_name = 'madres' then
    if tg_op = 'INSERT' then
      if exists (select 1 from madres where id = new.id) then
        return new;  -- upsert sobre una madre existente: decide el trigger de UPDATE
      end if;
      raise exception 'Solo el dueño puede registrar madres';
    end if;

    -- UPDATE: solo cambia `estado` (y lo que pone el servidor), nunca a/desde 'descartada'.
    v_old := to_jsonb(old) - array['estado', 'actualizado_en', 'actualizado_por', 'creado_en'];
    v_new := to_jsonb(new) - array['estado', 'actualizado_en', 'actualizado_por', 'creado_en'];
    if v_old is distinct from v_new then
      raise exception 'El trabajador solo puede cambiar el estado de la madre';
    end if;
    if new.estado is distinct from old.estado
       and (new.estado = 'descartada' or old.estado = 'descartada') then
      raise exception 'El trabajador no puede descartar ni reactivar madres';
    end if;
    return new;

  elsif tg_table_name = 'ciclos' then
    if tg_op = 'INSERT' then
      if exists (select 1 from ciclos where id = new.id) then
        return new;  -- upsert sobre un ciclo existente: decide el trigger de UPDATE
      end if;
      if new.borrado_en is not null then
        raise exception 'Solo el dueño puede borrar o restaurar';
      end if;
      return new;
    end if;

    -- UPDATE: cada dato que cambia debe estar vacío (null) antes.
    if new.borrado_en is distinct from old.borrado_en then
      raise exception 'Solo el dueño puede borrar o restaurar';
    end if;
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    for v_clave in select jsonb_object_keys(v_new) loop
      continue when v_clave = any (v_libres);
      if (v_old -> v_clave) is distinct from (v_new -> v_clave)
         and (v_old -> v_clave) <> 'null'::jsonb then
        -- traspasos y tratamientos: solo se puede ampliar (los existentes quedan intactos).
        if v_clave in ('traspasos', 'tratamientos')
           and jsonb_typeof(v_old -> v_clave) = 'array'
           and jsonb_typeof(v_new -> v_clave) = 'array'
           and (v_new -> v_clave) @> (v_old -> v_clave)
           and jsonb_array_length(v_new -> v_clave) >= jsonb_array_length(v_old -> v_clave) then
          continue;
        end if;
        raise exception 'El trabajador solo puede llenar datos vacíos';
      end if;
    end loop;
    return new;
  end if;

  return new;
end $$;
