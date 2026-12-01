-- =====================================================================
-- Portal360 | 08 de 09: vincular las cuentas de acceso de demostración
-- Ejecutar después de 07_datos_demo.sql y DESPUÉS de crear las cuentas en
-- Supabase → Authentication → Users → «Add user» (marcar «Auto Confirm User»).
--
-- Este archivo NO crea usuarios ni contraseñas: las cuentas se crean a mano en el
-- panel, con contraseñas que solo conoce quien las crea (nunca se guardan en GitHub).
--
-- Correos ficticios (dominio reservado .example, no recibe correo real):
--   luis.fernandez@portal360.example  → Trabajador
--   jose.paredes@portal360.example    → Supervisor
--   valeria.rojas@portal360.example   → Recursos Humanos
--   martin.salazar@portal360.example  → Segunda cuenta de Recursos Humanos
--
-- El rol NO lo decide la cuenta: lo define la ficha del empleado (07_datos_demo.sql).
-- Las cuentas creadas después de este paso se vinculan solas por correo (trigger de 03).
-- =====================================================================
begin;

update public.empleados e set auth_user_id = u.id
from auth.users u
where lower(u.email) = e.correo
  and e.auth_user_id is null
  and e.correo in ('luis.fernandez@portal360.example', 'jose.paredes@portal360.example',
                   'valeria.rojas@portal360.example', 'martin.salazar@portal360.example');

commit;

-- Resultado: las cuatro filas deben decir «Vinculada».
select e.nombre, e.correo, e.rol,
       case when e.auth_user_id is null then 'FALTA crear la cuenta en Authentication' else 'Vinculada' end as estado
from public.empleados e
where e.correo in ('luis.fernandez@portal360.example', 'jose.paredes@portal360.example',
                   'valeria.rojas@portal360.example', 'martin.salazar@portal360.example')
order by e.rol desc, e.nombre;
