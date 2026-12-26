# Antojo Listo

Plataforma de pedidos para tiendas de snacks: mostrador, cocina, tele, página del cliente, caja e insumos. Cada negocio trabaja aislado de los demás.

- Qué hace y por qué: [docs/especificacion.md](docs/especificacion.md)
- Cómo se ve: [docs/referencia-visual.html](docs/referencia-visual.html)

## Qué necesitas

| Herramienta | Versión | Para revisar |
|---|---|---|
| .NET SDK | 11 | `dotnet --version` |
| Node | 22.22.3 o posterior de la 22, 24.15 o 26 | `node -v` |
| pnpm | 12 | `pnpm -v` (se instala con `npm i -g pnpm@12`) |
| Docker | Encendido | `docker info` |

## Arrancar por primera vez

**1. La base local**, desde la raíz del repositorio:

```powershell
docker compose up -d --wait
```

**2. La API**, desde la carpeta `api`. Queda en `http://localhost:5080`.

```powershell
dotnet run --project src/Admin -- database configure --local
```
```powershell
dotnet run --project src/Admin -- database prepare
```
```powershell
dotnet run --project src/Api
```

**3. Las apps**, desde la carpeta `web`, cada una en su terminal:

```powershell
pnpm install
```
```powershell
pnpm start:business
```
```powershell
pnpm start:customer
```

| App | Dirección |
|---|---|
| Negocio | http://localhost:4200 (debe decir "Conectado") |
| Cliente | http://localhost:4201 |
| Estado de la base | http://localhost:5080/health/database |

## Antes de cada commit

| Desde | Comando |
|---|---|
| `api` | `dotnet test` (Docker encendido) y `dotnet format` |
| `web` | `pnpm test` y `pnpm lint` |

## La base de datos

Hay dos conexiones, y no se mezclan:

- **`app_runtime`**, la que usa la API. No es dueña de las tablas ni puede saltarse el aislamiento. Si la API recibe otra, no arranca.
- **Administrador**, solo para migraciones. Se queda en la computadora de quien migra y nunca se pone en Render.

Los comandos se ejecutan desde `api`:

| Quiero | Comando |
|---|---|
| Usar Neon | `dotnet run --project src/Admin -- database configure --from ../docs/bd.txt` |
| Usar la base local | `dotnet run --project src/Admin -- database configure --local` |
| Aplicar migraciones | `dotnet run --project src/Admin -- database prepare` |
| Revisar | `dotnet run --project src/Admin -- database check` |
| Crear una migración | `dotnet tool restore` y `dotnet dotnet-ef migrations add Nombre --project src/Infrastructure --startup-project src/Infrastructure --output-dir Persistence/Migrations` |

**Toda tabla nueva de un negocio** hereda de `BusinessEntity` y se protege en su migración con `RowSecurity.ProtectBusinessTables`. Si se olvida, las pruebas fallan.

`docs/bd.txt` y los secretos nunca se suben. Las conexiones viven en los secretos de usuario de .NET, fuera del repositorio.

## Publicar

**API en Render.** Crea un *Blueprint* con este repositorio; lee [render.yaml](render.yaml) y pide dos valores:

- `ConnectionStrings__App`: la muestra `dotnet user-secrets list --project src/Api`. Ejecútalo solo en tu terminal, porque enseña contraseñas.
- `App__AllowedOrigins`: la dirección de la app del negocio, sin diagonal al final.

Antes de publicar una versión con migraciones, ejecuta `database prepare` contra Neon. Si falta, la versión nueva no arranca y sigue funcionando la anterior.

**Apps en Vercel.** Son dos proyectos con la misma carpeta raíz, `web`:

| Proyecto | Comando de compilación | Carpeta de salida | Variables |
|---|---|---|---|
| Negocio | `pnpm build:business` | `dist/business/browser` | `API_BASE_URL` |
| Cliente | `pnpm build:customer` | `dist/customer/browser` | Ninguna |
