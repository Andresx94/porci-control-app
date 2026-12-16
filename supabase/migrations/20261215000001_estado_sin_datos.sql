-- PorciControl: nuevo estado de ciclo 'sin_datos' (ciclo cerrado cuyo resultado no se conoce:
-- no se sabe si parió o no preñó; se usa en ciclos importados). Postgres estándar.
-- El check inline de 20261127000001_esquema.sql se llama, por defecto, ciclos_estado_ciclo_check.

alter table ciclos drop constraint if exists ciclos_estado_ciclo_check;

alter table ciclos
  add constraint ciclos_estado_ciclo_check
  check (estado_ciclo in ('cruce','gestacion','parto','lactancia','finalizado','fallido','sin_datos'));
