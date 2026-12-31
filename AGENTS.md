# AGENTS.md — LogiCore Control

Torre de control logística y operativa conectada a Supabase (Auth + Realtime).

## Estructura del proyecto

- `legacy/` — material heredado de solo lectura (`index.html`, `README.md`, `test-ordenes.html`, `test-rf.html`).
- `supabase/migrations/` — migraciones SQL (incluye RLS por `org_id` y rol).
- `supabase/functions/` — Edge Functions.
- `src/app/` — entrada y rutas de la aplicación.
- `src/lib/` — utilidades y clientes (p. ej. cliente Supabase).
- `src/types/` — tipos compartidos.
- `src/components/` — componentes reutilizables.
- `src/features/{auth,dashboard,flow,terminal-rf,operators,safety,reports,inventory,docks}/` — módulos por dominio.

## Referencias (solo consulta, no modificar)

- `legacy/index.html` — aplicación principal heredada: menú, centro de comando, flujo, operarios, seguridad, terminal RF y reportes.
- `legacy/test-ordenes.html` — prueba aislada de lectura/inserción/avance de órdenes.
- `legacy/test-rf.html` — prueba aislada de eventos RF y alertas.

## Ignorar

- `index_backup.html`
- `index_test.html`

## Reglas

### Alcance
- No escribir pantallas ni lógica de negocio todavía: esta fase es solo el esqueleto de carpetas y archivos base.
- No mover ni editar los archivos de referencia.

### Aislamiento por empresa (`org_id`)
- Toda tabla de dominio incluye `org_id uuid not null references organizations(id)`.
- Toda lectura y escritura filtra por `org_id`; nunca confiar en el filtrado hecho por el cliente.
- El `org_id` se deriva de la membresía del usuario autenticado (`auth.uid()`), no del payload enviado.

### RLS
- RLS habilitado y forzado en todas las tablas de negocio; acceso denegado por defecto.
- Políticas por operación (`select`, `insert`, `update`, `delete`) y por rol, apoyadas en funciones SQL reutilizables (org y rol del usuario).
- El cliente solo usa la clave pública (`anon`/authenticated); `service_role` únicamente en Edge Functions/backend.
- Los permisos por rol deben reforzarse siempre en Supabase, no solo en la interfaz.

### Auditoría
- Tablas operativas con trazabilidad: `created_at`, `updated_at`, `created_by`, `updated_by`.
- Cambios críticos (estado de órdenes, inventario, seguridad, alertas RF, permisos) registran evento en bitácora de auditoría: usuario, `org_id`, acción, entidad, datos antes/después y fecha/hora.
- Sin borrado físico de registros de negocio: usar estado activo/inactivo (soft delete).
- La bitácora de auditoría es inmutable: sin `update`/`delete` para usuarios normales.

### Orden de migración
1. Extensiones y helpers (`auth.uid()`, rol y `org_id` del usuario).
2. Núcleo: `organizations`, `profiles`/membresías y roles.
3. Catálogos y maestros (ubicaciones, docks, productos/inventario).
4. Operación: órdenes y flujo, operarios, seguridad, eventos y alertas RF.
5. RLS, políticas y permisos por rol.
6. Triggers/funciones (timestamps, auditoría), vistas/reportes y datos semilla.
- Una migración por cambio, numerada secuencialmente (`0001_...`, `0002_...`); no editar migraciones ya aplicadas.
