# Fase 5: conectar los módulos con Supabase

En la fase 5 todos los módulos del modo autenticado guardan y leen sus datos en Supabase. La demostración
pública no cambia: sigue funcionando con datos ficticios locales y sin conexión.

Solo hay **tres pasos manuales**. Ninguno pide contraseñas en la terminal, y ninguno contrata servicios ni envía correos.

## Qué se conectó

| Módulo | Cómo se guarda |
| --- | --- |
| Empleados | Funciones de la fase 4 (`crear_empleado`, `actualizar_empleado`, `cambiar_rol`). |
| Permisos y solicitudes | `crear_solicitud`, `planificar_vacaciones`, `resolver_solicitud`. |
| Vacaciones y cálculo vacacional | Postergaciones, condiciones, salarios y conciliación con sus funciones. La **estimación revisada** la calcula el servidor (Edge Function `motor-calculo`). |
| Calendario | Lectura con `ausencias_visibles` (sin el motivo de otras personas). |
| Documentos y soportes | El archivo se sube a un bucket **privado** y se registra con `registrar_soporte` y `revisar_soporte`. El botón «Ver» abre un enlace temporal de 1 minuto. |
| Inducción gamificada | Plantillas (`guardar_plantilla_induccion`), asignación, entregas con evidencia, conformidad del supervisor, validación y extensiones. |
| Evaluaciones de desempeño | Matrices (`guardar_matriz` y `activar_matriz`), objetivos, avances, evidencias, ciclos, evaluaciones con evidencia por indicador, revisión, cierre y observaciones. |
| Bonos y reconocimientos | Planes (`guardar_plan_bono` y `activar_plan`), tasa BCV con fuente, verificaciones, flujo de aprobación y pago, reconocimientos con documento. El **monto definitivo** lo calcula el servidor (`motor-calculo`). |
| Incidencias | `registrar_incidencia`. |
| Dashboard e indicadores | Se calculan con los mismos datos leídos de Supabase, filtrados por rol. |
| Configuración, historial y auditoría | `guardar_configuracion` (todo o nada). El historial se lee de `historial_eventos`. |

Las reglas de seguridad no cambiaron:

- RLS sigue activo en todas las tablas.
- Los roles salen de la base.
- Nadie aprueba ni calcula lo suyo.
- Los archivos solo los ven las personas autorizadas.
- No se usa `service_role` en el navegador.

## Paso 1. Ejecutar la migración 12 y su verificación (necesita tu autorización)

La migración 12 **no borra ni modifica datos**: solo añade 5 funciones y mejora una interna.

1. Entra en Supabase, abre tu proyecto y ve a **SQL Editor → New query**.
2. Abre en tu computadora `supabase/12_fase5_integracion.sql`, copia **todo** su contenido, pégalo y pulsa **Run**.
   Debe terminar sin errores («Success. No rows returned»).
3. Abre otra consulta nueva con `supabase/13_verificacion_fase5.sql`, pégala y pulsa **Run**.
   Deben salir **8 filas, todas con «OK»**.

No vuelvas a ejecutar los archivos 01 al 11.

Si ejecutas la 12 dos veces, la segunda se detiene sola con el mensaje «La migración 12 ya está instalada» y no cambia nada.

**Para deshacer la fase 5** (solo si hiciera falta), ejecuta `supabase/respaldo-fase5/12_revertir_fase5.sql` en el SQL Editor.
Ese archivo no borra datos ni toca los esquemas `respaldo_pruebas` y `respaldo_fase4`.

## Paso 2. Publicar la Edge Function `motor-calculo` (necesita tu autorización)

Es igual que en la fase 4: la herramienta de Supabase ya está instalada y el proyecto ya está vinculado.
Los secretos (`PORTAL360_ORIGENES`) son los mismos y ya están configurados.

```bash
cd ~/Desktop/Portal360
```

```bash
supabase functions deploy motor-calculo
```

Si la terminal dice que no hay sesión o que el proyecto no está vinculado, repite `supabase login` y
`supabase link --project-ref TU_REFERENCIA_DEL_PROYECTO` como en el paso 4 de `docs/fase4-configuracion.md`.

`motor.generado.js` se genera a partir del código con pruebas (`npm run motor`). No lo edites a mano.

## Paso 3. Subir los cambios a GitHub (necesita tu autorización)

Abre **GitHub Desktop**, comprueba que la rama sea **desarrollo** y pulsa **Push origin**.
Netlify vuelve a compilar los dos sitios automáticamente (la demostración y el autenticado). El comando de compilación no cambió.

## Prueba rápida después de publicar (con datos ficticios)

1. Entra en el sitio autenticado como trabajador (Luis) y crea un permiso. Cierra sesión, vuelve a entrar: el permiso sigue ahí.
2. Entra como supervisor (José) y apruébalo. Luis lo ve aprobado.
3. Si es un permiso que exige soporte, Luis sube un PDF ficticio y RR. HH. pulsa «Ver» para abrirlo.
4. Como RR. HH. (Valeria), registra una tasa BCV de prueba **indicando que es ficticia** y calcula un bono de un período cerrado.

No uses datos reales de personas, salarios reales ni tasas BCV reales.

## Si algo falla

| Mensaje | Causa probable | Qué hacer |
| --- | --- | --- |
| «No se pudo completar la acción» al guardar la configuración, una plantilla, una matriz o un plan | Falta la migración 12 | Paso 1. |
| «No se pudo contactar el motor de cálculo (Edge Function motor-calculo)» | La función no está publicada | Paso 2. |
| «Origen no permitido» | `PORTAL360_ORIGENES` no coincide con la dirección del sitio | Revisa el secreto (fase 4, paso 4). |
| «No se pudo subir el archivo» | El archivo no es PDF, JPG o PNG, o pesa más de 5 MB | Usa otro archivo. |
| «Faltan datos para …: falta el salario normal de …» | La ley exige el salario del mes para el cálculo definitivo | RR. HH. registra el salario (ficticio) en Compensación. |
