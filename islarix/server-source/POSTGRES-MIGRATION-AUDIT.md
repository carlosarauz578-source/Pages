# ISLARYX — auditoría de compatibilidad SQLite → PostgreSQL

## Alcance y protección

Auditoría del backend existente para planificar su adaptación a Supabase PostgreSQL. Este documento no modifica el backend ejecutable, el frontend, los datos ni los despliegues.

- Fuente revisada: `islarix/server-source/server.mjs`.
- Pruebas de regresión revisadas: `islarix/server-source/test.mjs`.
- Esquema de destino: `islarix/supabase/migrations/202612260001_initial_schema.sql`.
- La migración inicial fue ejecutada por el propietario del proyecto y verificó nueve tablas con RLS habilitado.
- La adaptación debe permanecer en esta rama y no debe fusionarse a `main` sin pruebas.

## Contrato HTTP que debe conservarse

| Método y ruta | Comportamiento que debe preservarse |
|---|---|
| POST /register | Alta, validación de nombre/contraseña, hash scrypt y sesión |
| POST /login | Verificación de credenciales y límite de intentos por IP/nombre |
| POST /logout | Revocar únicamente la sesión presentada |
| GET /me | Perfil, XP, nivel, clan, historial e invitaciones |
| POST /profile | Actualizar biografía |
| POST /clans | Crear clan y asignar liderazgo al creador |
| GET /clan | Resumen, miembros, torres, misiones, solicitudes e historial |
| POST /join | Crear solicitud de ingreso sin duplicados |
| POST /invite | Invitar a un usuario con permiso suficiente |
| POST /accept-invite | Aceptar invitación y crear membresía |
| POST /accept-request | Aprobar solicitud de ingreso |
| POST /expel | Expulsar respetando jerarquía |
| POST /leave | Salir del clan, salvo que el usuario sea líder |
| POST /role | Cambiar rango según méritos y jerarquía |
| POST /evidence | Registrar evidencia HTTPS y evitar duplicados activos |
| GET /review | Listar evidencias pendientes para revisores |
| POST /review | Aprobar/rechazar, asignar XP y registrar evento |
| POST /missions | Crear misión con especialidad válida |
| GET /messages | Leer mensajes del clan |
| POST /messages | Publicar mensaje en el clan |
| GET /rankings | Clasificar usuarios o clanes con filtros |

También deben conservarse CORS, respuestas JSON, códigos HTTP, validaciones y mensajes funcionales.

## Diferencias técnicas que impiden copiar el código literalmente

El backend actual utiliza `node:sqlite` y consultas síncronas. PostgreSQL requiere una capa de acceso asíncrona y consultas compatibles.

- `INSERT OR IGNORE` debe sustituirse por `INSERT ... ON CONFLICT DO NOTHING`.
- `lastInsertRowid` debe sustituirse por `INSERT ... RETURNING id`.
- Los parámetros `?` deben adaptarse al cliente PostgreSQL elegido.
- `BEGIN IMMEDIATE` y las transacciones SQLite deben reemplazarse por transacciones PostgreSQL reales. No se debe simular atomicidad con varias llamadas HTTP independientes.
- `PRAGMA`, `VACUUM INTO` y `PRAGMA table_info` son específicos de SQLite y no pueden permanecer en la ruta PostgreSQL.
- La asignación de `reviewer` y los respaldos operativos deben diseñarse para el entorno de destino, sin comandos administrativos improvisados.
- La lógica de expiración de sesiones, bloqueo de intentos, hash scrypt y comparación de credenciales debe mantenerse y probarse.

## Comprobaciones del esquema de destino

Las nueve tablas necesarias están presentes y RLS está habilitado en todas, según la verificación realizada en el panel Supabase.

El esquema incluye las columnas utilizadas por el backend, incluidas `submitted_at` y `reviewed_at`. Deben probarse especialmente:

- Restricciones de unicidad y el índice parcial de URL de evidencias.
- Claves foráneas y eliminaciones en cascada.
- Tipos bigint al convertir IDs a valores JavaScript.
- Permisos: el navegador no debe acceder directamente a estas tablas; la clave `service_role` solo puede residir en el servidor.
- Operaciones que deben ser atómicas: crear clan + líder + evento; aceptar ingreso/invitación; expulsar/salir + evento; aprobar/rechazar evidencia + evento; cambio de liderazgo/rango.

## Criterio de aceptación

No se considera terminada la migración hasta que:

1. Todas las rutas anteriores tengan equivalentes.
2. Las pruebas de regresión cubran los mismos flujos y permisos.
3. Se añadan pruebas de concurrencia, sesiones expiradas, límites de login, CORS y fallos transaccionales.
4. Se compruebe que el backend no usa SQLite ni rutas locales de datos en el modo PostgreSQL.
5. Se pruebe en staging aislado, sin modificar `index.html`, GitHub Pages, DNS ni `main`.
6. Exista un procedimiento de exportación y restauración probado.

## No hacer

No borrar ni reemplazar el backend SQLite original. No modificar el frontend. No introducir secretos en el repositorio. No habilitar facturación ni servicios de pago.
