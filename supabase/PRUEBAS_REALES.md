# Pruebas reales en Supabase (después de ejecutar los SQL)

Estas pruebas completan lo que no se puede reproducir en local: dos sesiones a la vez, Storage real,
Supabase Auth y la API. Se hacen **solo después** de la ejecución autorizada y con las cuentas ficticias.

## Preparación (una vez por terminal)

En Supabase → *Project Settings → API* copia la **URL** y la clave **anon / publishable** (es pública;
nunca uses la `service_role` / `secret`). Escribe las contraseñas sin que queden en pantalla ni en archivos:

```bash
export URL="https://TU-PROYECTO.supabase.co"
export ANON="clave-anon-publica"
read -s -p "Contraseña de Valeria: " PASS_VALERIA; echo
read -s -p "Contraseña de Martín: " PASS_MARTIN; echo
read -s -p "Contraseña de Luis: " PASS_LUIS; echo
read -s -p "Contraseña de José: " PASS_JOSE; echo

token() { curl -s "$URL/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])'; }
export T_VALERIA=$(token valeria.rojas@portal360.example "$PASS_VALERIA")
export T_MARTIN=$(token martin.salazar@portal360.example "$PASS_MARTIN")
export T_LUIS=$(token luis.fernandez@portal360.example "$PASS_LUIS")
export T_JOSE=$(token jose.paredes@portal360.example "$PASS_JOSE")
api() { curl -s "$URL/rest/v1/$2" -H "apikey: $ANON" -H "Authorization: Bearer $1" -H "Content-Type: application/json" "${@:3}"; echo; }
```

Al cerrar la terminal, las contraseñas y los tokens desaparecen.

## A. Autenticación y API

| # | Prueba | Comando | Resultado esperado |
|---|---|---|---|
| A1 | Sin sesión no se lee nada | `api "$ANON" empleados` | Error `permission denied` (42501) |
| A2 | Sin sesión no se ejecuta nada | `api "$ANON" rpc/directorio -X POST -d '{}'` | Error de permiso |
| A3 | Luis solo ve su ficha | `api "$T_LUIS" "empleados?select=nombre"` | Una sola fila: Luis |
| A4 | Luis no ve salarios ajenos | `api "$T_LUIS" "salarios_mensuales?select=empleado_id"` | Solo su `empleado_id` |
| A5 | Luis no se da el rol de RR. HH. | `api "$T_LUIS" "empleados?nombre=eq.Luis%20Fern%C3%A1ndez" -X PATCH -d '{"rol":"admin"}'` | Error de permiso |
| A6 | José no ve salarios del equipo | `api "$T_JOSE" "salarios_mensuales?select=empleado_id"` | Solo su `empleado_id` |
| A7 | José no ve soportes médicos | `api "$T_JOSE" soportes` | `[]` |
| A8 | El navegador no registra bonos | `api "$T_VALERIA" rpc/registrar_calculo_bono -X POST -d '{}'` | Error de permiso |
| A9 | Registro público desactivado | `curl -s "$URL/auth/v1/signup" -H "apikey: $ANON" -H "Content-Type: application/json" -d '{"email":"x@portal360.example","password":"Prueba-123456"}'` | `Signups not allowed` |
| A10 | El esquema `privado` no está en la API | `api "$T_VALERIA" rpc/es_rrhh -X POST -d '{}'` | Error «function not found» |

## B. Concurrencia (dos sesiones a la vez)

Cada línea lanza dos peticiones **simultáneas** (`&`) y espera ambas (`wait`).

1. **Aprobación doble de una solicitud** (descuento de saldo una sola vez). Obtén el id de la solicitud
   pendiente de Mariana: `api "$T_VALERIA" "solicitudes?select=id,tipo&estado=eq.Pendiente&tipo=eq.Vacaciones"`.

   ```bash
   S=id-de-la-solicitud
   api "$T_VALERIA" rpc/resolver_solicitud -X POST -d "{\"p_id\":\"$S\",\"p_aprobar\":true,\"p_comentario\":\"A\"}" &
   api "$T_MARTIN"  rpc/resolver_solicitud -X POST -d "{\"p_id\":\"$S\",\"p_aprobar\":true,\"p_comentario\":\"B\"}" &
   wait
   ```
   Esperado: una respuesta vacía (éxito) y otra con «La solicitud ya no está pendiente». En el SQL Editor,
   el saldo de Mariana bajó **una sola vez**.

2. **Separación de funciones**. Con el bono «En revisión» de Andrés (calculado y revisado por Valeria):
   ```bash
   B=id-del-bono
   api "$T_VALERIA" rpc/avanzar_bono -X POST -d "{\"p_id\":\"$B\",\"p_accion\":\"aprobar\"}" &
   api "$T_MARTIN"  rpc/avanzar_bono -X POST -d "{\"p_id\":\"$B\",\"p_accion\":\"aprobar\"}" &
   wait
   ```
   Esperado: Valeria recibe «Debe aprobar una persona de RR. HH. distinta…»; Martín aprueba.

3. **Pago doble**: dos `rpc/registrar_pago` simultáneos sobre el bono «Aprobado» de Mariana. Esperado:
   uno registra el pago y el otro responde «Solo se registra el pago de un bono aprobado».

## C. Storage

| # | Prueba | Resultado esperado |
|---|---|---|
| C1 | Luis sube un PDF pequeño a `soportes-permisos/{su id}/prueba.pdf` | Aceptado |
| C2 | Luis sube a la carpeta de otra persona | Rechazado (política) |
| C3 | Archivo de más de 5 MB | Rechazado (límite del bucket) |
| C4 | Archivo `.txt` o `.exe` | Rechazado (tipo no permitido) |
| C5 | José pide un enlace firmado del soporte de Luis | Rechazado |
| C6 | Abrir la URL **pública** de cualquier archivo | No disponible: los buckets son privados |
| C7 | Valeria pide un enlace firmado del soporte de Luis | Aceptado, expira en el tiempo indicado |

Comandos (el id de Luis sale de A3 con `select=id`):

```bash
L=id-de-luis
head -c 2000 /dev/urandom > /tmp/prueba.pdf
curl -s "$URL/storage/v1/object/soportes-permisos/$L/prueba.pdf" -H "apikey: $ANON" -H "Authorization: Bearer $T_LUIS" -H "Content-Type: application/pdf" --data-binary @/tmp/prueba.pdf; echo
curl -s "$URL/storage/v1/object/soportes-permisos/otro-id/prueba.pdf" -H "apikey: $ANON" -H "Authorization: Bearer $T_LUIS" -H "Content-Type: application/pdf" --data-binary @/tmp/prueba.pdf; echo
head -c 6000000 /dev/urandom > /tmp/grande.pdf
curl -s "$URL/storage/v1/object/soportes-permisos/$L/grande.pdf" -H "apikey: $ANON" -H "Authorization: Bearer $T_LUIS" -H "Content-Type: application/pdf" --data-binary @/tmp/grande.pdf; echo
curl -s -X POST "$URL/storage/v1/object/sign/soportes-permisos/$L/prueba.pdf" -H "apikey: $ANON" -H "Authorization: Bearer $T_JOSE" -H "Content-Type: application/json" -d '{"expiresIn":60}'; echo
curl -s -X POST "$URL/storage/v1/object/sign/soportes-permisos/$L/prueba.pdf" -H "apikey: $ANON" -H "Authorization: Bearer $T_VALERIA" -H "Content-Type: application/json" -d '{"expiresIn":60}'; echo
```

## Al terminar

Las pruebas B modifican datos de demostración (aprueban una solicitud y un bono). Es aceptable en un
proyecto de demostración; si se quiere el estado inicial, se recrea el proyecto y se ejecutan los
archivos de nuevo. Anota cada resultado (esperado / obtenido) para el informe.
