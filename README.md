# Antojo Listo

Plataforma de pedidos para tiendas de snacks: mostrador, cocina, tele, página del cliente, caja e insumos. Cada negocio trabaja aislado de los demás.

- Qué hace y por qué: [docs/especificacion.md](docs/especificacion.md)
- Cómo se ve: [docs/referencia-visual.html](docs/referencia-visual.html)

## Qué necesitas

| Herramienta | Versión | Para revisar |
|---|---|---|
| .NET SDK | 11 | `dotnet --version` |
| pnpm | 12 | `pnpm -v` (se instala con `npm i -g pnpm@12`). Descarga solo el Node 24 que usa la web |
| Docker | Encendido | `docker info` |
| Android Studio | Reciente | Solo para la app de las tabletas. Ya trae Java |

## Arrancar por primera vez

**1. La base y el almacén de fotos locales**, desde la raíz del repositorio. La primera vez descarga cerca de 1.5 GB:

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
dotnet run --project src/Admin -- storage prepare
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
dotnet run --project src/Admin -- business create --name "Elotes Luna" --slug elotes-luna --timezone America/Matamoros --owner ana.elotesluna --owner-name "Ana" --template snack
```

`--template snack` llena el menú con 12 antojos de ejemplo. Sin eso, el dueño arma el suyo desde cero.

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

## Las fotos

El celular recorta y aligera cada foto y la sube directo a un espacio **privado**. La API la revisa, la vuelve a generar en tres medidas y la publica en otro espacio, **público**. En esta computadora los dos viven en Docker; en producción, en Cloudflare R2.

**Preparar Cloudflare R2**, una sola vez:

1. En el panel de Cloudflare abre R2 y crea una llave de API con permiso de administrar.
2. Crea `docs/r2.txt`, que git ignora, con estos seis renglones:

   ```text
   R2__Endpoint=https://(id de tu cuenta).r2.cloudflarestorage.com
   R2__AccessKeyId=
   R2__SecretAccessKey=
   R2__UploadsBucket=antojo-subidas
   R2__PhotosBucket=antojo-fotos
   R2__PublicBaseUrl=https://img.ejemplo.com
   ```

3. Con Neon configurado, ejecuta desde `api`:

   ```powershell
   dotnet run --project src/Admin -- storage configure --from ../docs/r2.txt
   ```
   ```powershell
   dotnet run --project src/Admin -- storage prepare --app https://negocio.ejemplo.com
   ```

   Crea los dos espacios, permite subir solo desde esa app y hace que lo que quedó a medias se borre al día siguiente.
4. En el espacio público conecta el dominio de `R2__PublicBaseUrl`. El de subidas se queda sin dominio.
5. Para Render crea otra llave que solo lea y escriba en esos dos espacios.

`docs/bd.txt`, `docs/r2.txt` y los secretos nunca se suben. Las conexiones viven en los secretos de usuario de .NET, fuera del repositorio.

## Los negocios

Lo normal es usar el **panel de plataforma**, en `/plataforma` de la app del negocio: crear negocios, registrar pagos, poner en pausa y darle acceso al dueño. Para entrar la primera vez, crea tu cuenta con `platform create-admin`; muestra una contraseña temporal una sola vez y el panel te pide cambiarla. Si la olvidas, crea otra cuenta con otro usuario.

Los mismos trabajos se pueden hacer desde `api`, con `dotnet run --project src/Admin --` y el comando. Actúan sobre la base configurada en ese momento.

| Quiero | Comando |
|---|---|
| Crear un negocio con su dueño | `business create --name "…" --slug … --timezone America/Matamoros --owner … --owner-name "…" [--template snack]` |
| Ver su plan, dueños y pantallas | `business status --slug …` |
| Dar un enlace al dueño que olvidó su contraseña | `business reset-owner --slug … --owner … --app https://negocio.ejemplo.com` |
| Registrar un pago | `plan pay --slug … --until 2027-02-28` |
| Crear una cuenta de plataforma | `platform create-admin --username …` |

**Toda ruta nueva de la API** necesita su caso en `IsolationTourTests`, que la llama desde un negocio con datos de otro. Si falta, las pruebas fallan. Todo comando nuevo, también: necesita su ataque en esa misma prueba y su renglón en `rules/commands.json`.

## La página del cliente y los avisos

El QR de cada pedido abre `(página del cliente)/(negocio)/p/(enlace)`. Los avisos usan el estándar de los navegadores: no hay que contratar nada ni crear cuentas. Cada negocio tiene sus propias llaves, que se crean solas y se guardan cifradas.

**Probarla en un Android**, conectado por USB y con la API y las dos apps corriendo:

```powershell
adb reverse tcp:4201 tcp:4201; adb reverse tcp:5080 tcp:5080; adb reverse tcp:9100 tcp:9100
```

Haz un pedido en el mostrador, escanea el QR con ese teléfono, toca "Avísame cuando esté listo" y bloquéalo. Al marcar el pedido como listo, el aviso llega unos 10 segundos después: es el tiempo que se deja para deshacer.

**En un iPhone** solo se puede con la página publicada, porque Safari exige `https`:

1. Escanea el QR y toca "Avísame cuando esté listo".
2. Sigue los 3 pasos y abre el icono nuevo. Debe mostrar el mismo pedido.
3. Toca "Avísame" ahí, acepta el permiso y bloquea el teléfono.

## App para tabletas

En la tableta Android se instala la misma app del negocio. Guarda todo dentro del equipo: sin internet sigue vendiendo, y al volver manda lo pendiente sin repetirlo. Pide Android 8 o posterior.

**La llave para firmar**, una sola vez. Android solo actualiza una app firmada con la misma llave: **si se pierde, hay que desinstalar y volver a instalar en cada tableta.** Guárdala con su contraseña en tu administrador de contraseñas. Desde `web/android`:

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore antojo-listo.jks -alias antojo-listo -keyalg RSA -keysize 4096 -validity 10000
```

Crea ahí mismo `keystore.properties`. Git ignora los dos archivos:

```text
storeFile=antojo-listo.jks
storePassword=
keyAlias=antojo-listo
keyPassword=
```

**Generar la app**, desde `web`. Queda en `web/dist/antojo-listo-(versión).apk`:

```powershell
$env:API_BASE_URL = 'https://api.ejemplo.com'; $env:CUSTOMER_URL = 'https://pedido.ejemplo.com'; pnpm build:tablet
```

Para una versión nueva sube antes `version` en `web/package.json`. Se instala encima de la anterior y conserva las ventas sin enviar. **Desinstalarla las borra**: antes revisa que la barra no diga que falta enviar algo.

**Instalarla:** pasa el archivo a la tableta, ábrelo y permite instalar de esa fuente. Después entra el dueño, vincula la tableta como Mostrador o Cocina, y **cada persona pone su PIN una vez con internet**. Sin eso no podrá entrar cuando se corte.

**Probarla contra esta computadora**, sin firmar, con la tableta conectada por USB:

```powershell
$env:API_BASE_URL = 'http://localhost:5080'; $env:CUSTOMER_URL = 'http://localhost:4201'; pnpm build:tablet --debug
```
```powershell
adb reverse tcp:5080 tcp:5080; adb reverse tcp:9100 tcp:9100; adb install -r dist/antojo-listo-0.11.0-prueba.apk
```

### Avisar con la tableta apagada

Para que la tableta suene cuando piden desde la app aunque tenga la pantalla apagada, hace falta un proyecto de [Firebase](https://console.firebase.google.com). No cuesta. Sin él la app funciona igual, pero solo avisa mientras se ve.

1. Crea el proyecto **sin organización**. Las organizaciones de Google no dejan crear la llave del paso 3.
2. Agrega una app de Android con el nombre de paquete `mx.antojolisto.negocio`. Con los datos de su `google-services.json` crea `web/android/firebase.properties`, que git ignora, y vuelve a generar la app:

```text
projectId=      project_info.project_id
senderId=       project_info.project_number
appId=          client.client_info.mobilesdk_app_id
apiKey=         client.api_key.current_key
```

3. En **Configuración del proyecto → Cuentas de servicio**, genera una clave privada. Ese archivo permite mandar avisos en nombre de la app: guárdalo en `docs/firebase.json`, que git ignora, y no lo compartas.
4. En Render, pega el archivo completo en `Firebase__ServiceAccount`.

El sonido sale de `web/scripts/alert-sound.mjs`. Android guarda el sonido con el que se instaló la app: si lo cambias, también cambia el nombre del canal en `OrderAlerts.java`.

### En Google TV

Es el mismo archivo de las tabletas. Se necesita el control remoto solo esta vez:

1. En la tele instala una app para recibir archivos, como *Send Files to TV*, y pásale el APK desde tu celular. Al abrirlo, permite instalar de esa fuente.
2. Abre **Antojo Listo**, elige **Que se abra sola al encender** y permite "Mostrar sobre otras apps". Si tu tele no tiene ese ajuste, tendrás que abrirla desde el menú cada vez que la enciendas.
3. Regresa a la app. Escribe el código que muestra en tu celular o computadora, en Administración → Pantallas → **Agregar tele**.
4. En los ajustes de la tele, apaga el protector de pantalla y el ahorro de energía por inactividad.

**Antes de confiar en una tele nueva**, déjala encendida 12 horas con pedidos, quítale el internet un minuto, apágala y préndela. Debe regresar sola las dos veces. Luego párate a 5 metros: si no lees un nombre de la columna Preparando, la tele es chica para ese lugar.

## Publicar

Publicado desde el 28 de diciembre de 2026 y **todavía en pruebas**. Mientras no se lance, usa las direcciones con `staging`:

| Qué | Durante las pruebas | Al lanzar | Dónde |
|---|---|---|---|
| App del negocio y panel de plataforma | `https://negocio.staging.antojolisto.com` | `https://negocio.antojolisto.com` | Vercel, proyecto `antojo-listo-negocio` |
| Página del cliente | `https://pedido.staging.antojolisto.com` | `https://pedido.antojolisto.com` | Vercel, proyecto `antojo-listo-cliente` |
| API | `https://api.staging.antojolisto.com` | `https://api.antojolisto.com` | Render, servicio `antojo-listo-api` |
| Fotos | `https://img.antojolisto.com` | la misma | Cloudflare R2, espacios `antojo-subidas` y `antojo-fotos` |

El dominio y su DNS están en Cloudflare. Los registros de las apps y de la API van en "DNS only": Vercel y Render ponen su propio certificado. Al subir a `main`, Vercel publica las apps de inmediato y Render publica la API solo si la revisión de GitHub sale en verde. Lo que sigue es para volver a montarlo desde cero.

**Para cambiar de direcciones**, por ejemplo al lanzar:

1. Vercel: agrega la dirección nueva en cada proyecto y cambia `API_BASE_URL` y `CUSTOMER_URL`.
2. Render: quita la dirección vieja de la API, agrega la nueva y cambia `App__AllowedOrigins` y `App__CustomerBaseUrl`.
3. Cloudflare: crea los registros que pidan Vercel y Render, y quita el viejo de la API para que nadie más pueda reclamarlo. En el espacio `antojo-subidas`, pon la dirección nueva de la app en la política CORS.
4. Vuelve a publicar las dos apps, porque las direcciones quedan dentro de ellas al compilar.

Todos tienen que volver a entrar, las tabletas y teles se vinculan otra vez, y los enlaces y QR que ya se entregaron dejan de funcionar.

**API en Render.** Crea un *Blueprint* con este repositorio; lee [render.yaml](render.yaml) y pide trece valores:

- `ConnectionStrings__App`, `Auth__SigningKey`, `Auth__TokenPepper` y `Secrets__EncryptionKey`: con Neon configurado, los muestra `dotnet user-secrets list --project src/Api`. Ejecútalo solo en tu terminal, porque enseña secretos. Las llaves deben ser las mismas con las que se crearon los negocios.
- Los seis `R2__…` de [Las fotos](#las-fotos), con la llave que solo lee y escribe.
- `App__AllowedOrigins`: la dirección de la app del negocio, sin diagonal al final. La página del cliente no va aquí.
- `App__CustomerBaseUrl`: la dirección de la página del cliente, sin diagonal al final. Debe ser la misma que `CUSTOMER_URL`.
- El precio y los días de prueba y de gracia ya vienen en [render.yaml](render.yaml), en `Plan__…`. Si los cambias, también cambia lo que ven los dueños.
- `Firebase__ServiceAccount` (opcional): para que la tableta suene con la pantalla apagada. Pega completo el archivo `.json` de la cuenta de servicio, como se explica en [Avisar con la tableta apagada](#avisar-con-la-tableta-apagada). Sin él todo funciona, pero la app solo avisa mientras se ve.
- `Push__ContactUrl`: una página o correo de contacto tuyo, como `https://ejemplo.com` o `mailto:hola@ejemplo.com`. Google y Apple lo piden para avisarte si algo falla con los envíos.

**Las dos apps y la API deben colgar del mismo dominio**, por ejemplo `negocio.ejemplo.com`, `pedido.ejemplo.com` y `api.ejemplo.com`. Con las direcciones gratuitas `vercel.app` y `onrender.com` el navegador no manda la sesión y nadie puede entrar.

En la primera publicación comprueba que Render entregue el encabezado `CF-Connecting-IP`. Si no llega, los límites por origen cuentan a todos los visitantes como uno solo. El bloqueo por usuario y por PIN no depende de esto.

Antes de publicar una versión con migraciones, ejecuta `database prepare` contra Neon. Si falta, la versión nueva no arranca y sigue funcionando la anterior.

**Apps en Vercel.** Son dos proyectos con la misma carpeta raíz, `web`:

| Proyecto | Comando de compilación | Carpeta de salida | Variables |
|---|---|---|---|
| Negocio | `pnpm build:business` | `dist/business/browser` | `API_BASE_URL` y `CUSTOMER_URL` |
| Cliente | `pnpm build:customer` | `dist/customer/browser` | `API_BASE_URL` |

`API_BASE_URL` es la dirección de la API y `CUSTOMER_URL` la de la página del cliente, que va dentro del QR de cada pedido. Las dos con `https` y sin diagonal al final.
