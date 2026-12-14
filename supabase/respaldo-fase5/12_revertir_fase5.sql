-- Portal360 · Reversión de la migración 12 (fase 5). Úsala SOLO si necesitas deshacer la fase 5 en Supabase.
-- Qué hace: elimina las 5 funciones nuevas y sus 2 auxiliares, y devuelve privado.aplicar_borrador a la versión
-- de 04_operaciones.sql (sin archivos de evidencia por indicador). NO borra datos: las rutas de archivo ya
-- guardadas en calificaciones se conservan, y los esquemas respaldo_pruebas y respaldo_fase4 no se tocan.
-- Después de revertir, el modo autenticado vuelve a mostrar errores en Configuración, plantillas, matrices,
-- planes y reasignación de evaluador hasta que se ejecute de nuevo 12_fase5_integracion.sql.
begin;

drop function if exists public.guardar_configuracion(jsonb);
drop function if exists public.guardar_plantilla_induccion(uuid, jsonb);
drop function if exists public.guardar_matriz(uuid, jsonb);
drop function if exists public.guardar_plan_bono(uuid, jsonb);
drop function if exists public.reasignar_evaluador(uuid);
drop function if exists privado.departamento_por_nombre(text);
drop function if exists privado.cargo_por_nombre(text, smallint);

-- Versión original (04_operaciones.sql).
create or replace function privado.aplicar_borrador(p_evaluacion uuid, p_calificaciones jsonb, p_fortalezas text, p_mejoras text, p_observaciones text) returns public.evaluaciones
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.exigir_sesion();
  ev public.evaluaciones;
  v_claves text[];
  c jsonb;
begin
  select * into ev from public.evaluaciones where id = p_evaluacion for update;
  if not found then raise exception 'La evaluación no existe.' using errcode = 'P0002'; end if;
  if ev.empleado_id = v_yo then raise exception 'Nadie puede evaluarse a sí mismo.' using errcode = '42501'; end if;
  -- Solo evalúa el supervisor asignado y solo mientras siga siendo el supervisor directo.
  if ev.evaluador_id <> v_yo or (select supervisor_id from public.empleados where id = ev.empleado_id) is distinct from v_yo then
    raise exception 'Solo el supervisor directo asignado puede evaluar a esta persona.' using errcode = '42501';
  end if;
  if (select estado from public.ciclos where id = ev.ciclo_id) <> 'Abierto' then raise exception 'El ciclo está cerrado.' using errcode = '23514'; end if;
  if ev.estado not in ('Pendiente', 'En progreso', 'Devuelta') then raise exception 'La evaluación ya fue enviada.' using errcode = '23514'; end if;
  select array_agg(x ->> 'id') into v_claves from jsonb_array_elements((select matriz_copia from public.evaluacion_contenido where evaluacion_id = ev.id) -> 'indicadores') x;
  delete from public.calificaciones where evaluacion_id = ev.id;
  for c in select * from jsonb_array_elements(coalesce(p_calificaciones, '[]'::jsonb)) loop
    if not (c ->> 'indicadorId') = any (v_claves) then raise exception 'Hay calificaciones de indicadores que no pertenecen a la matriz.' using errcode = '22023'; end if;
    insert into public.calificaciones (evaluacion_id, indicador_clave, nota, alcanzado, comentario)
    values (ev.id, c ->> 'indicadorId', (c ->> 'nota')::smallint, (c ->> 'alcanzado')::numeric, coalesce(trim(c ->> 'comentario'), ''));
  end loop;
  update public.evaluacion_contenido set fortalezas = trim(coalesce(p_fortalezas, '')), mejoras = trim(coalesce(p_mejoras, '')),
    observaciones = trim(coalesce(p_observaciones, '')) where evaluacion_id = ev.id;
  return ev;
exception when unique_violation then raise exception 'Un indicador solo puede calificarse una vez.' using errcode = '23505';
end $$;

commit;
