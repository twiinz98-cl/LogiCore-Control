# LogiCore Control

Torre de control logística y operativa conectada a Supabase (Auth + Realtime).

## Archivos principales
- `index.html`: aplicación principal (menú, centro de comando, flujo, operarios, seguridad, terminal RF y reportes).
- `test-ordenes.html`: prueba aislada de lectura/inserción/avance de órdenes.
- `test-rf.html`: prueba aislada de eventos RF y alertas.

## Notas
- Ignorar `index_backup.html` y `index_test.html` (respaldos/pruebas antiguas).
- El aislamiento por empresa (`org_id`) y permisos por rol deben reforzarse con RLS en Supabase.