# Pruebas reales en Supabase (después de ejecutar los SQL)

Completan lo que no se puede reproducir en local: Supabase Auth, la API (PostgREST), dos sesiones
simultáneas y Storage. Se usan **solo** las cuatro cuentas ficticias `@portal360.example`.

Los archivos están en `supabase/remoto/`:

| Archivo | Dónde se usa | Qué hace |
|---|---|---|
| `1_respaldo.sql` | SQL Editor, **antes** | Copia las 52 tablas al esquema `respaldo_pruebas` (no expuesto en la API). Solo lee los datos de la aplicación. |
| `pruebas-reales.mjs` | Terminal | 95 comprobaciones en 9 grupos. Pide las contraseñas sin mostrarlas y guarda el resultado sin secretos. |
| `2_restaurar.sql` | SQL Editor, **después** | Devuelve todas las tablas al estado del respaldo y comprueba que quedaron idénticas. |
| `3_borrar_respaldo.sql` | SQL Editor, opcional | Borra solo la copia de respaldo. |

## Qué datos de demostración cambian

| Prueba | Cambio | Cómo se deshace |
|---|---|---|
| 6. Separación de funciones | El bono «En revisión» de Andrés pasa a «Aprobado» | `2_restaurar.sql` |
| 7. Concurrencia | Luis crea una solicitud de vacaciones de 1 día (dentro de unas 10 semanas), se aprueba y su saldo baja 1 día; el bono «Aprobado» de Mariana pasa a «Pago registrado» | `2_restaurar.sql` |
| Historial y auditoría | Se agregan los eventos de esas operaciones | `2_restaurar.sql` |
| 8. Storage | Un PDF ficticio de 60 bytes en `soportes-permisos/{id de Luis}/prueba-real-….pdf` | Borrarlo desde el panel (paso 6) |

Los intentos que deben fallar (cambiar roles, borrar la auditoría, subir archivos grandes, etc.) no cambian
nada; el script comprueba después que los roles y el saldo siguen iguales.

## Paso a paso

### 1. Crear el respaldo
Supabase → **SQL Editor** → *New query* → pega `supabase/remoto/1_respaldo.sql` → *Run*.
Debe mostrar 52 filas (una por tabla). Si dice «Ya existe un respaldo», no crees otro: restaura o bórralo primero.

### 2. Configurar las variables de entorno
1. En Supabase → **Project Settings → API Keys** (o el botón **Connect**), copia:
   - la **Project URL** (`https://xxxx.supabase.co`), y
   - la clave **publishable** (`sb_publishable_…`) o, en la pestaña *Legacy*, la clave **anon**.

   Las dos son públicas: la aplicación web las usa en el navegador. **Nunca** copies la `secret` ni la
   `service_role`; el script se niega a usarlas.
2. Abre la app **Terminal** y entra en la carpeta del proyecto:
   ```bash
   cd ~/Desktop/Portal360
   ```
3. Define las dos variables (solo existen en esa ventana de Terminal):
   ```bash
   export SUPABASE_URL="https://xxxx.supabase.co"
   export SUPABASE_ANON_KEY="sb_publishable_xxxx"
   ```
4. Las **contraseñas no se ponen en variables**: el script las pide una a una y no se ven al escribir.
   No quedan en el historial de la Terminal, en archivos ni en GitHub.

### 3. Ejecutar las pruebas
```bash
node supabase/remoto/pruebas-reales.mjs
```
Escribe `SI` para confirmar que hiciste el respaldo y, luego, las cuatro contraseñas. Cada línea dice
`OK` o `FALLA` con la respuesta real del servidor. Al final se guarda el informe en
`respaldos/pruebas-reales/resultado-<fecha>.txt` (carpeta que no se sube a GitHub; sin contraseñas,
tokens ni la dirección del proyecto).

Si una contraseña es incorrecta, el script se detiene **antes** de cambiar ningún dato; vuelve a ejecutarlo.

### 4. Cerrar las variables
```bash
unset SUPABASE_URL SUPABASE_ANON_KEY
```
(o cierra la ventana de Terminal).

### 5. Restaurar los datos
SQL Editor → pega `supabase/remoto/2_restaurar.sql` → *Run*. Supabase avisará de «operaciones
destructivas» porque contiene `delete`: solo borra filas que **no** existían en el respaldo, y todo ocurre
en una transacción que se deshace si alguna tabla no queda idéntica.

Resultado esperado: 52 filas «Igual al respaldo» y, al final, una fila por cada archivo de prueba.

### 6. Borrar el archivo de prueba
Supabase → **Storage** → `soportes-permisos` → carpeta con el id de Luis → marca `prueba-real-….pdf`
→ *Delete*. (Storage no permite borrar archivos con SQL; el panel sí puede.)

### 7. Verificar
Ejecuta `09_verificacion.sql` (solo lectura): las 15 filas deben seguir en «OK».
Si todo está bien, puedes ejecutar `3_borrar_respaldo.sql` (borra solo la copia).

Para repetir las pruebas, vuelve al paso 1.

## Qué se comprueba

| Grupo | Comprobaciones |
|---|---|
| 1. Autenticación | Las 4 cuentas entran; contraseña incorrecta rechazada; registro público desactivado; cada cuenta unida a su ficha con su rol |
| 2. API | RR. HH. lee las 12 fichas; el directorio no expone datos privados; el esquema `privado` no está publicado; un token alterado no entra |
| 3. Roles | Qué ve cada rol; trabajador y supervisor no aprueban ni pagan; nadie registra montos desde el navegador; auditoría e historial imborrables |
| 4. Salarios y documentos médicos | Titular y RR. HH. sí; el supervisor no ve salarios, montos, ajustes ni soportes |
| 5. Roles sin autorización | Editar la ficha, usar `cambiar_rol`, crear fichas: todo rechazado y nada cambia |
| 6. Separación de funciones | Quien calculó y revisó no aprueba; otra persona de RR. HH. sí; doble aprobación simultánea → una |
| 7. Concurrencia | Doble envío simultáneo → una solicitud; doble aprobación simultánea → el saldo baja una vez; doble pago simultáneo → un pago |
| 8. Storage | Subida propia sí; carpeta ajena, más de 5 MB, `.txt` y `.exe` no; sin reemplazo ni borrado; enlaces firmados solo para titular y RR. HH.; sin enlaces públicos; enlace alterado inválido |
| 9. Acceso anónimo | Sin sesión: ninguna tabla, operación, enlace, subida ni listado |

## Si algo falla

- **Una comprobación con FALLA**: no se corrige nada en remoto. Comparte el archivo de resultado; se analiza
  y, si hace falta, se corrige en `desarrollo` y se prueba en local antes de tocar Supabase.
- **El script se interrumpe a medias**: ejecuta igualmente `2_restaurar.sql` (restaura lo que haya cambiado).
- **`2_restaurar.sql` muestra un error**: no cambió nada (es una transacción). Comparte el mensaje.
- **1.6 falla (registro público activo)**: desactívalo en *Authentication → Sign In / Providers* y borra la
  cuenta `registro-…@portal360.example` que indica el script en *Authentication → Users*.
