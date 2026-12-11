# Respaldo antes de la fase 4, y cómo volver atrás

Hazlo **justo antes** de ejecutar `supabase/10_fase4_acceso.sql` (paso 1 de [fase4-configuracion.md](fase4-configuracion.md)).
Nada de esto se ha ejecutado todavía en Supabase. Todo se probó en local con datos ficticios.

- **El respaldo anterior no se toca.** El de las pruebas reales vive en el esquema `respaldo_pruebas`.
  Este usa otro esquema, `respaldo_fase4`. Ningún archivo de esta carpeta borra ninguno de los dos.
- **No se piden contraseñas.** Los pasos obligatorios se hacen en el SQL Editor del panel. El paso
  opcional B te pedirá la contraseña de la base en tu Terminal: la escribes tú y no se guarda.

Archivos, en `supabase/respaldo-fase4/`:

| Archivo | Cuándo | Qué hace |
|---|---|---|
| `1_respaldo.sql` | **Antes** de la migración 10 (obligatorio) | Copia las 52 tablas y una fotografía de la estructura al esquema `respaldo_fase4`. Solo lee. |
| `2_revertir.sql` | Solo si decides deshacer la fase 4 | Devuelve la estructura a la fase 3 y comprueba que queda **idéntica** a la fotografía. |
| `3_restaurar_datos.sql` | Solo si también quieres devolver los datos | Devuelve los datos de las 52 tablas al momento del respaldo. Funciona con la estructura de la fase 3 **o** la de la fase 4. |

Los tres scripts se ejecutan como una sola transacción: si algo falla, no cambia nada.

---

## A. Respaldo en la base (obligatorio)

1. Supabase → **SQL Editor** → **New query**.
2. Pega todo `supabase/respaldo-fase4/1_respaldo.sql` → **Run**.
3. Debe mostrar 52 filas (una por tabla, con su número de filas) y una fila «Estructura | objetos guardados».
   - «Ya existe un respaldo de la fase 4»: ya lo hiciste. **No** crees otro.
   - «La migración 10 ya está aplicada»: el respaldo debía ser antes. Avísame antes de seguir.
4. Haz una captura del resultado **solo para ti**, sin subirla a GitHub. Las capturas `Screenshot*.png`
   ya están excluidas en `.gitignore`.

Qué guarda:
- **Datos:** las 52 tablas de Portal360, tal como están.
- **Estructura:** funciones (con sus permisos), políticas RLS (también las de Storage), triggers,
  columnas, restricciones, índices, tipos y permisos de las tablas.
- **Referencia de Auth:** id, correo y fechas de cada cuenta, sin contraseñas. Sirve para comprobar
  vínculos, no para restaurar Auth.

El esquema `respaldo_fase4` no está expuesto en la API y `anon` y `authenticated` no tienen permisos sobre él.

## B. Copia en tu computadora (opcional, recomendable)

Es una segunda copia fuera de Supabase. Necesita el cliente de PostgreSQL, que se instala una sola vez:

```bash
brew install libpq
```

En Supabase, botón **Connect** → *Session pooler* → copia la cadena de conexión. Empieza por
`postgresql://postgres.` y **no** pegues la contraseña en ella. Después, desde la carpeta del proyecto:

```bash
cd ~/Desktop/Portal360 && mkdir -p respaldos/fase4
```

```bash
/opt/homebrew/opt/libpq/bin/pg_dump --schema=public --schema=privado --file=respaldos/fase4/portal360-antes-fase4.sql "PEGA_AQUI_LA_CADENA_SIN_CONTRASEÑA"
```

- Te pedirá la contraseña de la base. La escribes tú: no se ve al escribir y no queda guardada.
- La carpeta `respaldos/` está en `.gitignore`, así que no se sube a GitHub.
- No incluye el esquema `auth`, que gestiona Supabase.
- Si dice que la versión del servidor es más nueva, ejecuta `brew upgrade libpq` y repite.

Supabase también hace copias automáticas, según tu plan. En el plan gratuito puede que no se puedan
descargar; revisa *Database → Backups*. Por eso la copia A es la principal.

---

## Volver atrás (solo si hace falta)

| Situación | Qué hacer |
|---|---|
| La migración 10 dio error | Nada: es una sola transacción y no se aplicó nada. Comparte el mensaje. |
| `11_verificacion_fase4.sql` muestra «REVISAR» | No reviertas todavía. Comparte el resultado: casi siempre se corrige sin volver atrás. |
| Decides deshacer la fase 4 | Pasos 1 a 4. |
| Solo quieres devolver los datos (por ejemplo, tras probar) y seguir en la fase 4 | Solo el paso 3. |

1. **Apaga lo que usa la fase 4.** En Netlify, despublica el sitio autenticado o quítale las variables
   `VITE_`. La demostración no se toca. Después, en la Terminal:
   ```bash
   supabase functions delete gestionar-acceso
   ```
2. **Estructura:** SQL Editor → pega `2_revertir.sql` → **Run**. Supabase avisará de «operaciones
   destructivas»: solo quitan lo que creó la migración 10. El resultado debe decir «Estructura idéntica
   a la del respaldo».
   - Las invitaciones y los cambios de acceso se guardan en `respaldo_fase4.revertido_*`: no se pierde el historial.
   - **Seguridad:** en la fase 3 no existe el «acceso desactivado». Quien lo tenía desactivado pasa a
     **ficha inactiva**, así que sigue sin poder entrar. El resultado lo lista.
3. **Datos (opcional):** pega `3_restaurar_datos.sql` → **Run**. Cada tabla debe decir «Igual al respaldo».
   - Borra las filas creadas después del respaldo (fichas de prueba, eventos…) y devuelve las modificadas.
   - Si sigues en la fase 4, conserva el estado de acceso actual de cada ficha y la separación estricta
     obligatoria.
   - Se niega a terminar si no quedara ninguna persona de RR. HH. que pueda entrar.
4. **Cuentas de Auth:** las cuentas creadas por invitación durante la fase 4 siguen en
   *Authentication → Users*. Si borraste sus fichas en el paso 3, quedan sin ficha y Portal360 no las
   deja entrar. Puedes borrarlas desde ese panel; solo son las de prueba con tu correo.

Después de volver atrás, puedes aplicar la migración 10 otra vez: el respaldo y la reversión no lo impiden.

## Cómo se probó (solo en local, con datos ficticios)

- `npm run test:sql` (`supabase/pruebas/respaldo-fase4.prueba.ts`):
  - El respaldo no toca `respaldo_pruebas` y no se puede repetir ni hacer después de la migración.
  - Revertir deja la estructura idéntica a la fase 3, y restaurar deja los datos idénticos a los del
    principio, comparados tabla por tabla.
  - La migración 10 se puede volver a aplicar con la verificación 18/18 OK.
  - Si algo no coincide, la reversión no cambia nada.
- El mismo ciclo (respaldo → 10 → 11 → revertir → restaurar → 10 → 11) se repitió en un PostgreSQL 17
  real, local y temporal, con el mismo resultado.
