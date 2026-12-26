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
| Negocio | http://localhost:4200 (debe decir "Entra a tu negocio") |
| Cliente | http://localhost:4201 |
| Estado de la base | http://localhost:5080/health/database |

**4. Un negocio para entrar**, desde `api`. Muestra una contraseña temporal una sola vez:

```powershell
dotnet run --project src/Admin -- business create --name "Elotes Luna" --slug elotes-luna --timezone America/Matamoros --owner ana.elotesluna --owner-name "Ana"
```

Entra en http://localhost:4200 con ese usuario. Para probar la tele abre http://localhost:4200/tele en otro navegador o en una ventana privada.

## Antes de cada commit

| Desde | Comando |
|---|---|
| `api` | `dotnet test` (Docker encendido) y `dotnet format` |
| `web` | `pnpm test` y `pnpm lint` |

**Una regla de pedidos o de caja vive en tres lugares:** en C# (`api/src/Domain/Sales`), en TypeScript (`web/projects/shared/src/lib/sales`), porque la tableta también vende sin internet, y en los casos de [rules](rules/README.md), que comprueban que las dos den lo mismo. Al cambiar una, cambia las tres.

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

Cada base tiene sus propias llaves (`Auth__SigningKey`, `Auth__TokenPepper` y `Secrets__EncryptionKey`). `database configure` las crea la primera vez y después las conserva. **Si se pierden las de Neon**, todos tienen que volver a entrar, los PIN dejan de servir y no se pueden leer las llaves de avisos: guárdalas en tu administrador de contraseñas.

**Toda tabla nueva de un negocio** hereda de `BusinessEntity` y se protege en su migración con `RowSecurity.ProtectBusinessTables`. Si se olvida, las pruebas fallan.

`docs/bd.txt` y los secretos nunca se suben. Las conexiones viven en los secretos de usuario de .NET, fuera del repositorio.

## Los negocios

También desde `api`, con `dotnet run --project src/Admin --` y el comando. Actúan sobre la base configurada en ese momento.

| Quiero | Comando |
|---|---|
| Crear un negocio con su dueño | `business create --name "…" --slug … --timezone America/Matamoros --owner … --owner-name "…"` |
| Ver su plan, dueños y pantallas | `business status --slug …` |
| Dar un enlace al dueño que olvidó su contraseña | `business reset-owner --slug … --owner … --app https://negocio.ejemplo.com` |
| Registrar un pago | `plan pay --slug … --until 2027-02-28` |
| Crear una cuenta de plataforma | `platform create-admin --username …` |

**Toda ruta nueva de la API** necesita su caso en `IsolationTourTests`, que la llama desde un negocio con datos de otro. Si falta, las pruebas fallan. Todo comando nuevo, también: necesita su ataque en esa misma prueba y su renglón en `rules/commands.json`.

## Publicar

**API en Render.** Crea un *Blueprint* con este repositorio; lee [render.yaml](render.yaml) y pide cinco valores:

- `ConnectionStrings__App`, `Auth__SigningKey`, `Auth__TokenPepper` y `Secrets__EncryptionKey`: con Neon configurado, los muestra `dotnet user-secrets list --project src/Api`. Ejecútalo solo en tu terminal, porque enseña secretos. Las llaves deben ser las mismas con las que se crearon los negocios.
- `App__AllowedOrigins`: la dirección de la app del negocio, sin diagonal al final.

**La app y la API deben colgar del mismo dominio**, por ejemplo `negocio.ejemplo.com` y `api.ejemplo.com`. Con las direcciones gratuitas `vercel.app` y `onrender.com` el navegador no manda la sesión y nadie puede entrar.

En la primera publicación comprueba que Render entregue el encabezado `CF-Connecting-IP`. Si no llega, los límites por origen cuentan a todos los visitantes como uno solo. El bloqueo por usuario y por PIN no depende de esto.

Antes de publicar una versión con migraciones, ejecuta `database prepare` contra Neon. Si falta, la versión nueva no arranca y sigue funcionando la anterior.

**Apps en Vercel.** Son dos proyectos con la misma carpeta raíz, `web`:

| Proyecto | Comando de compilación | Carpeta de salida | Variables |
|---|---|---|---|
| Negocio | `pnpm build:business` | `dist/business/browser` | `API_BASE_URL` |
| Cliente | `pnpm build:customer` | `dist/customer/browser` | Ninguna |
