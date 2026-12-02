-- =====================================================================
-- Portal360 | Pruebas reales, paso 4 (opcional): borrar el respaldo
-- Ejecutar SOLO cuando `2_restaurar.sql` haya terminado con todas las tablas «Igual al respaldo».
-- Borra únicamente el esquema `respaldo_pruebas` (las copias). No toca los datos de la aplicación.
-- =====================================================================
drop schema if exists respaldo_pruebas cascade;

select 'Respaldo de pruebas eliminado. Los datos de la aplicación no cambiaron.' as resultado;
