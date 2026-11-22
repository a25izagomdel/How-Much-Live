---
name: docker-deployment
description: Docker Compose, Nginx, configuración y despliegue seguro
---

# Docker y despliegue

Lee `docs/06-desplegament-i-operacions.md` y `doc/guia_docker_desarrollo_produccion.md`; inspecciona Compose y Nginx reales.

Arquitectura documentada: `xampp`/MySQL, `game-service`, `service-manager`, `frontend`; red privada Docker; Nginx/Vite proxy `/api`, `/ws`, `/manager`; frontend Vite en desarrollo y Nginx en producción. Confirma nombres/puertos actuales.

## Reglas de seguridad
- Nunca leer/imprimir `.env`, claves SSH, certificados ni secretos.
- No publicar MySQL ni phpMyAdmin/XAMPP al exterior.
- No ejecutar `docker compose down -v`, `docker volume rm`, `prune`, DROP/TRUNCATE o recreación de BD sin autorización específica.
- El volumen documentado `xampp_mysql` conserva datos; protege su integridad.
- `depends_on` no garantiza que MySQL esté listo; usa healthcheck/reintentos.
- Separa CI de despliegue; un push no autoriza por sí mismo un deploy remoto.
- HTTPS, firewall, dominio y gestión de secretos son necesarios antes de exposición pública.

## Procedimiento
Validar `docker compose config`; revisar build contexts, Dockerfiles, healthchecks, redes, puertos, proxy WebSocket Upgrade/Connection, timeouts y persistencia. Probar build sin borrar datos. Documentar comandos dev/prod y rollback. Toda acción sobre servidor remoto requiere autorización explícita.