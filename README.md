# FleetCore OS — Registro y Control de Mantenimientos Vehiculares

Plataforma SaaS multi-tenant para gestión de flotas, mantenimiento preventivo tipo semáforo, órdenes de trabajo correctivas, control de combustible con detección de anomalías y analítica ejecutiva.

## Stack Técnico
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide Icons, React Router DOM v7, Recharts, Zustand.
- **Backend:** Node.js, Express, TypeScript (`tsx`), Zod.
- **Base de Datos & Storage:** Supabase PostgreSQL + Prisma ORM v7+ (`@prisma/adapter-pg`), Supabase Storage y Resend.

## Roles RBAC y Aislamiento Multi-Tenant
- `super_admin`: Gobernanza global de empresas (`Tenant`) y control de periodo de prueba de 14 días (`TRIAL` / `ACTIVE` / `SUSPENDED` / `EXPIRED`).
- `tenant_admin`: Acceso integral a su empresa (`tenantId`): flota, preventivo, órdenes de trabajo, combustible, equipo y dashboard ejecutivo.
- `mechanic`: Cola de órdenes de trabajo asignadas, registro de repuestos, mano de obra y cierre de reparaciones.
- `driver`: Vista móvil PWA simplificada exclusivamente para recargas de combustible y reporte de fallas de su vehículo asignado.

## Accesos Demo
- **Admin Flota (`TransLogística Andina`)**: `admin@andina.com` / `Admin123!`
- **Mecánico (`TransLogística Andina`)**: `taller@andina.com` / `Mecanico123!`
- **Conductor (`TransLogística Andina`)**: `conductor@andina.com` / `Conductor123!`
- **Super Admin (`Plataforma`)**: `superadmin@fleetcore.io` / `SuperAdmin123!`
