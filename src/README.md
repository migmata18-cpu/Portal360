# Organización del código

- `app/`: rutas de los portales.
- `portales/`: Mi Portal (trabajadores y supervisores), Consola de RR. HH. y protección por rol.
- `modulos/`: pantallas de cada módulo. Reciben un `modo` personal o de gestión.
- `componentes/`: piezas reutilizables (etiquetas, tablas, ventanas, indicadores).
- `dominio/`: reglas de negocio y de acceso, con pruebas automáticas (`*.test.ts`).
- `datos/`: contrato del repositorio y su versión de demostración con datos ficticios.
  Supabase cumplirá el mismo contrato más adelante.
- `contexto/`: sesión de demostración (no es autenticación real).
- `tipos/`, `utilidades/`, `estilos/`: tipos de datos, ayudas y estilos.
