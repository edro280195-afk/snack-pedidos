# Antojo Listo: especificación

Plataforma para tiendas de snacks: tostitos preparados, elotes, papas, fresas, maruchan, aguas y lo que cada quien venda. Reemplaza la libreta con pantallas conectadas: mostrador, cocina, tele, celular del cliente y administración. Muchos negocios usan el mismo sistema y ninguno ve nada de otro.

**Por qué "Antojo Listo".** Dice qué se vende (antojos) y qué promete el sistema (que el cliente sepa cuándo está listo). Además es, tal cual, el aviso que recibe el cliente: *"¡Antojo listo! Tu pedido 45 te espera."* El nombre vive en una sola constante (`APP_NAME`) para poder cambiarlo. El código usa el nombre neutro `SnackPedidos`, igual que el repositorio.

---

## 0. Cómo trabajar con este archivo

1. Este documento manda. La referencia visual es `docs/referencia-visual.html`: se abre desde el repositorio, porque usa los estilos reales de la app. El archivo `docs/prototipo.html` queda solo como antecedente del flujo: sus colores, letras y textos **ya no aplican**.
2. Trabaja **una fase a la vez** (sección 18). Al terminar, corre las pruebas, haz commit, resume qué quedó y espera confirmación.
3. No agregues funciones que no estén en la fase actual. Lo que queda fuera está en la sección 2.
4. Nada de `TODO`, datos simulados ni métodos vacíos en código que se entrega. Si falta un dato externo, se lee de configuración y la aplicación falla al arrancar con un mensaje claro.
5. Antes de instalar un paquete, confirma su versión vigente y su compatibilidad con las de la sección 10.
6. `docs/bd.txt` contiene la conexión a la base. **Nunca se muestra, se copia a otro archivo del proyecto, se registra en logs ni se sube a git.** Está en `.gitignore`.
7. En la Fase 0 crea un `CLAUDE.md` en la raíz con exactamente esto:

```markdown
# Antojo Listo (repositorio snack-pedidos)

- La especificación completa está en docs/especificacion.md. Lee las secciones que cite la fase antes de programar.
- La referencia visual es docs/referencia-visual.html.
- Trabaja una fase a la vez y detente al terminarla.
- Identificadores en inglés. Comentarios, textos de interfaz y mensajes de commit en español natural.
- docs/bd.txt es secreto: nunca lo muestres, copies ni subas.
- Es multinegocio: toda tabla, consulta, grupo de tiempo real, archivo, enlace y aviso lleva business_id. Hay pruebas que lo verifican.
- El negocio activo sale de la credencial, nunca de un dato que mande el cliente.
- Al vender solo se escribe el nombre del cliente. Todo lo demás se toca; las cantidades usan teclado numérico en pantalla. Un motivo se escribe solo si se elige "Otro".
- Todo cambio de pedido o de caja pasa por un comando con commandId. Nunca lo modifiques por otro camino.
- El día de venta lo marcan la apertura y el corte de caja, nunca el reloj.
- Dinero en decimal, nunca en double. Fechas en UTC.
- Sin TODO, sin datos simulados y sin métodos vacíos en lo que se entrega.
- Antes de cada commit: dotnet test, pnpm test y pnpm lint sin errores.
```

---

## 1. Producto

### El problema

- Los pedidos se anotan a mano y nadie sabe en cuál van.
- Si el cliente agrega algo, se escribe en otra parte y se olvida: no se prepara o no se cobra.
- El cliente espera en su carro y se baja varias veces a preguntar.
- La caja se cuadra de memoria, y muchos cierran después de medianoche.
- Se acaban los vasos o el queso a media noche porque nadie llevaba la cuenta.

### La promesa

- **Al negocio:** ningún pedido ni agregado se pierde, la caja cuadra y se entera antes de que algo se acabe.
- **Al cliente:** sabe cuántos van antes que él, agrega desde su celular y se entera cuando está listo.

### Reglas que no se negocian

| # | Regla | Cómo se comprueba |
|---|---|---|
| R1 | **Al vender solo se escribe el nombre del cliente.** Lo demás son fotos, botones y teclado numérico en pantalla. | Mostrador tiene un único campo de texto. Cocina, Tele y Cliente no tienen ninguno. La única excepción es el motivo "Otro" (sección 4.8). |
| R2 | El nombre es opcional. | Botón "Sin nombre"; el pedido se identifica por su número. |
| R3 | Capturar es tan rápido como la libreta. | Tres productos pagados en efectivo: 20 segundos o menos y 10 toques o menos, sin contar el nombre. |
| R4 | Editar o agregar nunca desordena el pedido. | El cambio aparece en la misma tarjeta, resaltado, y el total se ajusta solo. |
| R5 | El aviso de listo sale solo. | Al marcar el último producto. No existe un paso extra. |
| R6 | Sin internet, el mostrador sigue vendiendo. | Sección 13. |
| R7 | Cero papel. | No hay impresión en ninguna parte. |
| R8 | Todo error de dedo se puede deshacer. | Marcar, entregar, cancelar (pedido o producto) y agotar un producto muestran "Deshacer" 8 segundos, en un hueco de la barra de arriba, donde no tapa ningún botón. |
| R9 | **Un negocio jamás ve, toca ni avisa a clientes de otro.** | Pruebas de la sección 3.6 en cada fase. |
| R10 | **El día empieza al abrir caja y termina con el corte.** La medianoche no cambia nada. | Un pedido de la 1:30 a. m. pertenece al día que sigue abierto. |
| R11 | La app calcula y avisa; **la gente confirma.** | Ningún insumo se corrige ni un producto se marca agotado sin que alguien toque un botón. |
| R12 | Los productos se reconocen por foto. | Hay foto en menú, pedido, abiertos, cocina y página del cliente. |

La excepción a R1 es Administración, donde se dan de alta nombres de productos, insumos, proveedores y personal. Eso se hace una vez, no durante la venta.

---

## 2. Alcance

### Versión 1

- Muchos negocios en la misma plataforma, cada uno con sus usuarios, equipos, menú y clientes.
- Entrada con usuario y contraseña, y PIN opcional para el día a día.
- Mostrador y Cocina en tabletas Android; Tele en Google TV; Administración en tableta, computadora o celular.
- Menú con fotos, tamaños, extras y opciones obligatorias.
- Apertura con caja chica, cobro con cálculo de cambio, movimientos de efectivo y corte.
- Edición de pedidos ya enviados.
- Página del cliente por QR con avisos en el navegador, sin cuenta ni app.
- Insumos con alertas verificadas, proveedores y compras.
- Personal, permisos, horarios y registro de entrada y salida.
- Modo sin internet en el mostrador.
- Reportes, prueba de 15 días y panel de plataforma.

### Fuera de la versión 1

No construir ni dejar a medias: mensajes por WhatsApp desde el sistema, impresión, facturación CFDI, conexión con terminales bancarias, pago en línea, pedidos desde casa, reparto, lealtad, nómina, pago en dólares, varias cajas al mismo tiempo, consolidado de sucursales (cada sucursal es un negocio), Roku y app nativa para el cliente.

### Siguiente en la fila

1. **Pedir y pagar desde el enlace** (sección 22). Se define a detalle antes de construirse.
2. Combos y promociones por día.
3. Tiempo estimado en minutos, con el ritmo real. Por eso la versión 1 guarda todas las marcas de tiempo.
4. Ajuste sugerido de cantidades por producto, comparando lo calculado contra lo contado.
5. Conexión entre tabletas por red local, si los reportes muestran cortes de internet frecuentes.

---

## 3. Negocios, acceso y aislamiento

### 3.1 Cómo se organiza

```text
Plataforma (nosotros)
  └─ Negocio (una tienda)
       ├─ Personas   dueño, encargado, caja, cocina
       ├─ Equipos    mostrador, cocina, tele
       └─ Todo lo demás: menú, pedidos, caja, insumos, clientes
```

Una misma persona puede pertenecer a varios negocios con un solo usuario. Al entrar elige en cuál trabajar y para cambiar tiene que salir de uno y entrar al otro. Nunca hay dos abiertos en la misma sesión.

### 3.2 De la contratación a la primera venta

1. Se contrata. Desde el panel de plataforma (sección 16) se crea el negocio, su enlace corto (`elotes-luna`) y el usuario del dueño con una contraseña temporal.
2. El dueño entra con **usuario y contraseña**, y el sistema lo obliga a cambiarla.
3. Aparece un arranque guiado de 6 pasos. Se puede salir y continuar después desde Inicio, justo donde se quedó:
   1. Tu negocio: nombre, logo y horario.
   2. Tu menú: empezar con una plantilla o en blanco, y poner los precios. Con la plantilla, la prueba no empieza hasta confirmar que los precios son los suyos.
   3. Tus fotos.
   4. Tu gente: personas y permisos.
   5. **Tu PIN** (opcional).
   6. Tus pantallas: mostrador, cocina y tele.
4. Queda en modo práctica hasta tocar "Empezar prueba" (sección 16).

### 3.3 Usuario y contraseña

- El usuario es único en toda la plataforma, sin distinguir mayúsculas. Para el personal se sugiere `nombre.negocio`.
- Contraseña de 8 caracteres o más, rechazando las más comunes. Se puede mostrar al escribirla.
- Quien solo use el mostrador o la cocina puede tener únicamente PIN, sin usuario.
- Cinco intentos fallidos bloquean 15 minutos. El mensaje nunca revela si el usuario existe.
- Contraseña olvidada: el dueño restablece la de su personal; la plataforma restablece la del dueño con un enlace de un solo uso que vence en 1 hora. La versión 1 no envía correos.
- La sesión dura 30 días con "Mantener abierta en este equipo" y 12 horas sin esa opción. En una tableta vinculada dura 18 horas desde el último uso, para cubrir turnos que cruzan la medianoche. Siempre se puede cerrar a distancia.
- Cambiar la contraseña cierra las demás sesiones de esa persona.

### 3.4 PIN opcional

- Cada persona crea el suyo **después** de haber entrado al menos una vez, o el dueño se lo asigna. Son 4 dígitos y se rechazan los obvios (`1234`, `0000`).
- **Solo funciona en equipos ya vinculados al negocio.** Desde cualquier otro lugar se pide usuario y contraseña.
- Se usa así: tocas tu nombre y luego tu PIN. En tableta el teclado está siempre a un lado, apagado hasta elegir el nombre; en celular sale desde abajo.
- Vender nunca vuelve a pedir PIN. Solo se pide al iniciar, al tocar "Cambiar persona" y para lo delicado: corte, sacar dinero y devoluciones.
- Si el negocio no activa el PIN, en esos momentos se pide la contraseña.
- Esta confirmación la pide la pantalla y no cambia la sesión. El servidor revisa por su cuenta el permiso y que la persona haya entrado en esa tableta.
- Cinco fallas bloquean 15 minutos a esa persona en ese equipo.
- Con PIN se consultan los cortes. Para personal, pantallas y ajustes se pide la contraseña.

### 3.5 Permisos

| Puede | Dueño | Encargado | Caja | Cocina |
|---|:-:|:-:|:-:|:-:|
| Tomar pedidos, cobrar y entregar | Sí | Sí | Sí | No |
| Marcar hecho y responder solicitudes | Sí | Sí | Sí | Sí |
| Editar o cancelar un pedido | Sí | Sí | Sí | No |
| Devolver dinero | Sí | Sí | Según ajuste | No |
| Abrir caja y hacer corte | Sí | Sí | Si se le da permiso | No |
| Ver la diferencia del corte | Sí | Sí | Según ajuste | No |
| Sacar o meter dinero | Sí | Sí | Sí, con motivo | No |
| Marcar agotado y contar insumos | Sí | Sí | Sí | Sí |
| Menú, fotos, insumos, proveedores y horarios | Sí | Sí | No | No |
| Cortes guardados y reportes | Sí | Sí | No | No |
| Personas, equipos, ajustes y plan | Sí | No | No | No |

"Según ajuste" vale para todo el negocio. **Abrir caja y hacer corte se da por persona**, en Personal: quien trabaja en caja no lo tiene hasta que el dueño lo marca.

Todo movimiento de dinero guarda quién lo hizo, desde qué tableta y si esa persona había entrado con su PIN o contraseña.

El servidor revisa el permiso en cada operación. Esconder un botón no cuenta como protección.

### 3.6 Aislamiento entre negocios

Son varias barreras. Si una falla, la siguiente detiene el error.

| Dónde | Qué se hace |
|---|---|
| Identidad | El `business_id` sale de la credencial firmada. Si llega en la dirección o en el cuerpo, se ignora. |
| API | Filtro global por `business_id` en EF Core. |
| Base de datos | Seguridad por fila (RLS) en PostgreSQL. Cada transacción fija el negocio con `set_config('app.business_id', …, true)`. |
| Rol de conexión | La app usa el rol `app_runtime`, creado por SQL, que no es dueño de las tablas y **no tiene `BYPASSRLS`**. El rol administrador que entrega Neon sí se salta RLS, por eso solo se usa en migraciones. |
| Consultas sin negocio | Solo seis, como funciones de la base que regresan lo mínimo: en qué negocios trabaja quien acaba de poner su contraseña, la tele que recoge su credencial, a qué negocio corresponde el enlace de un cliente, qué avisos quedaron pendientes al reiniciar (solo negocio y hora), el borrado diario de datos viejos, que no regresa nada, y la lista del panel de plataforma: nombre, plan y última actividad, solo con una sesión de plataforma vigente. Una prueba falla si aparece otra. |
| Relaciones | Llaves foráneas compuestas `(business_id, id)`. La base rechaza ligar un producto de un negocio con un pedido de otro. |
| Tiempo real | El servidor asigna el grupo a partir de la credencial. El equipo no puede pedir unirse a otro. |
| Enlace del cliente | `/{negocio}/p/{token}`. Se validan los dos juntos: un token correcto con otro negocio responde "No encontramos este pedido". |
| Cliente anónimo | Su identificador es distinto en cada negocio. La misma persona en dos tiendas son dos clientes sin relación. |
| Avisos | Cada negocio tiene **sus propias llaves de envío (VAPID)** y su propia suscripción por dirección. Una suscripción de un negocio no acepta avisos firmados por otro. |
| Fotos | Cada archivo vive bajo `b/{businessId}/`. El servidor decide la ruta. |
| Datos en la tableta | Al desvincular un equipo o cambiarlo de negocio se borra su base local completa. |

**Prueba permanente de aislamiento:** con dos negocios sembrados, un recorrido automático llama a **todos** los endpoints, comandos y grupos de tiempo real del negocio A usando identificadores del negocio B. Debe fallar siempre. Un endpoint nuevo sin esta prueba detiene la integración continua.

---

## 4. Pantallas

La app del negocio es una sola. Según el equipo y la persona, abre lo que le toca. **Todas funcionan en tableta acostada, tableta parada y celular desde 320 px**; en la sección 17 está qué control se usa en cada equipo.

### 4.1 Vincular una pantalla

- **Tableta:** el dueño entra con su usuario y contraseña, y elige "¿Qué será esta tableta?": Mostrador, Cocina o Administración. El equipo guarda su propia credencial y no la vuelve a pedir.
- **Tele:** muestra un código de 6 dígitos que vence en 10 minutos. El dueño lo captura en Administración → Pantallas. No se escribe nada con el control remoto. El código no basta para recoger la credencial: la tele además presenta un secreto que solo ella recibió.
- Una tele solo puede ser tele: no recibe la lista del personal ni acepta PIN.
- La app instalada en una tele abre directo en su código: ahí nadie tiene que escribir una contraseña con el control remoto.
- Un equipo que enciende sin internet y sin nada guardado vuelve a intentar solo cada 10 segundos.

### 4.2 Barra superior del negocio

Siempre visible en Mostrador, con "Tomar pedido", "Abiertos" y "Caja". En celular esas tres van abajo, al alcance del pulgar. Además lleva: nombre del negocio, persona en turno, "Cambiar persona", "Insumos" con el número de avisos (solo cuando hay alguno) y conexión. Si Cocina lleva más de 30 segundos sin responder, dice "Cocina sin conexión".

### 4.3 Abrir caja

Es lo primero que aparece cuando no hay un día abierto. No se puede vender sin abrir. La abre el dueño, el encargado o alguien de caja con ese permiso, y tiene que haber entrado en esa tableta: queda guardado quién puso la caja chica. A los demás les dice "Falta abrir caja. Pídelo a Ana o Luis".

1. "¿Con cuánto abres?" Si en el corte anterior se dejó dinero, lo propone: "Dejaste $500 en caja. ¿Está completo?" con **"Sí, $500"** y "Contar".
2. "Contar" abre el contador (sección 4.8): se tocan billetes y monedas, y el total se suma solo.
3. "Abrir caja". A partir de ahí el primer pedido es el 1.

**Los mostradores que hagan falta.** Todos venden en el mismo día y comparten una sola caja: basta con abrirla en uno.

### 4.4 Tomar pedido (Mostrador)

- **Las categorías van en una columna que crece hacia abajo**, cada una con su dibujo. Son las que ponga cada negocio. La primera es siempre **"Todo"**, que muestra el menú completo y no se va al deslizar; las demás **filtran**: se ven solo sus productos. La elegida queda marcada. Con seis o más categorías la columna se hace más compacta, y si aun así no caben, se desliza.
- **Los productos** van en tarjetas con **foto grande**, nombre y precio, agrupados por categoría. El orden lo decide el dueño y **nunca cambia solo**, para que la mano aprenda dónde está cada cosa. Cada tarjeta dice cuántos lleva el pedido.
- **En tableta, un toque agrega el producto**, con lo más común ya elegido. Si lleva opciones, se ven a la derecha, en el lugar del pedido, y cada cambio se guarda al tocarlo. Nada tapa el menú: para agregar otro producto se toca, sin cerrar nada antes. "Listo" regresa al pedido.
- **En celular**, donde no hay lugar a un lado, las opciones salen en una hoja desde abajo con "Agregar $75" siempre a la vista. Lo que no tiene opciones obligatorias entra con un toque.
- **El pedido**, con miniaturas, está a la derecha en tableta. En celular se dobla en una barra abajo ("3 productos") que se abre al tocarla. "Cobrar $185" siempre está a la vista.
- Cada renglón del pedido trae "−" para quitarlo. Tocar el renglón permite cambiarlo o duplicarlo.
- "Deshacer" sale sobre el nombre del negocio, sin tapar ningún botón.
- Los agotados se ven apagados, con la palabra "Agotado".
- El botón "Marcar agotado" está a la vista. No hay gestos escondidos ni toques prolongados. **Se apaga solo** a los 10 segundos sin tocar nada, o si llega otra persona: si alguien olvida "Listo", lo siguiente que toque se vende en vez de quedar agotado.
- Si el dueño quita del menú algo que ya está en el pedido, **el renglón lo dice en rojo** y Cobrar pide quitarlo por su nombre: "Quita Elote entero: ya no está en el menú". Lo mismo con una opción, y al editar un pedido.
- Un aviso largo que no cabe en el hueco de la barra crece hacia donde haya lugar: siempre se lee completo. Puede encimarse a un botón unos segundos, pero el botón se puede tocar.

**Meta:** tres productos cobrados en efectivo en 10 toques o menos. Hoy son 6 en tableta acostada, y 9 en tableta parada o celular.

### 4.5 Cobrar (una sola pantalla)

Ocupa toda la pantalla, porque es un paso y no un aviso. "Pedido" regresa sin perder el nombre ni lo que ya se tocó.

1. **Nombre del cliente**, con "Sin nombre" al lado. Es lo único que se escribe.
2. **¿Cómo paga?** Efectivo (ya elegido), Tarjeta o Transferencia. "Dividir pago" queda como opción secundaria.
3. **Efectivo: "¿Con cuánto paga?"** Botones "Exacto", $50, $100, $200, $500 y $1,000 que se suman al tocarlos, **cada billete con su color real**, y "Otra cantidad" con teclado en pantalla. Al instante muestra en grande: **"Dale $15 de cambio"**. Si falta dinero dice "Faltan $35" y no deja continuar.
4. **Tarjeta:** "Cobra $185 en tu terminal" y el botón "Ya pasó".
5. **Transferencia:** "Revisa que ya cayó" con "Ya cayó" o "Revisar después". Lo segundo queda en una lista que se resuelve antes del corte.
6. **"Enviar a cocina"**. Alternativa secundaria: "Paga al recoger".

Al enviar salen dos pantallas, porque son para dos personas:

1. **Para quien cobra, solo si hay cambio:** "Dale $70 de cambio" en grande, con "Mostrar QR" y "Siguiente pedido" por si el cliente no lo quiere.
2. **Para el cliente, a pantalla completa:** su QR, su nombre y su número de pedido. Nada más: ni dinero ni datos de la tienda. Un visor de cámara enfoca el código, una luz lo recorre y un celular dibujado se acerca y abre el pedido; así se entiende que hay que escanearlo sin leer nada.

Se cierran con "Siguiente pedido" o solas, a los 20 segundos. Recién abiertas no se cierran, para que un doble toque no se lleve el cambio ni el QR. La luz va detrás de los cuadros: el código se puede leer en cualquier momento de la animación.

### 4.6 Abiertos

- La lista va en grupos: **listos para entregar**, **en cocina** (o "por preparar", si no hay pantalla de cocina) y **falta cobrar o devolver**. En cada uno, del más antiguo al más nuevo.
- Cada tarjeta: número, nombre, **miniaturas de sus productos**, minutos, avance ("2 de 3 listos"), total y, si aplica, "Debe $55", "Devuelve $20" o "Revisa la transferencia".
- **Se toca toda la tarjeta para ver el pedido.** Aparte lleva un solo botón, el de lo que sigue: "Entregar" si está listo, "Cobrar y entregar" si además debe, "Cobrar" o "Devolver".
- **En tableta el pedido se ve a un lado de la lista** y se pasa de uno a otro sin cerrar nada. En celular sale en una hoja desde abajo, con el botón principal siempre a la vista.
- El pedido abierto muestra sus productos y trae "Editar", "Ver QR" (la misma pantalla para el cliente), "Cancelar pedido" y su **"Historial"**: qué se hizo, a qué hora, quién y desde qué pantalla. Una transferencia pendiente se contesta ahí mismo. Un producto o un pedido cancelado se recupera durante 60 segundos.
- Si el negocio no tiene pantalla de cocina, el mostrador marca los pedidos con "Ya está listo". Con cocina, ese botón no aparece.
- Un pedido cancelado que ya estaba pagado **sigue aquí** hasta registrar la devolución.
- **"Terminados"** guarda los entregados y cancelados del día, con el último primero. Desde ahí se deshace una entrega o se devuelve un producto.
- **"Escanear QR"** abre la cámara y, al leer el código que enseña el cliente, abre su pedido con lo que falta cobrar y "Entregar". Es para quien ordenó desde la app, pero lee el enlace de cualquier pedido. Escanear no cambia nada del pedido: entregar y cobrar siguen siendo un toque aparte.
  - Reconoce el pedido con lo que la tableta ya tiene, así que funciona sin internet.
  - Si no se puede abrir lo dice y sigue mirando, sin tocar nada: "Ya se entregó a las 7:40 p.m. Lo entregó Caro.", "Está cancelado" y el motivo, "todavía espera respuesta", "No está entre los pedidos de hoy" o "Ese pedido no es de esta tienda". De otra tienda no enseña ni el nombre.
  - Trae "Cambiar cámara" si hay más de una, y cada tableta recuerda la suya. Se apaga tras un minuto sin leer nada, al cerrar y al salir de la app.
  - **Nunca es obligatorio:** sin cámara o sin permiso, el pedido se busca por su número, como siempre. En una pantalla sin cámara el botón no aparece.
- Si el negocio no tiene pantalla de cocina, o se quedó sin conexión, las solicitudes de clientes se contestan aquí.

### 4.7 Editar un pedido ya enviado

Se abre el mismo pedido en la pantalla de tomar pedido, con el aviso "Editando el 43 de Ana". En celular se abre ya desplegado, con "Agregar productos".

| Situación | Qué se puede |
|---|---|
| Producto sin hacer | Cambiar opciones, duplicar o quitar |
| Producto hecho | Solo quitar, con motivo: "Salió mal", "Ya no lo quiso" u "Otro". Cuenta como merma. |
| Pedido listo | Agregar. Regresa a cocina. |
| Pedido entregado | Deshacer la entrega durante 60 segundos. Después, "Devolver" un producto, con permiso para devolver dinero. |

Al guardar se muestra cada cambio con su precio y la diferencia, antes de confirmar:

- "Cobra $25 más", o "Falta cobrar $80" si ya debía: se cobra ahí mismo o con "Guardar sin cobrar". **No se puede entregar mientras falte dinero.**
- "Devuelve $20": con "Guardar y devolver" sigue la devolución. Sin permiso para devolver, dice quién puede hacerlo.
- "Cuesta lo mismo": solo se guarda.

Reglas al editar:

- Se respeta el precio con el que ordenó, aunque el menú haya subido.
- Si cocina termina un producto mientras se edita, su cambio pendiente se descarta, dice "Hecho" y un aviso explica por qué regresó al pedido. Para quitarlo hay que decir el motivo.
- Quitar todos los productos es cancelar el pedido, y pide su motivo.
- Los cambios sin guardar siguen ahí al ir a otra pantalla y volver. "Descartar" se puede deshacer.

Todo cambio queda en el historial del pedido: quién, qué y a qué hora.

Cancelar todo el pedido también pide motivo: "Ya no lo quiso", "Tardó mucho", "Se hizo por error" u "Otro".

### 4.8 Dinero y corte

**Durante el día:** "Sacar dinero" y "Meter dinero", con motivo de botón: "Pago a proveedor", "Hielo o insumos", "Para ir a comprar", "Retiro del dueño", "Cambio" u "Otro". Los tres primeros preguntan a quién y qué llegó, para que el proveedor y los insumos queden al día (sección 7). Al meter dinero los motivos son "Cambio", "Lo puso el dueño" u "Otro". "Registrar compra" anota qué llegó y saca de la caja lo que costó, en un solo paso (sección 7).

**"Otro" está en todas las listas de motivos.** Al tocarlo se abre un campo para escribirlo con sus palabras, hasta 200 letras. Se guarda con sus palabras y así aparece en el corte. Los saltos de línea, tabuladores y espacios de sobra se quitan solos, igual que en el nombre del cliente: un texto pegado nunca detiene una venta.

**Meter, sacar y registrar compra van primero.** "Hacer corte" se usa una vez al día, así que está al final y no es naranja.

**El contador** muestra cada billete y moneda con su color. En tableta el teclado está siempre a un lado: se escribe cuántos hay y "Siguiente" pasa a la que sigue. En celular sale al tocar la cantidad. También se suma y se quita de uno en uno.

**Hacer corte:**

1. Lista lo que impide cerrar: pedidos abiertos, saldos y transferencias por revisar, cada uno con su botón para resolverlo.
2. **Cuenta el efectivo** tocando billetes y monedas. Todavía no se muestra lo esperado, para que el conteo sea honesto.
3. Captura el total de la terminal y confirma las transferencias.
4. Muestra el resultado: "Cuadra exacto", "Sobran $20" o "Faltan $35", por cada forma de pago. Se puede volver a contar las veces que haga falta.
5. Si hay diferencia, pide un motivo de botón: "Di mal el cambio", "Faltó registrar un gasto", "No sé" u "Otro".
6. "¿Cuánto dejas para mañana?" Será la caja chica propuesta al abrir.
7. "Cerrar el día". Muestra el resumen y termina la jornada.

**"Atrás" está en los cinco pasos** y regresa al anterior sin borrar lo que ya se capturó, también después de ver si cuadró. Nadie se queda atorado. La transparencia no depende de impedir que se corrija: del efectivo se guardan el **primer conteo**, hecho sin ver lo esperado, y el **último**, que es el que vale. El dueño ve los dos en el corte.

**No se saca más dinero del que hay.** La app dice "En la caja no hay tanto dinero", sin decir cuánto debería haber, para no arruinar el conteo del corte. Lo que se sacó sin internet se registra siempre, porque ya pasó.

**Si otra persona ya cobró o devolvió**, la hoja abierta se cierra y lo dice: "El pedido 12 ya se cobró".

**Todo corte queda guardado para siempre** en Administración → Cortes, por mes. Ahí se ve:

- Quién abrió, con cuánto, quién cerró, a qué hora y desde qué tableta.
- Lo esperado y lo contado por forma de pago, el motivo si no cuadró y lo que se dejó en caja.
- Cuánto cobró cada persona y cada tableta.
- Cada cobro, con lo que se recibió y el cambio; cada devolución, y cada entrada o salida de dinero con su motivo.
- "Precios distintos al menú", si los hubo: qué producto, cuánto se cobró, cuánto decía el menú, quién y desde qué tableta.

Nadie puede borrar ni cambiar un corte: lo impide la propia base de datos. El día abierto también se consulta, pero sin adelantar lo esperado, para que el conteo siga siendo honesto. Lo que se hizo sin internet y no se pudo confirmar dice "Sin confirmar".

Si el día lleva más de 20 horas abierto, pregunta una vez: "¿Sigue siendo el mismo día?" con "Sí, seguir" y "Hacer corte". **Nunca corta solo.**

### 4.9 Cocina

- Fondo oscuro para descansar la vista. Tarjetas del más antiguo al más nuevo: número grande, nombre, minutos y productos con miniatura. En celular, una por renglón.
- Cada producto ocupa un renglón completo de al menos 64 px. Tocarlo lo marca hecho; volver a tocarlo lo desmarca.
- Las opciones van en su propio renglón, en letra grande. Lo que se **quita** ("Sin chile") lleva icono y texto, porque es donde más se equivocan.
- Al marcar el último, el pedido pasa a listo, sale de la lista y aparece "Deshacer". Cuando la lista se acomoda, los toques se ignoran un instante para que un doble toque no marque el pedido de abajo.
- Lo agregado dice "Agregado"; lo editado dice "Cambió" con el antes y el después; lo cancelado aparece tachado con "Cancelado" hasta que se toca "Enterado".
- Arriba de todo, las solicitudes de clientes: "45 Mariana quiere agregar: Elote en vaso, Chico", con "Aceptar" y "No se puede". Rechazar pide motivo de botón: "Ya está empacado", "Se acabó", "Ya vamos a cerrar" u "Otro".
- Un pedido cancelado completo se quita con un solo "Enterado". Si cocina ya había terminado todo, no aparece.
- **"Ver: Todo"** abre las categorías, con cuántos pedidos esperan en cada una, para que cada quien vea su parte. Es un botón y no una fila de filtros porque se elige una vez y se queda. El filtro se recuerda en ese equipo. Al terminar lo suyo dice "tu parte está lista"; el pedido pasa a listo cuando todos terminan. En ese aviso un nombre larguísimo se acorta, para que siempre se lea qué pasó.
- "Agotado" marca desde cocina lo que se acabó, ordenado por categoría.
- A partir de `late_minutes` (15 por omisión) el tiempo se pone rojo y dice "Tarde".
- Sonidos distintos para pedido nuevo, cambio y solicitud. El volumen se ajusta con botones, se recuerda en ese equipo y cada sonido se puede probar. No suena por lo que hace la misma cocina ni, con un filtro puesto, por lo de otros.
- Los navegadores no dejan sonar nada hasta el primer toque. Mientras tanto, la pantalla lo dice.
- Cocina nunca recibe dinero, enlaces ni caja.

### 4.10 Tele, Google TV, 1920×1080

- Dos zonas: **Preparando** y **Listos**, con número enorme y nombre, cada pedido en su placa. Nada se ve como botón, porque la tele no se toca. Un nombre largo se achica antes de cortarse. Lleva el nombre y logo del negocio y, mientras está abierto, hasta qué hora.
- Sin nadie a quien llamar, Listos enseña antojos y dice "Cuando esté tu pedido, aquí sale tu número".
- Al pasar a listo, el pedido ocupa la pantalla 6 segundos con un sonido y luego entra a su columna. Si varios quedan listos casi juntos, se anuncian hasta 3 en la misma pantalla.
- No anuncia lo que quedó listo hace más de 2 minutos, por ejemplo al encender o al volver la conexión. Si Cocina deshace, el anuncio se quita.
- Si no caben, las páginas rotan cada 8 segundos: 6 en cada zona. Los listos van del más nuevo al más viejo, así que el recién anunciado siempre está en la primera.
- El negocio puede apagar los nombres en Ajustes. Entonces los números se acomodan en columnas y caben más.
- Tras 30 segundos sin conexión muestra "Pregunta en el mostrador" en lugar de datos viejos, y vuelve sola. Al salir del reposo tampoco enseña lo anterior: primero pregunta.
- No depende del aviso en vivo: además pregunta cada 10 segundos.
- No requiere control remoto después de vincularse. Si se le permite en los ajustes de la tele, la app se abre sola al encenderla.
- Se lee a 5 metros en una tele de 43 pulgadas o más. Todo se mide en proporción a la pantalla, también si está en vertical, y deja 5% libre en las orillas porque algunas teles las recortan.
- En una computadora conectada a la tele, el navegador puede bloquear el sonido: la pantalla pide un clic, una sola vez.

### 4.11 Cliente, celular

Se detalla en la sección 9.

### 4.12 Administración

Funciona en tableta, computadora y celular. Requiere internet.

- Las secciones van a la izquierda; en celular, abajo: las cuatro de diario y "Más".
- **La acción principal va arriba a la derecha, junto al título**, y se queda ahí al bajar. No flota sobre la lista, porque taparía lo que hay debajo.
- **Se agrega donde se está viendo:** cada categoría del menú y cada día de turnos tienen su "+", y el formulario abre con eso ya elegido.
- **"Guardar" siempre está a la vista** al pie del formulario. En Ajustes sale solo si algo cambió.
- Se toca el renglón completo, no un cuadrito ni un "Editar". Lo que quita algo es un botón rojo, lejos de "Guardar".
- Una flecha a cada lado de la fecha cambia de día, semana o mes.
- Desde 10 productos, el menú tiene buscador. Encuentra por nombre o categoría, sin importar acentos.

| Sección | Contenido |
|---|---|
| **Hoy** | Venta del día, pedidos abiertos, insumos por revisar y quién está trabajando. Con la caja cerrada muestra el último día |
| **Menú** | Categorías, productos, opciones, precios, costos, orden y fotos (sección 6) |
| **Insumos** | Cuatro pestañas: Existencias, Cantidades, Compras y Proveedores (sección 7) |
| **Personal** | Tres pestañas: Personas, Turnos y Asistencias (sección 8). El encargado ve las dos últimas |
| **Horario** | Días y horas en que abre el negocio, y días especiales (sección 8) |
| **Reportes** | Ventas, cortes y tiempos (sección 15) |
| **Ajustes** | Negocio, logo, nombres en la tele, pantallas vinculadas, avisos, permisos opcionales y plan. El logo no se recorta: si no es cuadrado se completa con blanco |

---

## 5. Reglas del negocio

### Estados del pedido

`open` → `ready` → `delivered`, y `cancelled` desde `open` o `ready`.

- Un producto **cuenta** si no está cancelado y no es una solicitud pendiente o rechazada.
- El pedido está `ready` cuando todos los productos que cuentan están hechos y no hay solicitudes pendientes.
- Si a un pedido `ready` se le agrega algo, regresa a `open`.
- Si se cancelan todos sus productos antes de entregarlo, pasa a `cancelled`. Si queda una solicitud del cliente sin responder, espera en `open`.
- Una cancelación sin motivo es la que ocurrió sola al quitar el último producto: se recupera deshaciendo ese producto. La que alguien pidió siempre lleva motivo.
- En un pedido `cancelled` ningún producto cuenta. Si ya estaba pagado, todo lo pagado queda como saldo a favor.
- Un pedido `delivered` conserva ese estado aunque después se devuelva un producto. La devolución quita el producto y registra el dinero en el mismo lote de comandos.
- El estado lo calcula **una sola función del dominio** después de cada comando. Ninguna pantalla lo decide.

### Día de venta

- Lo abre "Abrir caja" y lo cierra "Cerrar el día". Un negocio tiene como máximo uno abierto.
- Su nombre es la fecha local en que se abrió. Si se abren dos en la misma fecha, el segundo dice "26 dic (2)".
- Todo pedido, pago y movimiento pertenece al día abierto en ese momento, sin importar la hora.
- No se cierra con pedidos abiertos o listos, saldos pendientes ni transferencias por revisar.
- Abrir y cerrar con internet exige que esa persona haya entrado en esa tableta. Sin internet se acepta y queda "Sin confirmar".
- Un día cerrado no se modifica ni se borra. Una corrección posterior se registra en el día abierto, con referencia al pedido original.

### Número de pedido

- Empieza en 1 con cada apertura.
- Lo asigna la tableta de mostrador, para vender sin internet. Puede haber **los mostradores que quieran** y todos siguen la misma cuenta.
- El servidor exige que no se repita en el día, contando la letra. Si choca, asigna el siguiente, regresa el corregido y la tableta avisa: "El pedido 12 ahora es el 13".
- Sin internet y con más de un mostrador, el número lleva la letra de la tableta: "B12". Así dos clientes nunca oyen el mismo (sección 13). La letra se asigna al vincular la tableta y no se repite entre los mostradores activos del negocio.

### Dinero

- Saldo del pedido = productos que cuentan − pagos + devoluciones.
- Un producto conserva el precio del momento en que se pidió, aunque el menú cambie.
- No se entrega con saldo pendiente sin registrar el pago, ni con saldo a favor sin registrar la devolución.
- El pago en efectivo guarda lo recibido y el cambio. A la caja solo entra el importe del pedido.
- No se cobra más de lo que falta ni se devuelve más de lo que hay a favor.
- Una transferencia por revisar cuenta como pagada. Si al revisarla no cayó, se anula y el pedido vuelve a deber.
- Después de devolver el dinero ya no se puede deshacer esa cancelación.
- La devolución cuenta en el día en que se hace. Si hoy se devuelve con tarjeta algo cobrado ayer, el total de tarjeta de hoy puede quedar en negativo, y el corte lo acepta.
- El precio de lo que pide un cliente desde su celular lo calcula el servidor. Nunca se acepta uno enviado por esa página.

**Efectivo esperado en el corte:**

```text
  caja chica
+ pagos en efectivo
− devoluciones en efectivo
+ dinero que entró
− dinero que salió
= lo que debe haber
```

Tarjeta y transferencia se comparan por separado: pagos menos devoluciones de cada método contra lo capturado.

### Lugar en la fila

"Van N antes que tú" = pedidos `open` del mismo negocio y del mismo día, creados antes que el suyo.

### Agregados desde el celular

- Solo mientras el pedido está `open`. Máximo 5 solicitudes pendientes por pedido.
- Se pagan al recoger. El dueño puede apagar esta función en Ajustes: "Clientes pueden pedir más desde su celular".
- No es un comando de tableta, pero pasa por el mismo turno, las mismas reglas y el mismo historial. Lleva un `requestId`: si se corta la señal y se repite, no se pide doble.
- Solo se acepta si algún mostrador dio señal en el último minuto. Si no: "Pídelo en el mostrador".
- En el historial del pedido aparece como "Desde su celular".

### Pide y recoge

Lo que alguien ordena desde la app es una **solicitud**, no un pedido. Vive aparte hasta que la tienda la acepta: no lleva número, no llega a cocina, no cuenta en la fila, en la caja ni en los reportes.

`pending` → `accepted`, `rejected` (la tienda no pudo), `expired` (nadie contestó) o `cancelled` (el cliente se arrepintió).

- **Se puede pedir solo si** la tienda aparece en Antojo Listo, el dueño encendió "Recibir pedidos por la app", está en horario, tiene la caja abierta y algún mostrador dio señal en el último minuto. En práctica no.
- Lleva de 1 a 20 productos, un nombre y un **teléfono de 10 números, obligatorio**. El precio lo calcula el servidor; si no coincide con lo que vio el cliente, no se manda y se le enseña el nuevo.
- **La tienda tiene 5 minutos.** Después se cancela sola y se le avisa al cliente. Al cortar la caja se rechazan las que falten: "La tienda ya cerró".
- **Al aceptarla** se dice en cuántos minutos queda (de 5 a 120), toma el siguiente número y entra a cocina como cualquier pedido, con lo que falta por cobrar. Conserva el enlace, así que el cliente no cambia de página. Quien acepta queda como quien tomó el pedido.
- **Antes de aceptar, la tienda puede llamar para confirmar.** Mostrador enseña el teléfono en grande, porque muchas tabletas no hacen llamadas y se marca desde otro aparato, y dice "Es la primera vez que te pide. Llámale para confirmar antes de aceptarlo" o "Ya te ha recogido 3 pedidos". Es un consejo, no un candado. No se manda un código por mensaje porque cada SMS cuesta.
- Rechazar pide motivo de botón: "No contestaste el teléfono", "Hay mucha gente", "Se acabó algo", "Ya vamos a cerrar" u "Otro". El cliente lo lee. Si era broma, ahí mismo se le deja de recibir.
- Se contesta en Mostrador y con internet: sin él, el cliente no se enteraría.
- **El aviso sale y suena en toda la tableta de Mostrador**, no solo al vender: en Inicio, en Administrar y en "¿Quién eres?". Va al pie de la página sin tapar nada, y se contesta ahí mismo sin perder lo que se estaba haciendo. Con la tableta en reposo dice "Pidieron por la app", sin nombre ni teléfono, y hay que entrar para contestar.
- **Con la caja abierta la pantalla no se apaga sola** mientras la app esté a la vista.
- **Con la pantalla apagada, en otra aplicación o con la app cerrada, la tableta suena igual** (solo la app instalada, con Firebase Cloud Messaging). Se porta como una llamada: prende la pantalla, repite el timbre hasta que alguien contesta o se acaban los 5 minutos, y el letrero se queda arriba aunque estén en otra aplicación. Al tocarlo se abre ese pedido. Si el pedido llegó con la app a la vista y dejan de verla sin contestar, el timbre sigue en la tableta. Si nadie había entrado, primero pide el PIN. Cuando otro equipo contesta o el cliente se arrepiente, se calla. Con bloqueo de pantalla, el aviso se ve y suena, pero la app no se abre hasta desbloquearla.
- **El timbre dura los 5 minutos completos en su archivo.** Pedirle a Android que repita uno corto no sirve: una Lenovo con Android 10 lo callaba a las 10 milésimas. "Se quedó un pedido sin contestar" suena una sola vez y tiene su propio volumen en los ajustes de Android.
- **Solo se manda urgente a la tableta que lleva un minuto sin dar señal**, para sonar y para callarse. A la que está en uso no: si lo urgente no termina en un aviso en pantalla, Google deja de despertar a esa tableta.
- **Por Google solo pasa que hay un pedido**, el número interno y cuántos segundos quedan. Nunca el nombre, el teléfono, los productos, el dinero ni la tienda. El aviso tampoco los enseña, porque se ve con la pantalla bloqueada.
- **La tienda sigue recibiendo pedidos con la tableta dormida** si tiene sus avisos encendidos y ya se usó en este día de venta. Si uno se vence sin que nadie conteste, deja de recibir hasta que alguien abra la app, y la tableta lo dice: "Se quedó un pedido sin contestar". Así una tableta sin pila o sin internet solo le falla a un cliente. "Pedir algo más" sí necesita a alguien viendo el mostrador, porque se agrega sin preguntar.
- **Se encienden solos** al vincular el Mostrador. Desde Android 13 hay que permitirlo: si la tienda recibe pedidos por la app y no está permitido, Mostrador lo dice con "Activar avisos". En "Pantallas" se ve cuáles avisan apagadas.
- **Cada aviso lleva el equipo al que va.** Una tableta que cambió de tienda no hace caso de lo que le manden a la anterior, y al desvincularla su dirección se borra también en Google.
- En un navegador no se puede: ahí avisa mientras la página esté abierta, y al minuto sin señal los clientes ya no pueden ordenar.
- **Un pedido a la vez** por celular, por teléfono y por tienda, contando el que está por contestar y el que falta de entregar.
- **Quien no llega o hace bromas:** al cancelar o rechazar un pedido de la app se puede marcar que ya no se le reciban. Vale para su celular y para su teléfono: cambiar de navegador, borrar sus datos o usar otro celular con el mismo número no lo quita. El dueño ve a los bloqueados en Ajustes y los desbloquea. En el mostrador se les atiende igual.
- **El teléfono se borra con el corte de caja**, o a los dos días si la tienda no lo ha hecho. Solo lo ve Mostrador: nunca Cocina, la tele ni la página del pedido. Queda una huella por negocio, que no se puede leer ni comparar entre tiendas, para reconocer a quien ya vino. El bloqueo guarda esa huella y el nombre hasta un año.
- **Antes de mandarlo, el cliente ve** quién le vende, dónde se recoge, el teléfono si lo hay y el total. Se paga al recoger.
- **Para recogerlo enseña un QR.** Al aceptarle el pedido, su página muestra el código con su número en grande, hasta que se entrega. Lleva solo el enlace de su pedido, sin nombre ni teléfono. El mostrador lo escanea (4.6) y no se le da a otra persona que se llame igual.

---

## 6. Menú y fotos

### Productos y opciones

Tamaños y extras son lo mismo: **grupos de opciones**. Así cada negocio arma su menú sin pedir cambios al sistema.

| Grupo de ejemplo | Mínimo | Máximo | Efecto |
|---|:-:|:-:|---|
| Tamaño | 1 | 1 | Obligatorio. Abre la hoja con la opción predeterminada elegida. |
| Tipo de bolsa | 1 | 1 | Obligatorio |
| Toppings | 0 | 6 | Opcional |
| Quitar | 0 | 6 | Opcional. Se escribe "Chile" y en todas las pantallas se lee "Sin chile". |

Un grupo se comparte entre varios productos. Cambiarlo una vez lo actualiza en todos.

**Todo se arma desde el producto.** Al agregarlo o cambiarlo, ahí mismo se crean o se cambian sus opciones y su categoría, sin salir ni perder lo que ya se escribió. Cada grupo muestra lo que trae: "Chico, Grande +$25". Si otros productos usan esas opciones, lo dice y deja elegir:

- **"Cambiar en todos"**: el cambio se ve en todos los que las usan.
- **"Solo en este"**: se hace una copia para ese producto, que gasta los mismos insumos, y los demás se quedan igual.

**Costo.** Es opcional: lo que se gasta en hacer uno. Con el precio, la app dice "Te quedan $41.50 por cada uno" o "Pierdes $5 por cada uno". Va de $0 a $10,000 y solo se ve en Administración: no se manda a las tabletas ni a la página del cliente.

### Fotos: rápidas y automáticas

La meta es **de la cámara a la tarjeta en menos de 5 segundos** con 4G. La persona solo toma la foto y confirma.

| Paso | Dónde | Qué pasa solo |
|---|---|---|
| 1. Elegir | Celular o tableta | "Tomar foto" o "Elegir fotos" (varias a la vez) |
| 2. Preparar | En el equipo | Endereza, recorta al centro en cuadrado, reduce a 1200 px y convierte a WebP, o a JPG si el equipo no sabe guardar WebP. Pasa de varios MB a menos de 400 KB antes de subir. |
| 3. Revisar | En el equipo | Avisa si está borrosa, oscura o muy chica |
| 4. Subir | Directo a Cloudflare R2 | Enlace firmado de un solo archivo, válido 5 minutos. No pasa por la API. |
| 5. Validar | API | Comprueba que de verdad sea una imagen, su tamaño y dimensiones. Publica una copia nueva, sin ubicación ni datos de la cámara. |
| 6. Generar | API | Tres medidas WebP (160, 320 y 640 px) y el color dominante para mostrar mientras carga. De una foto acostada, además dos a lo ancho (640 y 1280 px) para la portada de la tienda |
| 7. Publicar | Cloudflare | Nombre único por foto, dentro de la carpeta del negocio, y caché de 1 año. Cambiar la foto crea otro nombre, así nunca se ve la vieja. |
| 8. Guardar | Tabletas | Se descargan solas y quedan en el equipo. Abren al instante y sin internet (Fase 6). |

Reglas:

- Se aceptan JPG, PNG, WebP y HEIC (este último, si el equipo lo puede convertir). Máximo 15 MB el original.
- Se rechaza lo que no sea imagen o mida menos de 600 px por lado: "La foto es muy chica. Toma otra."
- Borrosa u oscura solo avisa: "Salió oscura. ¿Tomar otra?" con "Tomar otra" y "Usar esta".
- **Carga en grupo:** se eligen todas las fotos juntas y se toca a qué producto va cada una. Muestra "Te faltan 6". Se puede seguir tocando mientras las demás suben, y si una falla se repite con un toque.
- Sin foto, la tarjeta usa un dibujo según el nombre del producto y, si no hay uno, el de su categoría. Es el mismo en todas las pantallas. Nunca queda un hueco vacío. Los dibujos también se guardan un año: si uno cambia, se sube con otro nombre.
- Dos espacios de almacenamiento: uno privado para lo recién subido, que se vacía solo a las 24 horas, y uno público solo con fotos ya validadas.

---

## 7. Insumos y proveedores

### Cómo funciona

1. El negocio da de alta sus insumos: vasos, elote, queso, crema, bolsas de papas. Se miden por pieza, por peso o por líquido, con cuánto tiene y el mínimo. Se guarda en piezas, gramos o mililitros, y en pantalla se lee y se escribe como sea más cómodo: kg, litros o "bolsa de 5 kg".
2. Indica **aproximadamente** cuánto lleva cada producto y cada opción. Ejemplo: elote chico usa 1 vaso, 150 g de elote y 30 g de crema; "Grande" suma 80 g de elote. Las opciones de "Quitar" restan lo suyo: "Sin crema" no gasta crema.
3. Cuando cocina marca un producto como hecho, el sistema descuenta solo.
4. Al llegar al mínimo, avisa y **pide verificar**.

Un producto sin cantidades capturadas sigue vendiéndose igual. Simplemente no se calcula, y la app lo dice en lugar de inventar.

### Cálculo

- **Existencia estimada** = último conteo + compras − usado − merma.
- **Disponible** = existencia estimada − lo que necesitan los pedidos abiertos.
- **Alcanza para** = el insumo que primero se acaba, dividido entre lo que usa el producto. Se muestra siempre con "aprox."
- Hay alerta cuando lo disponible llega al mínimo (`low`) o a cero (`out`).
- **Merma** es lo que ya se había preparado y luego se quitó o se canceló. Desmarcar un producto regresa exactamente lo que descontó, aunque la receta haya cambiado mientras tanto.
- Un conteo manda sobre lo anterior. Si después llega una venta hecha sin internet **antes** de ese conteo, queda en el historial pero no vuelve a descontar.
- Lo calcula solo el servidor, en la misma transacción que el pedido. Los pedidos de práctica también descuentan; al terminar de practicar conviene contar.

### La alerta la confirma una persona

> **Quedan unos 8 vasos.** ¿Es cierto?
> **[Sí, comprar]** **[Contar]** **[Después]**

- **Sí, comprar:** lo agrega a la lista de compras.
- **Contar:** teclado en pantalla. El número real reemplaza al estimado y la diferencia queda registrada.
- **Después:** no vuelve a molestar hasta el siguiente día de venta, salvo que llegue a cero.
- El aviso se quita solo si vuelve a haber suficiente. Lo que ya está en la lista de compras no se pregunta otra vez, salvo que llegue a cero.
- Si llega a cero, sugiere "¿Marcar agotado?" en los productos que lo usan. **Nunca los marca solo.**

El aviso aparece en Mostrador, Cocina y Administración, y se contesta desde cualquiera. En Cocina el botón "Insumos" está siempre, para poder contar aunque no haya avisos.

Se puede contar en la unidad de compra: "2 bolsas y media" en lugar de 12,500 g. Cada insumo guarda su historial: con cuánto se empezó, cada compra, y cada conteo con su diferencia, quién y cuándo.

### Proveedores y compras

Hay dos formas de surtirse, y al agregar un proveedor se elige cuál es:

| | "Viene a mi negocio" | "Yo voy a comprar" |
|---|---|---|
| Ejemplo | La cremería que trae el queso | City Club, Sam's Club, central de abastos, mercado |
| Qué se guarda | Quién atiende, teléfono y qué días viene | Dónde queda, con el mismo buscador y pin de la sección 9, teléfono y qué días se va. Las tiendas más conocidas se ponen de un toque |
| En la lista de compras | "Hoy viene" y "Pedir por WhatsApp" | "Hoy te toca ir", "Ver en el mapa" y "Mandar a quien va" |

- En las dos se guarda además qué se compra ahí, el último precio y una nota: número de socio, horario, compra mínima o forma de pago.
- Al elegir dónde comprar algo, salen primero quienes lo venden, con su último precio, y se marca el más barato.
- La lista de compras se agrupa por proveedor, y lo que toca hoy va primero. "Compartir" abre el menú del teléfono con el texto listo, o WhatsApp del propio usuario si lo prefiere. Es un enlace común: no usa cuentas de Meta.
- El último precio es el de la unidad de compra; si se compra suelto, el de una pieza, un kilo o un litro.
- Registrar una compra suma existencias, actualiza el último precio y quita de la lista lo que ya llegó.
- **Pagada con la caja:** se registra en el Mostrador, en Caja, y crea la salida de efectivo sola, para que el corte cuadre. Pide PIN o contraseña, como cualquier salida.

### Dinero que sale antes de saber qué se compró

Con prisa primero se paga y después se anota. "Sacar dinero" lo permite sin que la caja, los insumos y el proveedor se desfasen:

- Con "Pago a proveedor" o "Hielo o insumos" se toca a quién y se elige: **"Anotar qué llegó"** (ahí mismo; necesita internet), **"Sí, después lo anoto"** o **"Solo fue un pago"**, por ejemplo un adeudo.
- Con "Para ir a comprar" se toca a dónde van y siempre queda pendiente: al regresar se anota qué se compró y cuánto sobró.
- Lo pendiente sale en Caja y arriba de Insumos como **"Falta anotar"**, con quién sacó el dinero y cuándo, aunque sea de otro día. El corte lo recuerda antes de contar, pero nunca se detiene por eso.
- Al anotarlo se suman los insumos y se guarda el último precio, sin volver a sacar el dinero:

| Lo que costó | Qué se elige |
|---|---|
| Lo mismo que salió | Nada: queda listo |
| Menos | "Ya están en la caja" y entra lo que sobró, o "No regresan" |
| Más | "Salieron de la caja", con PIN, o "Se pagaron aparte" |
| No se compró nada | Todo regresa a la caja |

- El sobrante entra al día de venta que esté abierto cuando se recibe. Los cortes ya hechos no cambian.
- **Desde Administración** también se anota qué se compró, pero ahí no se mueve dinero: si sobró, queda "Faltan $13 por regresar" y se recibe en Mostrador, Caja, con el botón "Recibir".
- El historial de compras dice si algo no regresó o si se completó con otro dinero.
- Lo que se sacó en modo práctica deja de estar pendiente al tocar "Empezar prueba", y tampoco cuenta en los pagos.
- Cada proveedor enseña sus pagos: cuánto en los últimos 30 días, cuándo, quién sacó el dinero y si falta anotar algo.
- **Pagada aparte:** se registra en Administración y no toca la caja.

---

## 8. Personal y horarios

- **Persona:** nombre, foto o color, permiso, usuario opcional, PIN opcional y activa o no. No se borra; se desactiva, para conservar su historial.
- **Quién cambió sus permisos:** cada vez que alguien se agrega, cambia de puesto, recibe o pierde el permiso de abrir y cortar, o entra o deja de entrar a la app, se guarda qué cambió, quién lo hizo y cuándo. Se ve en la hoja de cada persona. No se cambia ni se borra.

### Horario del negocio

- Días y horas, incluso si cierra después de medianoche. Un día puede tener varios horarios (mañana y noche), y la misma hora de abrir y cerrar quiere decir 24 horas. Se copia a otros días con un toque.
- **Día especial:** un festivo, un evento o unas vacaciones. Ese día no abre, o abre a otra hora, y le gana al horario de la semana.
- Se muestra en la página del cliente: "Abierto hasta la 1:00 a.m." o "Abre mañana a las 5:00 p.m.", y al tocarlo, los siete días que siguen. Siempre con la hora de la tienda, aunque el celular esté en otra ciudad. Si el negocio no lo ha puesto, no aparece nada.
- **Solo informa:** no abre ni cierra la caja, ni impide vender.

### Turnos

- Se ven por semana, de lunes a domingo. Un turno se pone en varios días a la vez, y puede terminar al día siguiente.
- "Copiar la semana anterior" sale cuando la semana está vacía. No copia los de quien ya no trabaja ahí.
- Dos turnos de la misma persona no se pueden encimar.
- "Compartir" manda la semana como texto con el menú del teléfono.

### Entrada y salida

- En "Entrada y salida", desde "¿Quién eres?" o Inicio, la persona toca su nombre y pone su PIN, o su contraseña si no tiene PIN. **No cambia a quien está usando la tableta.** La hora la pone el servidor.
- La salida dice cuánto trabajó: "Trabajaste 8 h 30 min".
- **Las horas se cuentan entre los minutos que se ven en pantalla**, así la suma sale igual que a mano. El tiempo es el real: un turno que cruza la medianoche o un cambio de horario suma bien. Las horas pertenecen al día en que se entró.
- **Si olvidó su salida:** a las 16 horas deja de contar como que está trabajando y puede entrar otra vez. Esa asistencia dice "Falta la salida" y no suma horas hasta que el dueño la corrija.
- **Sin internet**, solo en la app instalada y para quien ya usó su PIN en esa tableta. Al volver se envía sola y aparece como "Sin confirmar", porque el PIN lo revisó la tableta y no el servidor.

### Correcciones

- Solo el dueño, con su contraseña: cambia las horas, agrega una asistencia que faltó o la quita.
- **Cada corrección guarda quién, cuándo y cómo estaba antes.** Una segunda no borra la primera. La base de datos no le permite a la app borrar asistencias ni cambiar sus correcciones: lo que se quita deja de sumar, pero se conserva.
- El reporte muestra las horas de cada persona en la semana, junto a las de sus turnos. **No calcula nómina.**

---

## 9. Página del cliente y avisos

### La página

Dirección `/{negocio}/p/{token}`. Se abre con el QR, sin cuenta, y muestra el nombre de esa tienda.

- Estado principal, enorme: "4 van antes que tú", "¡Sigues tú!", "¡Antojo listo!" o "Entregado. ¡Provecho!".
- **Su número de pedido siempre está arriba.** Al estar listo llena una placa blanca: basta con enseñar el teléfono en el mostrador. Si falta pagar, ahí mismo dice cuánto: "Recógelo en el mostrador. Pagas $55."
- **Si lo ordenó desde la app, el número va en un boleto con su QR** para enseñarlo al recoger, desde que se lo aceptan hasta que se lo entregan. Se queda en pantalla aunque se pierda la señal.
- Pasos: Recibido, Preparando, Listo.
- Su pedido con fotos, total y, si aplica, "Pagas $55 al recoger".
- "¿Se te antojó algo más?" con cuatro tarjetas y "Ver todo el menú", que lo abre por categorías. Tocar una lleva a su parte del menú. Al pedir queda en "Cocina lo está revisando"; después dice "Cocina lo aceptó" o "No se pudo" con el motivo.
- Botón "Avísame cuando esté listo".
- Se actualiza en vivo. Al volver a la pestaña consulta de nuevo, porque el teléfono corta la conexión con la pantalla apagada.
- Si solo se movió la fila, se le manda su nuevo lugar en lugar de pedirle que vuelva a cargar. El menú se baja una vez y solo se repite si cambió.
- Sin internet deja lo último que supo y lo dice.
- Pesa unos 160 KB comprimida con letras incluidas, sin contar fotos. Con los dibujos de quien aún no sube fotos, unos 270 KB al abrir.

### Avisos según el teléfono

| Teléfono | Qué ve |
|---|---|
| **Android** | Toca "Avísame", acepta el permiso y listo. No instala nada. Después se le dice: "Si guardas el celular, el aviso puede tardar. Con esta página abierta lo ves al momento", y se destaca "Mantener pantalla encendida". |
| **iPhone** | Los avisos son **opcionales** y requieren agregar la página a la pantalla de inicio (iOS 16.4 o posterior). Se explica en 3 pasos. |
| Navegador dentro de Facebook o Instagram | "Ábrelo en Safari" o "Ábrelo en Chrome", con el botón para copiar el enlace |
| Sin permiso o no compatible | La página basta: "Déjala abierta y aquí te avisamos" |

**Pasos en iPhone, con dibujo en cada uno:**

1. Toca **Compartir**.
2. Elige **Agregar a inicio**.
3. Abre el icono nuevo y toca **Avísame**.

Debajo siempre está "Prefiero ver la página". Nadie queda atorado en este paso.

El icono es uno solo, **Antojo Listo**, para todas las tiendas. Si hay un pedido en curso lo abre directo; si no, abre las tiendas cerca.

**Por qué puede tardar en Android:** con la pantalla apagada y sin cargar, a los 4 minutos el teléfono entra en ahorro. El aviso llega en 1 o 2 segundos, pero Chrome lo deja pendiente hasta que se prende la pantalla o el ahorro hace una pausa. Medido en un Pixel el 28 de diciembre de 2026. Les pasa a todas las páginas, instaladas o no, aunque el aviso vaya marcado como urgente; Firebase para páginas usa el mismo camino. Solo una app instalada de la tienda de Google lo evita.

### Una sola app: Antojo Listo

Decidido el 30 de diciembre de 2026. Antes cada tienda se guardaba con su nombre; ahora cualquier pedido ofrece "Guarda Antojo Listo en tu celular". Es para tener sus pedidos a la mano y descubrir otras tiendas; **no hace que el aviso llegue más rápido** y no se promete.

- **Android:** sale solo cuando Chrome confirma que se puede, y "Guardar" abre la ventana del propio teléfono.
- **iPhone:** enseña los pasos 1 y 2 de arriba. La página guardada no comparte nada con Safari, así que el icono lleva el pedido desde el que se guardó.
- "Ahora no" se respeta en ese celular. No sale si ya está guardada ni dentro de Facebook o Instagram.
- Los pedidos de cada quien se recuerdan **solo en su celular**. No se mandan a ningún lado y ninguna tienda sabe de los de otra.
- Los iconos que ya se habían guardado con el nombre de una tienda siguen funcionando.

### Antojos cerca

La portada de `pedido.antojolisto.com`. Se ve sin cuenta.

1. **Tus pedidos:** los que siguen en curso en ese celular, con su tienda, número y estado.
2. **Primero, dónde está la persona.** La primera vez pregunta: "Usar mi ubicación" o "Escribir mi dirección". El celular recuerda cuál eligió y la siguiente vez entra directo. Se cambia desde arriba, donde dice "Cerca de Reynosa". El permiso de ubicación se pide solo al tocar ese botón; si no lo da, ahí mismo escribe su calle, colonia o ciudad y elige el resultado. Con la ubicación del celular, si se mueve con la app abierta la lista lo sigue; la dirección que escribió no se mueve.
3. **Solo las tiendas de su alrededor, primero la más cercana:** las que están a 25 kilómetros o menos, que cubre su ciudad. Funciona como las apps de comida a domicilio: la ubicación manda y nunca se elige de una lista de ciudades. La plataforma sirve en todo México, pero cada quien ve solo lo que sí puede ir a comprar. Donde todavía no hay ninguna dice "Todavía no llegamos a tu zona", ofrece buscar en otra dirección y **no dice en qué otras ciudades hay**.
4. **Abiertas ahora,** con portada, logo, "Desde $35", hasta qué hora abren y a qué distancia quedan, de la más cercana a la más lejana. Debajo, **Cerradas ahorita,** más chicas y con la hora en que abren. Salen de 20 en 20 con "Ver más tiendas".
5. **Antojos con dibujo:** Elotes, Papas, Nachos, Maruchan, Postres, Fruta, Raspados y Bebidas. Solo salen los que alguien vende en esa zona. Se reconocen por las palabras del menú, sin que el dueño haga nada. Un toque filtra y otro quita el filtro.
6. **Buscador:** por tienda o antojo. No importan acentos ni plurales. En cada resultado dice qué tiene de lo que se buscó.
7. **Mapa a pantalla completa,** con las tarjetas abajo. Al pasar las tarjetas el mapa va a esa tienda, y al tocar un pin sale su tarjeta. Un pin naranja tiene a alguien atendiendo y uno gris no; los encimados se juntan en un número. Abre con la persona en medio y las primeras de la lista a la vista. Solo tiene las de su alrededor, aunque se mueva a otra ciudad. En computadora, la lista va a un lado.

Al regresar de una tienda todo sigue como estaba: la búsqueda, el antojo y el lugar de la lista.

**La tienda,** en `/{negocio}`: portada a todo lo ancho, si está abierta, a qué distancia queda y "Cómo llegar", que abre la app de mapas del celular. "Llamar" marca y "Compartir" manda su enlace. Luego su menú, con foto y precio, por categorías que se alcanzan de un toque, y al final dónde está, con mapa y horario. Tocar un producto lo enseña en grande con sus opciones y cuánto cuesta con cada una. **Todavía no se pide desde aquí:** dice "Pídelo en el mostrador".

- **La portada la pone el dueño:** su puesto, su local o su mejor antojo. Si no ha subido una, se arma sola con las fotos de sus productos, y si tampoco tiene, con sus dibujos. Nunca queda un hueco.

- **"Abierto" significa que hay alguien:** está en horario **y** la caja está abierta. En horario pero sin abrir caja dice "Todavía no abre". Si no puso horario, basta con la caja.
- Lo agotado no sale.
- El directorio se renueva cada minuto.

**Aparecer es decisión de cada tienda.** En Administración → Ajustes → "Aparecer en Antojo Listo" el dueño pone dirección, estado, ciudad, el punto en el mapa y, si quiere, un teléfono. Antes de encenderlo se le dice que cualquier persona lo verá. Lo apaga cuando quiera y deja de salir al momento.

**La misma pantalla dice qué falta**, en el orden en que toca y con un botón que lleva a cada cosa:

- Para aparecer, si sigue en práctica: armar el menú, confirmar precios, hacer el corte de práctica y tocar "Empezar prueba".
- Para que le puedan pedir: abrir caja y revisar el horario, con las horas de hoy a la vista.
- Lo que se hace en otro equipo se dice sin botón: "Ciérrala en la tableta del Mostrador". Desde esa tableta, el botón abre el corte.
- Con el plan en pausa solo dice que hay que pagarlo. Si no falta nada, la lista no sale.
- Al guardar en práctica avisa "Guardado. Mira qué te falta para aparecer" y sube a la lista, para que nadie crea que ya aparece.

- **Se busca y se deja el pin.** El dueño escribe su dirección o un lugar conocido, elige el resultado y se abre el mapa: lo mueve hasta que la punta del pin quede en su puerta y toca "Aquí es". Hace falta porque los mapas libres casi no conocen los números de las casas. Al elegir se llenan solos dirección, ciudad y estado, y se pueden corregir.
- También sirven "Estoy aquí ahora", estando en el negocio, y pegar las coordenadas o el enlace largo de Google Maps. Mover el pin no borra lo que ya escribió.
- Si el buscador o el mapa no contestan, se puede seguir con lo demás, y la dirección escrita y "Cómo llegar" siguen sirviendo.
- En práctica o con el plan en pausa no aparece, aunque esté encendido, y ahí mismo se le explica.
- El directorio solo lee lo que la tienda decidió hacer público: nombre, logo, dirección, teléfono, horario y menú. Nunca pedidos, clientes, ventas ni costos.

**La ubicación del cliente no se guarda.** El celular manda el punto redondeado a un kilómetro, lo justo para saber cuál tienda queda más cerca; la distancia exacta se calcula en el celular. La dirección que escribe se busca sin decir quién es, va en el cuerpo de la petición y no en el enlace, y solo la recuerda su celular.

### El mapa y el buscador

| Pieza | Con qué | Por qué |
|---|---|---|
| Mapa | OpenFreeMap, con datos de OpenStreetMap, dibujado con MapLibre | No pide llave ni cuenta las visitas, y permite uso comercial |
| Buscador de direcciones | Photon, también con datos de OpenStreetMap. Lo pregunta nuestra API | Es gratuito, y el proveedor no sabe qué negocio busca |

- **Google Maps se descartó.** Sus términos solo dejan guardar una ubicación 30 días y no permiten usar su buscador con un mapa que no sea suyo. Además cobra por mapa abierto después de los primeros 10 mil al mes.
- **Ninguno de los dos garantiza el servicio.** Por eso nada depende de ellos para vender, y si la app crece se cambian por uno propio: el buscador con `Places__SearchUrl` y el mapa publicando los mismos datos en R2.
- El buscador público pide un uso razonable. La API hace hasta cuatro preguntas a la vez, recuerda cada respuesta un día y acepta 60 por minuto de cada negocio. El cliente lo usa solo para escribir su dirección, con 60 por minuto de cada conexión; lo demás lo busca en nuestro directorio.
- El mapa pesa unos 420 kB y se baja solo cuando alguien va a ver uno. El crédito a OpenStreetMap siempre está a la vista, porque su licencia lo pide.
- Hoy solo se aceptan puntos en México. Otro país necesita además su moneda y sus teléfonos.

### Con la página abierta

Al estar listo cambia toda la pantalla de color, suena y cambia el título de la pestaña. Con "Mantener pantalla encendida" el teléfono no se bloquea mientras espera en el carro, si el navegador lo permite. El sonido se habilita con el primer toque, porque los navegadores no dejan sonar antes.

### Envío

1. El pedido pasa a listo y el aviso se programa para 10 segundos después. Si alguien deshace en ese lapso, se cancela.
2. Se envía: **"¡Antojo listo!"** / "Tu pedido 45 te espera en Elotes Luna."
3. Al tocarlo abre ese pedido.

Reglas:

- Máximo 2 avisos por pedido, por si se agregó algo después del primero.
- El permiso se pide solo cuando la persona toca el botón, nunca al abrir la página.
- El aviso caduca a los 20 minutos: si el teléfono estaba apagado, no llega tarde.
- Hasta 3 intentos. Si no se pudo, en Abiertos aparece "No le llegó el aviso" para llamarlo por su nombre.
- La espera vive en la memoria de la API, para que Neon pueda descansar. Si la API se reinicia, al arrancar retoma lo pendiente.
- Solo se envía a las direcciones de los servicios de avisos de Google, Apple, Mozilla y Microsoft. Cualquier otra se rechaza.
- El contenido solo lleva nombre del negocio, número y enlace. Nunca productos, montos ni datos personales.
- No se usan para promociones. Eso requeriría otro permiso y no está en la versión 1.

### Que nunca se mezclen clientes entre tiendas

- Quien solo mira su pedido no deja rastro. Al tocar "Avísame" se crea un **visitante anónimo de esa tienda**: un identificador aleatorio en una cookie segura limitada a la ruta del negocio.
- Aunque la app sea una sola, cada tienda sigue teniendo su propio visitante, su propio registro de avisos y sus propias llaves.
- "Ya no avisarme" borra ese visitante y todo lo que la tienda guardaba de su teléfono.
- El pedido y la suscripción se ligan a ese visitante. En su siguiente visita a la misma tienda, el aviso ya funciona.
- Otra tienda genera otro visitante, otro registro del navegador y otras llaves. No hay forma de saber que es la misma persona.
- El registro del navegador solo puede abrir direcciones de su tienda, aunque el aviso diga otra cosa.
- En iPhone, la página guardada en inicio no comparte cookies con Safari. Al mostrar los pasos se crea un código de un solo uso que une las dos al abrirse por primera vez.
- El envío busca destinatarios por `business_id` **y** `order_id`. Una prueba intenta avisar desde el negocio A a un cliente de B y debe fallar en la consulta, en la base y en la firma.

---

## 10. Arquitectura

| Capa | Tecnología | Nota |
|---|---|---|
| API | .NET 11, ASP.NET Core, EF Core 11, SignalR | Una instancia en Render, con Docker. Sin Redis en la versión 1. |
| Base de datos | PostgreSQL en Neon | Conexión agrupada para la app y directa para migraciones |
| App del negocio | Angular 22 | En Vercel para computadora y celular; dentro de Capacitor 9 para tabletas y Google TV |
| Página del cliente | Angular 22, sitio estático en Vercel | Proyecto separado para que cargue rápido |
| Fotos | Cloudflare R2 con dominio propio | Subida directa con enlace firmado |
| Datos locales | SQLite con `@capacitor-community/sqlite` 9 | Solo en la app instalada |
| Tiempo real | `@microsoft/signalr` 11 | Misma versión mayor que el servidor |
| Avisos | Web Push estándar con llaves VAPID por negocio | Sin intermediarios ni costo por mensaje |
| Imágenes en la API | SkiaSharp | Licencia MIT |
| Pruebas | xUnit, Testcontainers, Vitest, Playwright | Docker debe estar encendido |

Notas:

- **.NET 11 tiene soporte hasta el 14 de noviembre de 2028.** Conviene pasar a .NET 12 (LTS) cuando salga, a finales de 2027.
- Mientras baja la primera pantalla se lee "Cargando…": con internet lento la app nunca se ve vacía.
- La web usa **Node 24**, que es lo que pide la herramienta de Capacitor 9. `pnpm` lo descarga solo, sin cambiar el Node de la computadora.
- Deja que Angular CLI fije la versión de TypeScript.
- **La base está en Ohio (`us-east-2`), así que la API se crea en la región Ohio de Render.** Render no permite cambiar la región después.
- La API escucha en `0.0.0.0` y en el puerto de la variable `PORT`.

**Vender desde el navegador o desde la app.** En el navegador se puede hacer todo mientras haya internet; si se corta, bloquea pedidos nuevos y lo dice. El modo sin internet completo es de la app instalada en la tableta, porque ahí los archivos y los datos quedan dentro del equipo aunque se reinicie.

### Direcciones

| Uso | Dirección |
|---|---|
| Cliente | `https://pedido.antojolisto.com/{negocio}/p/{token}` |
| App del negocio | `https://negocio.antojolisto.com` |
| Panel de plataforma | `https://negocio.antojolisto.com/plataforma` |
| API | `https://api.antojolisto.com` |
| Fotos | `https://img.antojolisto.com` |

Todas cuelgan de `antojolisto.com`, el mismo dominio, para que las cookies seguras funcionen. El DNS se administra en Cloudflare porque R2 lo necesita para usar dominio propio. Mientras el producto siga en pruebas, las tres primeras y la API llevan `staging` en medio, como `negocio.staging.antojolisto.com`; las de la tabla regresan al lanzar. Los nombres reservados (`api`, `negocio`, `img`, `admin`, `p`) no se pueden usar como enlace de un negocio.

### Estructura del repositorio

```text
snack-pedidos/
  CLAUDE.md
  README.md                    cómo arrancar y publicar
  compose.yaml                 base local para desarrollar
  render.yaml                  configuración de la API en Render
  .gitignore
  rules/                       casos que prueban las mismas reglas en C# y TypeScript
  docs/
    especificacion.md
    referencia-visual.html     usa los estilos reales de la app
    referencia-visual/         capturas
    prototipo.html             antecedente
  api/
    SnackPedidos.sln
    Dockerfile
    src/Domain/                reglas, sin dependencias externas
    src/Infrastructure/        EF Core, R2, Web Push
    src/Api/                   endpoints, hubs, tareas en segundo plano
    src/Admin/                 comandos de administración
    tests/
  web/                         un workspace de Angular con pnpm
    projects/business/         mostrador, cocina, tele y administración
    projects/customer/         página del cliente
    projects/shared/           reglas, contratos, estilos e iconos
    android/                   proyecto de Capacitor
  .github/workflows/ci.yml
```

### Flujo de un cambio

```text
Toque en la tableta
  → comando guardado en SQLite y aplicado en pantalla al instante
  → POST /api/device/commands
  → el servidor valida negocio y permiso, aplica una sola vez y sube business.revision
  → SignalR avisa a las demás pantallas de ese negocio
```

---

## 11. Modelo de datos

Todas las tablas tienen `id uuid`. Las del negocio llevan además `business_id uuid`, RLS y una llave única `(business_id, id)` para las relaciones compuestas. Dinero en `numeric(10,2)`, cantidades de insumo en `numeric(12,3)`, fechas en `timestamptz`, nombres en `snake_case`.

### Plataforma y acceso

| Tabla | Campos propios |
|---|---|
| `app_user` | `username` único, `password_hash`, `must_change_password`, `password_changed_at`, `is_platform_admin`, `failed_attempts`, `locked_until`. Sin `business_id`. |
| `business` | `name`, `slug` único, `logo_id` (una foto lista del mismo negocio), `timezone`, `late_minutes`, `show_names_on_tv`, `allow_customer_addons`, `pin_enabled`, `cashier_can_refund`, `cashier_sees_difference`, `revision bigint`, `catalog_revision bigint`, `plan_status`, `trial_started_at`, `trial_ends_at`, `paid_until`, `practice_ended_at`, `has_sample_prices`, `vapid_public_key`, `vapid_private_key_encrypted`, `onboarding_step` |
| `platform_session` | `user_id`, `token_hash`, `created_at`, `expires_at`, `revoked_at`. Sin `business_id`. No sirve para entrar a un negocio. |
| `platform_action` | `kind` (`created`, `paid`, `suspended`, `resumed`, `owner_reset`), `actor`, `detail`, `amount`, `covered_until`, `created_at`. No se cambia ni se borra. |
| `staff_member` | `user_id` opcional, `name`, `photo_key`, `color`, `role`, `pin_hash`, `can_run_sales_day`, `active` |
| `staff_change` | `staff_member_id`, `changed_by_id`, `kind` (`added`, `role`, `sales_day_on`, `sales_day_off`, `access_on`, `access_off`), `old_role`, `new_role`, `created_at`. No se cambia ni se borra. |
| `storefront` | `listed`, `takes_orders`, `address`, `state`, `city`, `latitude`, `longitude`, `phone`, `cover_id`, `updated_at`. Una por negocio. Es lo único que se le enseña a cualquiera, junto con nombre, logo, horario y menú |
| `user_session` | `user_id`, `staff_member_id`, `device_id`, `method` (contraseña o PIN), `token_hash`, `expires_at`, `revoked_at` |
| `pin_attempt` | `staff_member_id`, `device_id`, `failed_attempts`, `locked_until` |
| `password_reset` | `user_id`, `token_hash`, `expires_at`, `used_at`. Sin `business_id`. |
| `device` | `name`, `role`, `letter`, `token_hash`, `last_seen_at`, `revoked_at`, `alert_token` (solo un mostrador con sus avisos encendidos) |
| `pairing_request` | `code_hash`, `secret_hash`, `expires_at`, `approved_at`, `claimed_at`, `device_id`. Su `business_id` es nulo hasta que se aprueba. |

### Menú

| Tabla | Campos propios |
|---|---|
| `category` | `name`, `art_key`, `sort_order`, `active` |
| `product` | `category_id`, `name`, `base_price`, `cost` (nulo si no se ha puesto), `photo_id`, `available`, `active`, `sort_order` |
| `option_group` | `name`, `min_select`, `max_select`, `kind` (`choice`, `extra`, `remove`), `active` |
| `option_item` | `option_group_id`, `name`, `price_delta`, `is_default`, `sort_order`, `active` |
| `product_option_group` | `product_id`, `option_group_id`, `sort_order` |
| `photo` | `status` (`uploading`, `ready`, `rejected`), `dominant_color`, `width`, `height`, `reject_reason` |

### Venta

| Tabla | Campos propios |
|---|---|
| `sales_day` | `label_date`, `sequence`, `opened_at`, `opened_by`, `opened_device_id`, `opened_signed_in`, `opening_cash`, `closed_at`, `closed_by`, `closed_device_id`, `closed_signed_in`, `expected_cash`, `counted_cash`, `expected_card`, `counted_card`, `expected_transfer`, `counted_transfer`, `difference_reason`, `left_for_next`, `is_practice` |
| `cash_count` | `sales_day_id`, `kind` (`opening`, `closing`), `attempt`, `denomination`, `quantity` |
| `cash_movement` | `sales_day_id`, `kind` (`in`, `out`), `reason`, `amount`, `supplier_id`, `needs_purchase` (salió para comprar y hay que rendir cuentas), `staff_member_id`, `device_id`, `signed_in`, `created_at` |
| `cash_settlement` | `cash_movement_id`, `purchase_id` (vacío si solo fue un pago), `adjustment_id` (lo que regresó o lo que faltó), `awaits_return` (se anotó en Administración y falta recibir el sobrante), `staff_member_id`, `device_id`, `signed_in`, `created_at`. No se cambia ni se borra |
| `customer_order` | `sales_day_id`, `folio int`, `folio_letter`, `customer_name`, `status`, `public_token`, `balance`, `revision bigint`, `created_by`, `cancel_reason`, `created_at`, `first_done_at`, `ready_at`, `delivered_at`, `cancelled_at`, `is_practice` |
| `order_item` | `order_id`, `sort_order`, `product_id`, `category_id`, `product_name`, `photo_id`, `unit_price`, `menu_price`, `source` (`counter`, `customer`), `added_later`, `changed_at`, `previous_summary`, `request_state` (`none`, `pending`, `accepted`, `rejected`), `reject_reason`, `created_at`, `done_at`, `done_changed_at`, `cancelled_at`, `cancel_reason`, `cancel_seen_at` |
| `order_item_option` | `order_item_id`, `option_item_id`, `sort_order`, `name`, `kind`, `price_delta` |
| `payment` | `order_id`, `sales_day_id`, `kind` (`payment`, `refund`), `method` (`cash`, `card`, `transfer`), `amount`, `tendered`, `change_given`, `verified_at`, `voided_at`, `staff_member_id`, `device_id`, `signed_in`, `created_at` |
| `order_event` | `order_id`, `type`, `summary`, `staff_member_id`, `device_id`, `created_at` |

### Insumos

| Tabla | Campos propios |
|---|---|
| `supply` | `name`, `unit`, `purchase_unit_name`, `purchase_unit_quantity`, `estimated_stock`, `min_stock`, `last_counted_at`, `active` |
| `recipe_line` | `product_id` u `option_item_id` (exactamente uno), `supply_id`, `quantity` |
| `stock_movement` | `supply_id`, `kind` (`purchase`, `use`, `undo_use`, `waste`, `count`), `quantity`, `order_item_id`, `purchase_id`, `staff_member_id`, `created_at` |
| `stock_alert` | `supply_id`, `level` (`low`, `out`), `estimated`, `reserved` (lo que necesitan los pedidos abiertos), `state` (`open`, `confirmed`, `counted`, `snoozed`), `resolved_by`, `resolved_at`, `cleared_at` (ya no aplica) |
| `supplier` | `name`, `kind` (`visits`, `store`), `address`, `latitude`, `longitude`, `note`, `contact_name`, `phone`, `visit_days`, `active` |
| `supplier_supply` | `supplier_id`, `supply_id`, `last_price` |
| `shopping_item` | `supply_id`, `supplier_id`, `quantity`, `done_at` |
| `purchase` | `supplier_id`, `total`, `cash_movement_id` (solo si se pagó con la caja), `staff_member_id`, `created_at` |
| `purchase_line` | `purchase_id`, `supply_id`, `quantity`, `price` |

### Personal

| Tabla | Campos propios |
|---|---|
| `business_hours` | `weekday`, `opens_at`, `closes_at`, `closes_next_day` |
| `special_day` | `date`, `closed`, `opens_at`, `closes_at`, `closes_next_day` |
| `staff_shift` | `staff_member_id`, `starts_at`, `ends_at` |
| `attendance` | `staff_member_id`, `check_in_at`, `check_out_at`, `check_in_confirmed`, `check_out_confirmed`, `missing_check_out`, `removed_at` |
| `attendance_correction` | `attendance_id`, `kind` (`added`, `changed`, `removed`), `corrected_by`, `corrected_at`, `previous_check_in_at`, `previous_check_out_at`. Solo se agregan |

### Clientes y sincronización

| Tabla | Campos propios |
|---|---|
| `visitor` | `token_hash`, `last_seen_at` |
| `customer_block` | `visitor_id`, `phone_hash`, `customer_name`, `created_at`, `created_by`. Lleva el identificador del pedido que lo causó, para poder deshacerlo |
| `visitor_link` | `visitor_id`, `code_hash`, `sealed_token` (la identidad, cifrada), `expires_at`, `used_at` |
| `order_follower` | `order_id`, `visitor_id` |
| `push_subscription` | `visitor_id`, `endpoint`, `p256dh`, `auth`, `last_success_at`, `disabled_at` |
| `pickup_request` | `sales_day_id`, `visitor_id`, `public_token`, `customer_name`, `phone` (hasta el corte), `phone_hash`, `items` (copia de lo pedido, con precios), `total`, `status`, `reject_reason`, `promised_at`, `expires_at`, `resolved_at`, `resolved_by`, `notified_at`. Al aceptarla, el pedido nace con su mismo identificador y su mismo enlace |
| `notice` | `order_id`, `push_subscription_id`, `status` (`queued`, `sent`, `failed`, `cancelled`), `attempts`, `send_after`, `sent_at`, `last_error` |
| `processed_command` | `command_id`, `device_id`, `staff_member_id`, `type`, `occurred_at`, `result`, `created_at` |
| `connectivity_event` | `device_id`, `went_offline_at`, `came_back_at`, `pending_commands` |

Detalles que importan:

- **Cada unidad es un renglón.** Dos elotes son dos `order_item`, para marcarlos por separado.
- `unit_price` ya incluye las opciones. Nombres y precios se copian al pedido; no se leen del menú después.
- `menu_price` solo se llena si se cobró un precio distinto al que el menú tenía en ese momento. Pasa, por ejemplo, al vender sin internet con el menú de antes. La venta se acepta y se ve en el corte.
- Únicos: `(business_id, sales_day_id, folio_letter, folio)` (sin letra también cuenta como un valor), `(business_id, label_date, sequence)`, `(business_id, public_token)` y `(business_id, command_id)`. Que el comando sea único **por negocio** evita que uno reciba el resultado de otro.
- Un índice único parcial garantiza un solo `sales_day` abierto por negocio.
- `customer_order.balance` lo escribe la misma función que decide el estado. Sirve para encontrar qué pedidos deben algo sin sumar sus pagos.
- `signed_in` dice si esa persona tenía su sesión abierta en ese equipo a esa hora.
- El rol de la app no puede borrar días, conteos, movimientos, pagos ni historial, y un disparador impide cambiar un día cerrado.
- `customer_order.revision` y `business.catalog_revision` permiten responder "qué cambió desde la revisión N".
- Índices: `(business_id, status, created_at)` y `(business_id, revision)` en pedidos, `(business_id, order_id)` en productos y pagos, `(status, send_after)` en avisos.
- Menú, personas, insumos y proveedores no se borran; se desactivan.

---

## 12. Comandos, API y tiempo real

### Comandos

Todo cambio de pedido o de caja viaja así:

```json
{
  "commandId": "uuid",
  "type": "item.setDone",
  "staffMemberId": "uuid",
  "occurredAt": "2026-12-26T16:40:12Z",
  "payload": { "orderId": "uuid", "itemId": "uuid", "done": true }
}
```

| Tipo | Contenido | Se rechaza si |
|---|---|---|
| `day.open` | `salesDayId`, `openingCash`, `counts[]`, `offline` | Ya hay un día abierto, la persona no entró en esa tableta, o el plan está suspendido. Lo segundo y lo tercero, solo con internet |
| `day.close` | `salesDayId`, `countedCash`, `countedCard`, `countedTransfer`, `leftForNext`, `differenceReason`, `counts[]`, `offline` | Hay pedidos sin cerrar, saldos o transferencias por revisar, hay diferencia sin motivo, o la persona no entró en esa tableta y hay internet |
| `cash.move` | `movementId`, `kind`, `reason`, `amount`, `offline`, `supplierId` y, si se pagó una compra, `purchase`; si falta anotarla, `needsPurchase` | No hay día abierto, el monto no es mayor que cero, se saca más efectivo del que hay (solo con internet), o los precios de la compra no suman el monto |
| `cash.settle` | `movementId` de la salida, `purchase` si se compró algo, `adjustment` (`movementId`, `reason`, `amount`) si regresó o faltó dinero, `offline` | Esa salida ya se anotó o no era para comprar, no hay día abierto y hay ajuste, el ajuste no es justo la diferencia, o se saca más efectivo del que hay (solo con internet) |
| `order.create` | `orderId`, `salesDayId`, `folio`, `folioLetter`, `publicToken`, `customerName`, `items[]`, `payments[]` | No hay productos o no hay día abierto |
| `order.addItems` | `orderId`, `items[]`, `payments[]` | Está entregado o cancelado |
| `order.deliver` | `orderId` | No está listo, o hay saldo pendiente o a favor |
| `order.undoDeliver` | `orderId` | Pasaron más de 60 segundos o el día ya se cerró |
| `order.cancel` | `orderId`, `reason`, `blockCustomer` (solo los de la app) | Ya se entregó |
| `order.undoCancel` | `orderId` | Pasaron más de 60 segundos o ya se devolvió el dinero |
| `item.setDone` | `orderId`, `itemId`, `done` | El producto no cuenta, o el pedido está entregado o cancelado |
| `item.update` | `orderId`, `itemId`, `optionIds`, `unitPrice` | Ya está hecho o cancelado |
| `item.cancel` | `orderId`, `itemId`, `reason` | El pedido está cancelado, o ya se entregó y la persona no puede devolver dinero |
| `item.undoCancel` | `orderId`, `itemId` | Pasaron más de 60 segundos, ya se devolvió el dinero o el pedido se entregó sin él |
| `item.ackCancel` | `orderId`, `itemId` | No está cancelado |
| `request.resolve` | `orderId`, `itemId`, `accepted`, `reason` | Ya se resolvió |
| `pickup.accept` | `orderId` de la solicitud, `folio`, `folioLetter`, `minutes` | Ya se contestó, se venció o no hay día abierto |
| `pickup.reject` | `orderId`, `reason`, `blockCustomer` | Ya se contestó o falta el motivo |
| `payment.add` | `orderId`, `paymentId`, `kind`, `method`, `amount`, `tendered`, `verified` | El monto no es mayor que cero, pasa de lo que falta cobrar o devolver, lo recibido no alcanza, o es un cobro y el pedido está cancelado |
| `payment.verify` | `paymentId`, `received` | No es transferencia pendiente |
| `product.setAvailable` | `productId`, `available` | El producto está inactivo |
| `attendance.mark` | `attendanceId`, `kind`, `offline` | Ya hay una entrada abierta, o no hay entrada que cerrar. Con `offline` se acepta sin sesión y queda sin confirmar |

Cada elemento de `items[]` lleva `itemId`, `productId`, `optionIds` y `unitPrice`; cada uno de `payments[]`, lo mismo que `payment.add` sin `orderId` ni `kind`; y cada uno de `counts[]`, `denomination`, `quantity` y `attempt` (1 o 2; vale el último). La `purchase` lleva `purchaseId`, `supplierId` y `lines[]` con `supplyId`, `quantity` y `price`. El `publicToken` lo genera la tableta con 128 bits aleatorios, para poder mostrar el QR sin internet.

La página del cliente no envía comandos. Manda `requestId`, `productId` y `optionIds`; el servidor calcula el precio y lo aplica por el mismo camino.

Reglas de aplicación:

- **Una sola vez.** Si el `commandId` ya existe en ese negocio, se regresa el resultado guardado como `duplicate`, y `originalStatus` dice si entonces se aplicó o se rechazó. Los rechazos también se guardan.
- Pedir algo que ya está hecho (entregar o cancelar dos veces) se acepta sin cambiar nada.
- Se procesan en orden y en turnos de 10, con la fila de `business` bloqueada durante cada turno. Así una tableta que regresa con 100 ventas deja pasar a las demás entre turno y turno. Cada comando aplicado sube `revision` en 1.
- Si algo falla a medio lote, los turnos ya guardados se quedan. El equipo repite el lote completo y lo aplicado sale como `duplicate`.
- Respuesta por comando: `applied`, `duplicate` o `rejected`, con `code` para la app y `reason` en español. Un rechazo no detiene a los siguientes.
- La venta que ya ocurrió se respeta: se acepta un producto que se desactivó mientras la tableta no tenía internet.
- Si dos equipos marcan el mismo producto, gana el `occurredAt` más reciente.
- El equipo corrige `occurredAt` con la diferencia entre su reloj y el del servidor, medida en cada `ping`. Una hora futura se guarda como la de ahora.
- Los movimientos de insumos, avisos e historial salen del comando, en la misma transacción. Ninguna pantalla los envía por separado.
- **Desde dónde.** El mostrador puede mandar todos. Cocina, solo `item.setDone`, `item.ackCancel`, `request.resolve`, `product.setAvailable` y `attendance.mark`. Administración, los dos últimos. La tele, ninguno.
- **Quién.** Basta la credencial del equipo para mandar el lote; el permiso de `staffMemberId` se revisa en cada comando. Lo que pasa de tomar pedidos, cobrar o preparar (como abrir caja, hacer el corte o devolver dinero) exige además que esa persona tuviera su sesión abierta en ese equipo a esa hora. Registrar la entrada o la salida también, o haber puesto su PIN o contraseña en ese momento; si la tableta no tenía internet se acepta y queda sin confirmar. Por eso las sesiones terminadas se conservan 7 días.
- Lo que alguien hizo antes de perder el acceso se acepta aunque llegue después.

### Endpoints

| Método y ruta | Uso |
|---|---|
| `GET /api/auth/me` | Negocio, equipo, persona y permisos de quien está usando la app |
| `POST /api/auth/login`, `/logout`, `/change-password`, `/reset-password` | Entrada con usuario y contraseña |
| `POST /api/auth/select-business` | Elegir negocio, si la persona tiene varios |
| `POST /api/auth/pin` | Entrada con PIN desde un equipo vinculado |
| `PUT /api/auth/my-pin` | Crear o cambiar el PIN propio |
| `POST /api/auth/confirm` | Vuelve a pedir PIN o contraseña antes de lo delicado. Cuenta fallas y bloquea igual que la entrada |
| `POST /api/device/link` | Vincula la tableta con la sesión del dueño |
| `POST /api/device/pairing`, `POST /api/device/pairing/{id}/claim` | Código para la tele; entrega la credencial una sola vez, a quien presente el secreto |
| `GET /api/device/people` | Nombres para "¿Quién eres?" |
| `GET /api/device/ping` | Hora del servidor, revisión, última señal de cocina y de los otros mostradores |
| `POST /api/device/live-pass` | Pase corto para el tiempo real de la app instalada, que no puede mandar encabezados por ahí |
| `GET /api/device/snapshot` | Negocio, menú, personas, día abierto, sus pedidos y los avisos de insumos |
| `GET /api/device/changes?since={revision}` | Lo que cambió desde esa revisión |
| `POST /api/device/commands` | Hasta 100 comandos |
| `POST /api/device/attendance` | Entrada o salida con PIN o contraseña. Por dentro es `attendance.mark`, con su `commandId` |
| `GET /api/device/orders/{id}/history` | Qué se le hizo a un pedido, quién y desde qué pantalla. Solo para el mostrador |
| `POST /api/device/connectivity` | Cortes de conexión registrados |
| `GET /api/admin/catalog` | Todo el menú, incluido lo que ya no se ofrece |
| `POST /api/admin/catalog/template` | Llena un menú vacío con la plantilla |
| `POST`, `PUT /api/admin/catalog/categories`, `/products`, `/option-groups` | Guarda uno. Así dos personas pueden editar a la vez sin pisarse. "Agotado" solo viaja si se tocó: cambiar un precio no borra el que acaba de marcar Cocina. Cada opción nueva puede decir de cuál se copió (`copyOf`), para llevarse sus insumos. |
| `PUT /api/admin/catalog/categories/order`, `/products/order` | Guarda el orden |
| `PUT /api/admin/catalog/products/{id}/photo` | Asigna la foto |
| `PUT /api/admin/catalog/products/{id}/available` | Marca o quita "Agotado" |
| `POST /api/admin/photos`, `POST /api/admin/photos/{id}/complete` | Pide enlace de subida; valida y publica |
| `GET /api/admin/supplies`; `POST`, `PUT /api/admin/supplies` | Todo lo de insumos en una sola lectura; guarda uno |
| `GET /api/admin/supplies/{id}/history` | Conteos y compras, y lo usado desde el último conteo |
| `GET /api/admin/supplies/shelf` | Lo que necesita una tableta para contar y registrar compras |
| `POST /api/admin/supplies/{id}/count` | Guarda lo que alguien contó |
| `POST /api/admin/stock-alerts/{id}/resolve` | "Sí, comprar" (`buy`) o "Después" (`later`) |
| `PUT /api/admin/recipes/products/{id}`, `/recipes/options/{id}` | Cuánto lleva un producto o una opción |
| `POST`, `PUT /api/admin/suppliers` | Proveedores: quienes vienen y tiendas a donde se va |
| `GET /api/admin/suppliers/{id}/payments` | Lo que se le ha pagado a un proveedor, de lo más nuevo a lo más viejo |
| `PUT`, `DELETE /api/admin/shopping-list/{insumo}` | Lista de compras |
| `GET`, `POST /api/admin/purchases` | Compras anteriores; registra una pagada aparte |
| `POST /api/admin/pending-purchases/{movementId}` | Qué se compró con dinero que ya había salido de la caja. No mueve la caja |
| `/api/admin/staff` | Personas, permisos y PIN |
| `GET /api/admin/staff/{id}/changes` | Quién le dio o le quitó permisos a esa persona |
| `GET /api/admin/attendance?week=`; `POST`, `PUT`, `DELETE /api/admin/attendance` | Horas de una semana; el dueño agrega, corrige o quita |
| `GET /api/admin/shifts?week=`; `POST`, `PUT`, `DELETE /api/admin/shifts`; `POST /api/admin/shifts/copy` | Turnos de una semana; copia los de la anterior |
| `GET /api/admin/hours`; `PUT /api/admin/hours/week`; `PUT`, `DELETE /api/admin/hours/special-days/{fecha}` | Horario del negocio y días especiales |
| `/api/admin/devices` | Ver, aprobar y desvincular pantallas |
| `GET /api/admin/closings?month=2026-12` | Cortes de un mes, el día abierto y los meses vecinos que sí tienen cortes |
| `GET /api/admin/closings/{id}` | Un corte completo: quién, cuánto, cuándo y desde qué tableta |
| `GET`, `PUT /api/admin/settings` | Ajustes, incluido el logo. Se sube como las demás fotos |
| `GET`, `PUT /api/admin/storefront` | "Aparecer en Antojo Listo". Solo el dueño |
| `GET /api/admin/storefront/blocked`, `DELETE …/blocked/{id}` | A quién ya no se le reciben pedidos por la app, y volver a recibirle. Solo el dueño |
| `GET /api/admin/places?text=` | Busca una dirección o un lugar en México. Van primero los cercanos al negocio. 503 si el buscador no contesta |
| `GET /api/admin/places/at?latitude=&longitude=` | Qué hay en ese punto. 204 si no se sabe |
| `GET /api/admin/today` | Lo que muestra la sección "Hoy" |
| `GET /api/admin/reports/summary?from=&to=` | El reporte completo de esos días, hasta tres meses |
| `GET /api/admin/reports/{tipo}?from=&to=` | Descarga en CSV: `days`, `orders`, `products`, `movements`, `cancellations`, `supplies` o `staff` |
| `GET /api/admin/plan`; `POST /api/admin/plan/start` | En qué va el plan; empieza la prueba. Solo el dueño |
| `PUT /api/admin/plan/onboarding`, `PUT /api/admin/plan/prices` | Avance del arranque guiado; confirma los precios |
| `GET /api/public/{negocio}/orders/{token}` | Estado, productos, lugar en la fila y menú disponible |
| `POST /api/public/{negocio}/orders/{token}/requests` | Pide agregar un producto |
| `POST /api/public/{negocio}/pickups` | Manda un pedido para recoger. Regresa el enlace de siempre |
| `POST /api/public/{negocio}/orders/{token}/cancel` | Se arrepiente antes de que la tienda conteste |
| `POST`, `DELETE /api/public/{negocio}/orders/{token}/push` | Activa los avisos, o los quita y borra lo de ese teléfono |
| `POST /api/public/{negocio}/orders/{token}/install` | Código de un solo uso para unir Safari con el icono |
| `GET /api/public/{negocio}/hours` | Qué falta por abrir y los siete días que siguen. Vacío si no hay horario |
| `GET /api/public/{negocio}/manifest` | Solo para iPhone: el icono de Antojo Listo con el pedido y el código que lo une con Safari. Los demás usan `manifest.webmanifest`, que es fijo |
| `POST /api/public/{negocio}/visitor` | El icono canjea su código |
| `GET /api/public/{negocio}/latest` | El último pedido que siguió ese teléfono en esa tienda |
| `GET /api/public/stores?latitude=&longitude=&text=&craving=&skip=` | Tiendas a 25 kilómetros o menos que decidieron aparecer: primero las que atienden y de la más cercana a la más lejana. De 20 en 20, con cuántas hay, la ciudad de la más cercana y qué antojos venden. Sin punto contesta 400 |
| `GET /api/public/stores/map?latitude=&longitude=&text=&craving=` | Los pines de esas mismas tiendas, hasta mil |
| `POST /api/public/places` | Busca la dirección que escribe un cliente |
| `GET /api/public/{negocio}/store` | Página de la tienda: dirección, horario, si hay alguien y menú disponible. 404 si no aparece |
| `POST /api/platform/login`, `/logout`, `/password`; `GET /api/platform/me` | Sesión de plataforma, aparte de la de los negocios. Dura 8 horas |
| `GET`, `POST /api/platform/businesses`; `GET /api/platform/businesses/{id}` | Lista, alta y detalle con su historial |
| `POST /api/platform/businesses/{id}/payments`, `/suspend`, `/resume`, `/owner-reset` | Registra un pago, pone o quita la pausa y da un enlace al dueño |
| `GET /health` y `GET /health/database` | La API vive; la base responde y está al día. Render usa solo la primera, para que Neon pueda descansar |

Los errores usan `ProblemDetails`, con texto en español listo para mostrarse.

**Qué recibe cada pantalla.** `snapshot` y `changes` tienen la misma forma y son una foto de un solo instante. `changes` trae solo los pedidos que cambiaron, y el menú solo si cambió.

| Pantalla | Recibe |
|---|---|
| Mostrador | Todo: los pedidos del día y los de otro día que todavía deben algo. La diferencia del último corte, solo si la persona que entró puede verla |
| Cocina | Los pedidos del día, sin pagos, saldos, caja ni enlaces de cliente |
| Tele | Nombre, logo y horario del negocio; número, nombre (si está permitido), estado y horas de los pedidos abiertos y listos. Siempre el tablero completo |

Si un equipo pide `changes` desde una revisión que no existe, por ejemplo tras restaurar la base, recibe `snapshot_required` y vuelve a cargar todo.

### Tiempo real

- `/hubs/device`: un grupo por negocio, que decide la credencial. Evento `changed` con `revision` y los identificadores de los pedidos afectados; el contenido se pide con `changes`. No tiene métodos que un equipo pueda llamar.
- También avisa cuando cambian el personal o los ajustes. Al desvincular una pantalla se corta su conexión.
- `/hubs/public`: un grupo por pedido, que decide el enlace. Evento `orderChanged`: dice si hay que volver a cargar o solo el nuevo lugar en la fila. Hasta 20 conexiones por pedido.
- Si a un equipo le llega una revisión que no es la siguiente, pide `changes`. Si lleva más de 24 horas desconectado, pide `snapshot`.
- Al reconectar siempre se pide `changes` antes de confiar en los eventos.
- La página del cliente consulta cada 15 segundos si no logra conectarse en vivo. Si el celular pierde la señal o se corta esa conexión, consulta en ese momento: así dice "Sin internet" de una vez, y lo quita solo al volver.

---

## 13. Sin internet

| Pantalla | Sin internet |
|---|---|
| Mostrador (app instalada) | Abre caja, toma pedidos, cobra, edita, entrega y hace corte. Todo queda en la tableta, aunque se reinicie. |
| Cocina | Conserva los pedidos que ya tenía y permite marcarlos. **No recibe nuevos.** |
| Tele | A los 30 segundos muestra "Pregunta en el mostrador". Vuelve sola. |
| Cliente | No se actualiza. El QR funciona en cuanto vuelve la conexión. |
| Avisos | Salen al volver, solo si pasaron menos de 20 minutos. |
| Administración e insumos | Requieren internet. El uso de insumos se calcula al sincronizar. |

### Modo un solo equipo

Cuando el mostrador pierde la conexión muestra: "Sin internet. Cocina no recibe pedidos." con el botón **"Ver cocina aquí"**. La misma tableta alterna entre Mostrador y Cocina con sus datos locales. En Abiertos, cada pedido lleva además el botón **"Ya está listo"**, porque la pantalla de Cocina no se entera.

### Varios mostradores

- Sin internet no se ven entre sí. Cada pedido nuevo lleva la letra de su tableta ("B12") y la conserva hasta que se entrega.
- Si dos abrieron caja sin internet, vale la primera que se sincroniza. Las ventas de la otra se unen a ese día y su caja chica entra como dinero que entró, con motivo "Caja chica de Mostrador 2".
- El corte sin internet solo se permite si es el único mostrador. Con internet, avisa si otro que trabajó ese día lleva más de 2 minutos sin dar señal: "Mostrador 2 sin conexión. Puede tener ventas sin enviar.". Se puede seguir.
- Una venta que llega cuando su día ya se cortó entra al día abierto, marcada con su fecha.

Al volver la conexión, los pendientes se envían en orden y el aviso cambia a "Todo al corriente".

### Implementación

- La conexión se mide con `GET /api/device/ping` cada 10 segundos. `navigator.onLine` no sirve, porque puede haber Wi-Fi sin internet. Si uno falla se repite a los 1.5 segundos; dos fallas seguidas significan sin conexión. Una señal que tarda más de 5 segundos cuenta como falla.
- **En el navegador, las pantallas se bajan todas al entrar**, para que abran aunque después se vaya el internet. Si una no se pudo bajar, avisa y se puede reintentar. Si fue porque se publicó una versión nueva, la página se recarga sola, una vez por minuto como máximo.
- **En el navegador, sin la app instalada:** sin conexión no se toman pedidos. Lo que ya se había tocado se guarda en ese equipo y se manda solo al volver, siempre con el mismo `commandId` para no repetirlo.
- Hay una base local por negocio, con cuatro tablas: `meta` (negocio, menú, personal, día), `local_order`, `outbox` y `refused`. Se guarda lo último que confirmó el servidor y, aparte, los comandos pendientes. Lo que se ve en pantalla **siempre se calcula** aplicando los segundos sobre lo primero, así que nunca se contradicen aunque la tableta se apague a la mitad.
- Un comando queda en disco antes de que la pantalla diga que se hizo. Si no se pudo guardar, lo dice y no se aplica.
- Las fotos del menú se bajan solas en sus tres medidas a la carpeta de la app, y se borran las que ya no se usan.
- Las reglas de la sección 5 viven en `projects/shared` como funciones puras. Las mismas pruebas en JSON corren contra C# y TypeScript, para que servidor y tableta calculen igual.
- El `outbox` se vacía en lotes de hasta 100, con esperas de 1, 2, 5, 10 y 30 segundos entre fallas.
- Un comando rechazado al sincronizar no se pierde: se muestra en "Por revisar" con su motivo. Ahí se vuelve a enviar o se descarta, y descartar pide confirmarlo.
- El PIN sin internet se valida contra una huella guardada en el almacén seguro de Android. Solo entra quien ya lo usó en esa tableta, cinco fallas bloquean 15 minutos, y la huella deja de servir en cuanto cambia el PIN o se quita el acceso. Solo identifica a la persona: devolver dinero, cancelar lo entregado y ver diferencias esperan a que vuelva el internet y ponga su PIN.
- Al volver el internet, quien entró sin él sigue trabajando y la barra le dice "Pon tu PIN". Lo que hizo mientras tanto queda "Sin confirmar".
- Cada corte de internet se registra en `connectivity_event`.

**Plan B para el negocio:** compartir internet desde un celular. Debe venir en la guía rápida.

---

## 14. Seguridad y datos personales

- Contraseñas y PIN con hash y sal (PBKDF2). Credenciales de equipo y sesión: 256 bits aleatorios; el servidor solo guarda su huella.
- En navegador, la sesión viaja en cookie `HttpOnly`, `Secure` y `SameSite=Lax`. En la app instalada se guarda en el almacén seguro de Android y viaja en los encabezados `X-Session-Token` y `X-Device-Token`, que la API solo acepta desde el origen de la app instalada.
- Desactivar una persona o un equipo corta su conexión de inmediato.
- `public_token`: 128 bits aleatorios, nunca derivado del número. Deja de responder 12 horas después de cerrar el pedido.
- Límites por IP en rutas públicas: 600 lecturas y 60 cambios por minuto. Son amplios porque todos los clientes conectados al wifi de una tienda llegan con la misma IP. Cada negocio puede capturar 5 códigos de tele cada 10 minutos.
- La página del cliente nunca recibe datos de otros pedidos, solo la cantidad que va antes.
- CORS cerrado a los dominios propios y al origen de Capacitor. La página del cliente solo alcanza `/api/public` y `/hubs/public`: aunque ahí hubiera una sesión del negocio, no puede usarla. Además, la API rechaza cualquier cambio que venga de otra página.
- Una ruta nueva que no diga quién puede usarla queda cerrada.
- Render pone delante de la API un filtro contra ataques y no se le da la vuelta. Si un nombre o un motivo se parece a un ataque, ese envío no llega y la app lo ve como falta de internet. Para que no detenga a los demás, tras dos fallas con internet la app busca cuál es y lo manda sin signos, con su mismo `commandId`. En Administración y en el panel de plataforma, si el servidor sí contesta, la app no dice "Sin internet": pide quitar los signos raros.
- Los enlaces de subida de fotos valen para un solo archivo, con tipo y tamaño fijos.
- Las llaves de avisos de cada negocio se guardan cifradas.
- Los nombres de clientes se borran a los 90 días, y los visitantes y suscripciones sin uso también. Una tarea diaria lo hace.
- **No se piden correos, y el teléfono solo a quien ordena desde la app** (sección 5). Se borra con el corte; lo que queda es una huella con la pimienta y el negocio.
- **Lo público es solo lo que el dueño encendió.** La función `listed_stores` dice qué tiendas aparecen, dónde quedan, si hay alguien y cómo se llaman sus categorías y productos disponibles, para poder buscarlas. Nada más; su menú y horario se leen después, una por una, con el aislamiento de siempre. Una tienda apagada, en práctica o en pausa contesta igual que una que no existe.
- La ubicación del cliente llega redondeada a un kilómetro, no se guarda y no se escribe en los registros. La dirección que busca tampoco.
- **La cámara del mostrador solo lee el código.** La imagen no se guarda ni sale de la tableta. En la app instalada, Android pide el permiso la primera vez.
- Al ver un mapa, OpenFreeMap sabe qué parte se mira, pero no quién es ni qué pidió. El aviso de privacidad lo dice.
- La página del cliente enlaza un aviso de privacidad breve. Un abogado debe revisarlo antes de cobrarle al segundo negocio.
- Ningún secreto en el repositorio. Los registros no incluyen credenciales, PIN ni cadenas de conexión.
- El panel de plataforma registra cada acción sobre un negocio y no muestra datos de sus clientes.

---

## 15. Reportes

Por día de venta, semana, mes y toda la prueba. La semana y el mes juntan días de venta completos, por la fecha en que se abrió la caja: lo vendido después de la medianoche pertenece a la noche en que empezó.

| Dato | Cálculo |
|---|---|
| Pedidos y venta | Pedidos no cancelados, y suma de sus productos que cuentan |
| **Vendido en agregados** | Productos con `added_later` que cuentan, en cantidad y dinero |
| Cobros por método | Pagos menos devoluciones |
| Cortes | Esperado, contado, diferencia, motivo, quién abrió y quién cerró |
| Entradas y salidas | Por motivo |
| Tiempo de espera típico | Mediana de `ready_at − created_at` |
| Hora más cargada | Hora local con más pedidos creados |
| Lo más vendido | Los 5 productos con más unidades |
| Cancelaciones y merma | Por motivo y por persona |
| Insumos | Usado estimado contra contado |
| Horas del personal | Suma de asistencias con entrada y salida, sin las que se quitaron |
| Avisos | Enviados y fallidos |
| Tiempo sin internet | Suma de los cortes del mostrador |

Lo hecho en práctica no se incluye. Se puede descargar en CSV, que Excel abre con doble clic.

---

## 16. Contratación, prueba y plataforma

- **Práctica:** un negocio nuevo empieza aquí. Todo se marca `is_practice` y una franja visible dice "Práctica".
- **"Empezar prueba"** arranca 15 días. Lo hecho en práctica no se borra: sus cortes quedan guardados con la palabra "Práctica" y no entran en los reportes. Así no se gastan días en instalar ni en enseñar.
- **Un solo plan** con todo incluido. El precio es configuración (`Plan__MonthlyPriceMxn`, valor inicial 299).
- **"Empezar prueba" la toca el dueño**, con el día de práctica ya cerrado y sus precios confirmados.
- Estados: `practice` → `trial` → `active` → `past_due` → `suspended`. Vencer y quedar en pausa se calcula con las fechas en ese momento: no depende de un proceso a medianoche.
- El último día pagado se cubre completo, hasta la medianoche de la ciudad del negocio.
- Tres días antes del vencimiento aparece un aviso, solo para el dueño.
- Al vencer hay 5 días de gracia. Después pasa a `suspended`: no se puede **abrir un día nuevo**, pero se consulta todo.
- **Nunca se suspende a media venta.** Un día abierto se termina con normalidad hasta su corte, y si la tableta lo abrió sin internet, también se respeta.
- La mensualidad se cobra fuera del sistema y se registra en el panel.

### Panel de plataforma

Solo para nosotros, con usuario y contraseña de plataforma: crear negocio, ver estado del plan, registrar pago, suspender o reactivar, restablecer el acceso del dueño y ver última actividad. No permite entrar a ver pedidos ni clientes.

- Vive en `/plataforma`, con su propia sesión. No existe en la app instalada en las tabletas.
- Cada acción queda en el historial del negocio: qué, quién, cuándo y, si fue un pago, cuánto y hasta qué día cubre.
- La pausa pide un motivo, y "Otro" deja escribirlo. Se respeta el día que esté abierto.
- El enlace del dueño sirve una vez, vence en una hora y no se vuelve a mostrar.

Comandos de `api/src/Admin`, para el primer arranque y emergencias:

```text
platform create-admin --username <usuario>
business create --name "Elotes Luna" --slug elotes-luna --timezone America/Matamoros --owner <usuario> --owner-name "Ana" --template snack
business status --slug elotes-luna
business reset-owner --slug elotes-luna --owner <usuario> --app https://negocio.ejemplo.com
plan pay --slug elotes-luna --until 2027-02-28
```

Las contraseñas temporales se generan solas y se muestran una sola vez. `--template snack` es opcional y llena el menú inicial.

---

## 17. Diseño

### Idea

**La vitrina.** Un aparador limpio y claro donde **la comida es lo más llamativo de la pantalla**. Los productos van sobre fondos suaves, el pedido es un ticket de papel y hay un solo color fuerte para lo que sigue. Se eligió el 28 de diciembre de 2026 entre tres direcciones.

Parte de dos tendencias reales de 2027: **Aqua Splash**, color del año de Pantone, y **Energy Orange** con **Luminous Blue**, de los colores clave de WGSN y Coloro. No es solo moda: el agua es casi el opuesto del naranja y el rojo de la comida preparada, así que las fotos resaltan solas.

### Relieve: lo que se toca se nota

La pantalla no es un lienzo plano. Cada cosa dice con su forma qué se puede hacer con ella:

| Qué es | Cómo se ve | En el código |
|---|---|---|
| **Se toca** | Tiene grosor: descansa levantado, con un canto más oscuro abajo, y **se hunde al tocarlo** | `.key`, `.button` |
| **Está elegido** | Se queda hundido y en azul | `aria-pressed="true"`, `aria-current` o su casilla marcada |
| **No se puede tocar todavía** | Hundido, gris y sin sombra | `:disabled` |
| **Se escribe ahí** | Hundido, como un hueco | `.input` |
| **Solo se lee** | Plano, sin sombra | Sin clase |

Un color por tipo de acción:

| Botón | Para qué | En el código |
|---|---|---|
| Naranja, el más grueso | La acción principal de la pantalla | `.button-primary` |
| Tinta | Una decisión con peso que no es la principal: "Ya cayó", "Hacer corte" | `.button-strong` |
| Rojo | Quitar o cancelar | `.button-danger` |
| Blanco | Todo lo demás | `.button` |

Entre dos teclas van 10 px o más, para que se vea el canto. **Nada que se toque se disfraza de texto:** no hay enlaces subrayados sueltos. Los tamaños, colores y sombras viven en `web/projects/shared/src/styles`; una pantalla nunca inventa los suyos.

### Colores

| Nombre | Color | Uso | Texto encima | Contraste |
|---|---|---|---|---|
| **Agua** | `#85CED1` | Marca, encabezado y página del cliente | Tinta | 8.9:1 |
| Agua suave | `#E1F3F3` | Zonas de apoyo y casillas marcadas | Tinta | 13.9:1 |
| Piso | `#F4FAFA` | Fondo general | Tinta | 15.1:1 |
| **Naranja** | `#FF6A2B` | **Solo la acción principal** de cada pantalla | Tinta | 5.6:1 |
| Elote | `#FFC833` | Agregado, cambió, falta cobrar | Tinta | 10.3:1 |
| Limón | `#B9DC45` | Listo, cuadra, conectado | Tinta | 10.2:1 |
| Azul | `#2A3FE0` | Solicitudes de clientes y selección | Blanco | 7.3:1 |
| Rojo | `#C21F3A` | Tarde, error, cancelar | Blanco | 5.9:1 |
| Tinta | `#16213D` | Texto y elementos oscuros | Blanco | 15.9:1 |
| Noche | `#101A33` | Fondo de Cocina y Tele | Blanco | 17.3:1 |
| Gris | `#4F5B73` | Texto secundario | Sobre blanco | 6.8:1 |

**El fondo es papel de envoltura, no un color liso.** Lleva antojos dibujados en el mismo tono (elote, vaso, limón, chile, fresa, totopo) y una luz suave que cae desde arriba. Es más marcado en el marco agua y muy tenue donde se trabaja, para que la comida siga mandando. No se mueve ni usa filtros, así que no gasta batería. Vive en un solo archivo, `background.css`; lo que se queda fijo al desplazar usa el color liso. Cocina y Tele siguen lisas, para leerse de lejos.

Cada color que se toca tiene su canto, el mismo tono más oscuro (`--canto-naranja`, por ejemplo). Los billetes usan su color real. Los dibujos de comida van sobre cinco fondos suaves: durazno, elote, cielo, fresa y menta.

**El naranja nunca lleva texto blanco** (2.9:1, no se lee). El color jamás es la única señal: siempre va con texto o icono. Cada negocio pone su nombre y logo; los colores de acción no cambian, para que el sistema se aprenda una sola vez.

### Letras

- **Gabarito** para números de pedido, estados, precios grandes y títulos: gruesa, redonda y fácil de leer de lejos.
- **Figtree** para todo lo demás, con cifras de ancho fijo en precios y tiempos.
- Van dentro de la app, no desde internet. Texto de 16 px como mínimo. Solo las palabras que acompañan un dibujo, un icono o un número, en las barras y botones de celular, bajan a 14 o 15 px, y a 13 px en los de 320 px de ancho.

### Qué control va en cada equipo

La pregunta siempre es la misma: **¿hay lugar para enseñarlo sin tapar lo que la persona está viendo?** La tableta acostada sí tiene; el celular no. El cambio es a los 900 px de ancho (`WideScreen`).

| Para | Tableta acostada y computadora | Tableta parada y celular | Por qué |
|---|---|---|---|
| Opciones de un producto | A un lado, en el lugar del pedido | Hoja desde abajo, con el botón siempre a la vista | Una ventana en medio tapa el menú y obliga a cerrarla en cada producto |
| Ver un pedido | A un lado de la lista | Hoja desde abajo | Se pasa de un pedido a otro sin abrir y cerrar |
| Categorías | Columna que crece hacia abajo, con "Todo" siempre arriba | La misma columna, más angosta | Una fila horizontal esconde las que no caben, y en celular casi todas |
| PIN y contar dinero | Teclado siempre a un lado | Teclado en una hoja, al tocar | Lo que se usa siempre en el mismo lugar no se busca |
| Cobrar | Pantalla completa, con la cuenta a un lado | Pantalla completa | Es un paso con varias decisiones, no un aviso |
| Cambiar de sección | Mostrador: arriba. Administración: a la izquierda | Celular: abajo. Tableta parada: Mostrador arriba, Administración abajo | En celular se sostiene con una mano y el pulgar llega abajo |
| Acción principal | Mostrador: abajo a la derecha. Administración: arriba a la derecha | Mostrador: abajo. Administración: arriba, junto al título | Vender es repetir el mismo movimiento; administrar es buscar y luego actuar |
| Elegir una de pocas | Botones a la vista | Botones a la vista | Un toque en lugar de dos, y se ve todo lo que hay |
| Elegir una de muchas | Lista que se despliega | Lista del teléfono | Muchos botones no caben ni se leen de un vistazo |
| Sí o no | Renglón completo con casilla | Renglón completo con casilla | Un cuadrito es difícil de atinar |
| Un formulario | Ventana en medio, hasta en dos columnas | Hoja desde abajo | Ahí sí conviene detenerse: se hace una cosa y se guarda |

**Un deslizamiento horizontal nunca es la única forma de llegar a algo.**

### Reglas de uso

| Principio | Cómo se aplica |
|---|---|
| Una acción principal por pantalla | Un solo botón naranja, siempre en el mismo lugar (tabla de arriba) |
| Reconocer, no recordar | Foto, nombre y precio juntos; los iconos siempre llevan texto |
| Dedo ocupado o con chamoy | Botones de 56 px en Mostrador, 64 px en Cocina y 48 px en celular, con 10 px o más de separación |
| Lo común ya viene elegido | Efectivo, tamaño más vendido, caja chica anterior |
| Nada se mueve solo | Posiciones fijas; lo nuevo entra sin empujar lo que se está tocando |
| Deshacer antes que preguntar | Solo se confirma lo que no tiene regreso: cerrar el día, desvincular un equipo, empezar prueba |
| Respuesta inmediata | Menos de 100 ms al toque, con cambio visible |
| Nada escondido | Sin gestos secretos ni toques prolongados |
| El antojo manda | En la app del cliente, la foto o el dibujo va grande, de orilla a orilla, y el precio en un cartelito amarillo inclinado, como en los puestos. El cartelito solo se lee |
| Lo que tarda no brinca | Mientras carga se ven huecos del tamaño de lo que viene. Una tienda que ya se vio en la lista abre al instante y su menú llega después |
| Pantalla vacía con salida | Siempre dice qué hacer: "Aún no hay pedidos. Toca un producto." |
| Ayuda en su lugar | La primera vez, una indicación corta junto al botón. Se cierra y no vuelve. En los formularios de Menú y Proveedores, un "?" junto a cada dato explica qué va ahí: abre con un toque en celular y tableta, y también con el cursor o el teclado en computadora. |

Además: iconos en SVG y dibujos de comida en WebP, sin emojis; sin vidrio ni desenfoques, por rendimiento en tabletas económicas; animaciones de 150 a 420 ms que se apagan si el equipo pide menos movimiento; la pantalla no se apaga en ningún equipo.

### Textos

Español de México, de tú, con verbo primero. **Botones de 1 a 3 palabras; avisos de 8 palabras o menos por frase.** Se dice qué pasó y qué hacer.

| Situación | Sí | No |
|---|---|---|
| Falta dinero | "Faltan $35" | "El monto ingresado es insuficiente" |
| Cambio | "Dale $15 de cambio" | "Cambio: 15.00 MXN" |
| Enviado | "Enviado a cocina" | "La operación se realizó con éxito" |
| Sin internet | "Sin internet. Sigue vendiendo." | "Error de conexión con el servidor" |
| Poco insumo | "Quedan unos 8 vasos" | "Stock por debajo del umbral mínimo" |
| Contraseña mal | "Usuario o contraseña incorrectos" | "Error 401" |
| Corte cuadrado | "Cuadra exacto" | "Diferencia de arqueo: 0.00" |
| Pedido listo | "¡Antojo listo!" | "Su orden ha cambiado de estado" |

### Plantilla de menú

`plantilla-snack.json` sirve para arrancar rápido y todo se puede editar. **Los precios son de ejemplo:** el arranque guiado pide confirmarlos antes de "Empezar prueba".

| Categoría | Productos | Obligatorio | Opcional |
|---|---|---|---|
| Papas preparadas | Tostitos preparados 75, Tostielote 85, Papas con todo 80 | Tipo de bolsa | Toppings, Salsas, Quitar |
| Elotes | Elote en vaso 55, Elote entero 45 | Tamaño (solo vaso) | Queso extra +15, Quitar |
| Maruchan y nachos | Maruchan preparada 70, Nachos 60 | Ninguno | Toppings, Quitar |
| Fresas y postres | Fresas con crema 75, Mango con crema 75 | Tamaño | Extras dulces |
| Bebidas | Agua fresca 35, Chamoyada 65, Frappé 70 | Tamaño | Chamoy +10, Poco hielo |

---

## 18. Fases

Cada fase termina con pruebas en verde, incluida la de aislamiento, y con commit y push. **Con la Fase 7 terminada ya se puede probar en un negocio real;** las siguientes suman sin detener la operación.

### Fase 0. Base
Secciones 0, 10, 11, 17 y 19.
- **Poner el repositorio en privado** antes del primer push. Hoy responde como público.
- `CLAUDE.md`, estructura, linters e integración continua.
- La conexión de `docs/bd.txt` pasa a los secretos locales de .NET y a las variables de Render.
- API en .NET 11 con Dockerfile, `/health` y migración inicial. Roles separados: migraciones y `app_runtime`.
- Dos apps de Angular que compilan, con colores, letras e iconos compartidos.

**Listo cuando:** en una máquina limpia, siguiendo el `README`, todo corre en menos de 15 minutos; la integración continua pasa; y una prueba confirma que `app_runtime` no puede saltarse RLS.

### Fase 1. Negocios, acceso y aislamiento
Secciones 3, 4.1, 14 y 16.
- Usuarios, contraseñas, PIN, permisos, sesiones, vinculación de equipos y comandos de administración.
- Recorrido automático de aislamiento con dos negocios.

**Listo cuando:** se crea un negocio, el dueño entra, cambia su contraseña, crea su PIN y vincula una tableta; y ninguna llamada de un negocio obtiene ni modifica datos de otro.

### Fase 2. Reglas y comandos
Secciones 5 y 12.
- Dominio completo, los comandos, `snapshot`, `changes`, `ping` y el aviso en vivo a las pantallas del negocio.
- Casos de prueba en JSON compartidos entre C# y TypeScript.

**Listo cuando:** repetir un lote no cambia nada; dos comandos simultáneos no duplican números; y la fórmula de caja coincide con 20 casos hechos a mano.

### Fase 3. Menú y fotos
Secciones 4.12 y 6.
- Categorías, productos, opciones, orden, plantilla y carga de fotos completa.

**Listo cuando:** 12 fotos tomadas con un celular real quedan publicadas y asignadas en menos de 3 minutos; una sola tarda menos de 5 segundos con 4G; y un archivo disfrazado de imagen se rechaza.

### Fase 4. Caja y Mostrador
Secciones 4.2 a 4.6, 4.8 y 17.
- Abrir caja, tomar pedido, cobrar con cambio, QR, abiertos, movimientos y corte.

**Listo cuando:** se cumplen R1, R2, R3, R10 y R12; y un día con los tres métodos de pago, un pago dividido, una devolución y dos salidas cuadra al centavo.

### Fase 5. Cocina y edición
Secciones 4.7 y 4.9.
- Cocina, filtros, sonidos, edición de pedidos, cancelaciones, saldos y "Deshacer".

**Listo cuando:** un pedido aparece en la otra tableta en menos de 1 segundo; con la fila llena, un cliente cambia un producto y agrega otro, cocina ve ambos resaltados en su misma tarjeta, y no se puede entregar sin cobrar la diferencia.

### Fase 6. Sin internet y app instalada
Sección 13.
- Actualizar a Node 24. SQLite, `outbox`, fotos locales, modo un solo equipo y APK para tabletas.

**Listo cuando:** en una tableta real se corta el internet, se abre caja, se toman 20 pedidos, se edita uno, se entrega la mitad, se reinicia la tableta y al volver la conexión todo queda igual en el servidor, sin duplicados.

### Fase 7. Cliente y avisos
Sección 9.
- **Una prueba corta en un iPhone y un Android reales** del permiso, "Agregar a inicio" y la unión con Safari. Se construyó antes de poder hacerla, y se comprobó con Chrome de computadora y el servicio de avisos real. **Sigue pendiente**: Android se puede probar por USB (README) y iPhone necesita la página publicada con `https`. Si algo no se comporta como se espera, se ajusta la sección 9.
- Página en vivo, solicitudes, avisos y pasos para iPhone.
- Lo que el cliente pida desde su página solo se acepta si algún mostrador dio señal hace poco. Si no, le dice que lo pida en el mostrador.

**Listo cuando:** funciona en Safari y Chrome reales; el aviso llega una sola vez y en menos de 20 segundos; deshacer dentro de los 10 segundos lo evita; la misma persona en dos tiendas recibe solo lo de cada una; y la página pesa menos de 300 KB comprimida, sin contar fotos.

### Fase 8. Insumos y proveedores
Sección 7.
- Insumos, cantidades por producto y opción, avisos, conteos, proveedores, lista de compras y compras.
- En celular, la barra de Administración muestra cuatro secciones y "Más" con el resto, para que todas quepan.

**Listo cuando:** vender 30 productos descuenta lo mismo que un cálculo a mano; la alerta aparece al llegar al mínimo y no cambia nada hasta que alguien responde; y una compra pagada de la caja cuadra en el corte.

### Fase 9. Personal y horarios
Sección 8.
- Turnos, entrada y salida con y sin internet, correcciones, horario del negocio y su lugar en la página del cliente.
- La sección "Hoy", con quién está trabajando, llega con los reportes en la Fase 11.

**Listo cuando:** un turno que cruza la medianoche suma bien sus horas y una corrección conserva el valor anterior.

### Fase 10. Tele
Sección 4.10.
- APK compatible con Google TV: lanzador, banner y pantalla táctil no obligatoria. Es el mismo archivo que se instala en las tabletas.
- Android no deja que una app se abra sola al encender, salvo que la persona permita "Mostrar sobre otras apps". La pantalla del código lo ofrece con un botón. Con ese permiso también vuelve al frente al salir del reposo.
- Si a Android le falta memoria y cierra la página, la app la vuelve a abrir. Vale también para las tabletas.

**Listo cuando:** corre 12 horas seguidas en un Google TV real, se recupera sola de un corte y se lee a 5 metros.

### Fase 11. Reportes, plan y plataforma
Secciones 15 y 16.
- Reportes, la sección "Hoy", práctica, prueba, arranque guiado y panel de plataforma.

**Listo cuando:** el reporte coincide con un cálculo a mano sobre 30 pedidos, y un negocio vencido termina su día abierto sin interrupciones.

### Fase 13. Una sola app y antojos cerca

Secciones: 9 (una sola app, antojos cerca), 14 y 22. Se construye antes de la salida.

- La página del cliente se guarda siempre como Antojo Listo, desde cualquier pedido.
- Portada con sus pedidos en curso y las tiendas de su alrededor, en lista o en mapa, por antojo y con buscador; página de cada tienda con portada, menú, opciones, mapa, horario y cómo llegar.
- El dueño sube su foto de portada, enciende "Aparecer en Antojo Listo", busca su dirección y deja el pin en su puerta. Las tiendas a donde va a surtirse se ponen igual.
- **Lista cuando:** alguien guarda la app desde un pedido, dice dónde está, ve solo tiendas de su zona, encuentra una abierta por su nombre, por un antojo y en el mapa, y llega a ella; una tienda apagada, en práctica o en pausa no sale por ningún camino; y una prueba confirma que el directorio no lee pedidos, clientes ni costos.

### Fase 14. Pide y recoge

Secciones: 5 (pide y recoge), 9, 12, 14 y 22. Se construye y se prueba en staging. **Para abrirla al público falta** la revisión del abogado y del contador (sección 22).

- El cliente arma su pedido en la página de la tienda, pone su nombre y su teléfono, lo manda y ve en vivo si lo aceptaron y a qué hora queda.
- Mostrador recibe la solicitud con sonido en cualquier pantalla, ve el teléfono para confirmarla, la acepta con minutos o la rechaza con motivo.
- El dueño enciende "Recibir pedidos por la app" y ve a quién bloqueó.
- **Lista cuando:** un pedido hecho desde un celular llega a cocina solo después de aceptarlo, se cobra al recoger y el corte cuadra; una solicitud sin contestar se cancela sola y le avisa al cliente; dos mostradores no pueden aceptar la misma; un celular o un teléfono no puede tener dos pedidos en la misma tienda; a quien se bloquea no puede volver a pedir cambiando de celular ni borrando sus datos; el teléfono se borra con el corte; y una prueba confirma que una tienda nunca ve lo de otra.

### Fase 15. Recoger con QR

Secciones: 4.6, 5 (pide y recoge), 9 y 14.

- El cliente enseña el QR y el número de su pedido; Mostrador lo escanea y abre justo ese.
- El lector es el del equipo (`BarcodeDetector`), que en Android es el más rápido. Donde no existe o falla, como en iPhone, entra uno propio (`jsqr`) que se baja solo al usarlo.
- **Lista cuando:** se escanea la pantalla de un celular y se abre su pedido, también sin internet; uno ya entregado dice quién y a qué hora; el de otra tienda no enseña nada; la cámara queda apagada al terminar; y una tableta sin cámara o sin permiso sigue entregando por número.

### Fase 16. Avisar con la tableta apagada

Secciones: 5 (pide y recoge) y 14.

- La app instalada registra a dónde llamarle y suena aunque no se vea. En un navegador todo sigue igual.
- El servidor llama a los mostradores al llegar un pedido, los calla al contestarse y avisa si se quedó uno sin contestar.
- Una tableta dormida cuenta para recibir pedidos solo mientras responda.
- **Lista cuando:** en una tableta real, con la pantalla apagada y después con la app cerrada, un pedido la hace sonar en segundos; al tocarlo se abre; al contestarlo en otro equipo se calla; y ninguna tienda hace sonar a otra.

### Fase 12. Salida con el primer negocio
**Primero, simulación en local.** Robots que usan la app en Chrome como la usaría gente sin experiencia: varias personas por tienda y al menos 5 tiendas vendiendo a la vez durante 6 horas, con cortes de internet y reinicios del servidor. Un contador aparte revisa que el dinero cuadre y que nada se mezcle entre tiendas. Después de publicar se hace otra ronda en la página real.

- [ ] Precios, opciones y fotos confirmados con el dueño.
- [ ] Servicios de pago activos (sección 19) y respaldo de la base restaurado una vez como prueba.
- [ ] Alertas por caída de la API y por avisos fallidos.
- [ ] Tabletas con la app fijada, sin bloqueo automático y con cargador en su lugar.
- [ ] Guía de una página: abrir, cobrar, editar, marcar, corte y qué hacer sin internet.
- [ ] Una hora de práctica con todo el personal, en un momento tranquilo.
- [ ] La libreta a la mano los primeros dos días.
- [ ] Precio después de la prueba acordado **antes** de empezarla.

**Listo cuando:** el personal toma 10 pedidos seguidos y hace un corte sin ayuda.

---

## 19. Servicios y configuración

| Servicio | Uso | Costo aproximado |
|---|---|---|
| Render, instancia Starter, región Ohio | API | US$7 al mes |
| Vercel Pro | App del negocio y página del cliente | US$20 al mes |
| Neon | PostgreSQL | Por uso, pocos dólares al mes al inicio |
| Cloudflare R2 | Fotos | Gratis hasta 10 GB al mes y sin cobro por descarga |
| OpenFreeMap y Photon | Mapa y buscador de direcciones | Gratis y sin cuenta |
| Dominio | Las cuatro direcciones | Pago anual |

- **El plan gratuito de Vercel prohíbe el uso comercial.** Sirve para desarrollar; antes del primer negocio que pague hay que pasar a Pro.
- La instancia gratuita de Render no sirve para operar: se duerme tras 15 minutos sin tráfico y tarda cerca de un minuto en despertar.

Variables de entorno de la API:

```text
ConnectionStrings__App            conexión agrupada de Neon, rol app_runtime
ConnectionStrings__Migrations     conexión directa de Neon, rol administrador. Solo en la computadora que migra, nunca en Render
App__CustomerBaseUrl              dirección de la página del cliente
App__AllowedOrigins               orígenes permitidos
App__ClientIpHeader               encabezado con la dirección real del visitante; en Render, CF-Connecting-IP
Auth__TokenPepper                 secreto para las huellas de credenciales
Auth__SigningKey                  firma de sesiones
Secrets__EncryptionKey            cifra las llaves de avisos de cada negocio
Push__ContactUrl                  dirección de contacto que exige Web Push
Firebase__ServiceAccount          opcional: el archivo completo de la cuenta de servicio, para avisar con la tableta apagada
R2__Endpoint                      https://(cuenta).r2.cloudflarestorage.com
R2__AccessKeyId
R2__SecretAccessKey
R2__UploadsBucket                 privado
R2__PhotosBucket                  público
R2__PublicBaseUrl                 dominio de las fotos
Plan__MonthlyPriceMxn             299
Plan__TrialDays                   15
Plan__GraceDays                   5
Places__SearchUrl                 opcional; buscador de direcciones propio en lugar del público
```

En desarrollo todo va en los secretos de usuario de .NET. En producción, en Render. Se incluye un `.env.example` solo con los nombres.

### Distribución de la app

- **Primer negocio:** APK firmado, instalado directamente.
- **Desde el segundo:** prueba interna de Google Play, que admite hasta 100 probadores y actualiza sola.
- Google está extendiendo la verificación de desarrolladores para instalar apps en Android. Hay que registrar la cuenta y el nombre del paquete antes de distribuir.
- La llave de firma se guarda en dos lugares fuera del repositorio. Si se pierde, no se puede actualizar la app instalada.

---

## 20. Pruebas de punta a punta

Con Playwright: mostrador, cocina, tele y cliente abiertos a la vez, y **siempre con un segundo negocio trabajando en paralelo**.

1. Abrir caja con lo que quedó ayer, tres productos en efectivo con cambio, hechos por partes y entregados.
2. El cliente agrega desde su celular; cocina acepta; se cobra la diferencia al entregar.
3. El cliente agrega; cocina rechaza con motivo; el total no cambia.
4. Se cambia de chico a grande un producto enviado; cocina ve "Cambió" y falta cobrar la diferencia.
5. Se agrega a un pedido listo; regresa a cocina y vuelve a estar listo.
6. Se marca el último producto por error, se deshace y no sale ningún aviso.
7. Se cancela un pedido pagado; sigue visible hasta devolver, y el corte lo refleja.
8. Pago dividido entre efectivo y tarjeta; cada parte llega a su método en el corte.
9. Día abierto a las 6 p. m. y cortado a las 2:30 a. m.; todo pertenece a la misma fecha.
10. No se puede cerrar con un pedido abierto ni con una transferencia por revisar.
11. El mostrador trabaja sin conexión, se recarga y sincroniza sin duplicar.
12. Cambia el precio en el menú; los pedidos anteriores conservan el suyo.
13. Un insumo llega al mínimo; avisa, se cuenta y se corrige. Ningún producto se marca agotado solo.
14. El negocio A usa el enlace, el equipo, la foto y el cliente del negocio B: todo se rechaza.
15. El mismo celular sigue un pedido en cada negocio; cada aviso llega con el nombre y enlace correctos.
16. Una persona de cocina intenta hacer un corte llamando directo a la API: se rechaza. Lo mismo alguien de caja sin ese permiso.
17. Tres mostradores venden a la vez en el mismo día: los números no se repiten y el corte dice cuánto cobró cada quien.
18. Con 40 pedidos abiertos, Cocina responde a cada toque en menos de 100 ms.

---

## 21. Pendientes por confirmar

Ninguno detiene las Fases 0 a 3. Cada uno ya tiene un valor inicial.

| Pregunta | Valor inicial |
|---|---|
| ¿Se compra `antojolisto.com` o `antojolisto.app`? | Al 26 de diciembre de 2026 ambos aparecían sin registrar |
| ¿El nombre está libre como marca? | Buscarlo en el IMPI antes de imprimir o anunciar |
| ¿Cuánto se cobra al mes? | $299. Mercado Pago anuncia su sistema para restaurantes en $149 al mes, así que hay que vender lo que ese no hace: fila en vivo, avisos y agregados desde el celular. |
| ¿Se manejan propinas? | No. Si se cobran con tarjeta, descuadran el total de la terminal y habría que registrarlas. |
| ¿Quien cobra ve la diferencia del corte? | Sí, configurable |
| ¿Se muestran nombres en la tele? | Nombre y número, configurable |
| ¿Quién compra las tabletas y el Google TV? | El negocio |
| ¿Cómo avisa un pedido de la app con la tableta apagada? | Con Firebase Cloud Messaging, sin costo, en la app instalada. La tienda sigue recibiendo pedidos con la tableta dormida |
| ¿Se construye "pide y recoge"? | Sí, es la Fase 14. Se prueba en staging y no se abre al público hasta la revisión legal y fiscal |

---

## 22. Fase futura: pedir y pagar desde el enlace

"Pide y recoge" es la **Fase 14**. **Pagar en línea y a domicilio no se construyen hasta definirlos a detalle.**

Reglas desde hoy:

- **El dinero va directo del cliente al negocio.** Nunca pasa por nuestra cuenta.
- **Jamás se pide ni se guarda la contraseña del banco de nadie.**

### Un lugar para encontrar antojos

Idea de Eduardo del 30 de diciembre de 2026: que la gente entre, vea qué tienda está abierta, ordene y pase a recoger, con entrega a domicilio solo si la tienda la ofrece. **Lo primero, explorar, es la Fase 13.** Lo demás sigue por definir.

**Qué seríamos:** un directorio con "pide y recoge". La tienda vende, cobra y entrega; nosotros ponemos la herramienta. No tendríamos repartidores, ni comisión por venta, ni el dinero en nuestras manos.

| Etapa | Qué hace el cliente | Qué necesita la tienda |
|---|---|---|
| 1. Antojos cerca (**Fase 13**) | Busca entre las tiendas de su zona, ve cuáles están abiertas, su menú y cómo llegar. Pide en el mostrador. | Encender "Aparecer en Antojo Listo" y poner su dirección |
| 2. Pide y recoge (**Fase 14**) | Ordena desde la app y paga al recoger | Encender "Recibir pedidos por la app" |
| 3. A domicilio | Pide que se lo lleven | Encenderlo, y poner su zona, costo y pedido mínimo. Reparte con su propia gente. |
| 4. Pago en línea | Paga antes de llegar | Conectar su cuenta |

Al principio habrá pocas tiendas en cada ciudad. Por eso la portada empieza con los pedidos de cada quien, y donde todavía no hay ninguna tienda lo dice claro, sin mandar a nadie a otra ciudad.

**Reglas:**

- **"Abierto" significa que hay alguien:** está en horario, la caja está abierta y la tienda recibe pedidos. Un horario escrito no basta.
- **El pedido llega como solicitud.** Entra a la fila cuando la tienda lo acepta y dice en cuántos minutos. Si nadie contesta, se cancela solo y se le avisa al cliente.
- **Contra pedidos falsos:** teléfono obligatorio para que la tienda confirme antes de preparar, uno abierto a la vez por celular y por teléfono, y la tienda puede bloquear a quien no llegue o haga bromas. Pagar en línea por adelantado sería el freno más fuerte.
- **Los clientes no se mezclan.** El directorio solo lee lo que cada tienda decidió hacer público: nombre, foto, dirección, horario y menú. Lo que alguien pidió en una tienda, otra nunca lo ve.

**Cómo nos protegemos en la entrega y con los datos:**

- **No asignamos, rastreamos ni calificamos repartidores.** La Ley Federal del Trabajo trata como plataforma digital a quien asigna tareas a trabajadores y los supervisa por medio de un sistema (artículos 291-A y 291-B). Quien reparte es de la tienda y la tienda responde por él.
- **Antes de confirmar, el cliente ve** quién vende, quién entrega, el costo total y a quién reclamarle: nombre, dirección y teléfono de la tienda. La Ley Federal de Protección al Consumidor pide esa información antes de comprar (artículo 76 Bis).
- **Se piden los datos mínimos.** Para recoger, nombre y teléfono. Para domicilio, también la dirección. Los ve únicamente esa tienda, mientras hacen falta. **El teléfono se borra con el corte y la dirección al entregar**; en los reportes queda el pedido sin ellos.
- **La tienda es la responsable de los datos y nosotros los tratamos por su encargo.** Se firma en los términos al contratar, y el aviso de privacidad corto sale antes de pedir la dirección.
- Nunca se guarda la ubicación en vivo del cliente. Para ver tiendas cerca, a la API solo le llega el punto redondeado a un kilómetro; la distancia se mide en su celular.

**Falta antes de abrirla al público:** que un abogado revise términos, aviso de privacidad y entrega; que un contador confirme lo fiscal de abajo; y decidir si el directorio va incluido en la mensualidad.

**Lo fiscal, para el contador.** Leído el 30 de diciembre de 2026 en la LIVA (artículos 1o.-A BIS, 18-B y 18-J) y la LISR (113-A). No es asesoría:

- Quien acerca a vendedores y compradores por internet y cobra por ello cuenta como intermediario, aunque sea mexicano. Nosotros cobramos mensualidad.
- La retención de IVA aplica **cuando la plataforma cobra el precio** por cuenta del vendedor. La de ISR, sobre lo que la persona física recibe por medio de la plataforma. Que el dinero caiga directo en la cuenta del negocio nos aleja de las dos.
- **Aunque no cobremos**, la ley pide informar al SAT cada mes de los vendedores: nombre, RFC, CURP, domicilio, cuenta y monto. Si nos toca, habría que pedir esos datos al contratar.

### Pago en línea: qué servicio

Investigado el 30 de diciembre de 2026. Requisitos de Eduardo: que el dinero le caiga al negocio, que sea fácil, barato y que nosotros no pongamos nada. **Ninguno de los cuatro cobra renta ni alta.** La comisión la paga el negocio.

| | Comisión con tarjeta | En una venta de $100 | En una de $50 | Cómo se conecta el negocio |
|---|---|---:|---:|---|
| **Clip** | 3.6% + IVA, sin cuota fija | **$4.18** | **$2.09** | Crea su llave en Clip y la pega en Ajustes |
| Conekta | 3.4% + $3 + IVA por API | $7.42 | $5.45 | Pega su llave. Repartir cobros entre negocios se cotiza aparte |
| Stripe | 3.6% + $3 + IVA | $7.66 | $5.57 | Se da de alta en un formulario de Stripe desde nuestra app |
| Mercado Pago | 3.49% + $4 + IVA al instante; 2.95% a 30 días | $8.05 a $8.69 | $6.02 a $6.66 | Toca "Conectar" y autoriza con su cuenta |

**Primero Clip.** En ventas chicas la cuota fija pesa más que el porcentaje, y es el único que no la tiene. El dueño se verifica con su INE y una selfie, acepta tarjeta y efectivo en OXXO, tiene ambiente de pruebas y dice depositar en 24 horas. **Mercado Pago, segundo:** es el más conocido y el más fácil de conectar, pero cuesta el doble. Su documentación se contradice sobre si con ese esquema se aceptan tarjetas: hay que preguntarles antes.

Lo que hay que cuidar con Clip:

- **La llave del negocio es un secreto.** Se guarda cifrada con la clave de esa tienda, como las de los avisos, nunca se vuelve a enseñar y nunca sale del servidor.
- **Su aviso de pago no viene firmado.** Solo sirve para despertar: el estado se pregunta siempre a Clip con la llave del negocio, y se compara monto, moneda y pedido.
- Los datos de la tarjeta se escriben en la página de Clip. Por nosotros nunca pasan.
- Devuelve hasta 180 días después, pero solo si las ventas de ese día alcanzan a cubrirlo. Si no, el negocio devuelve en efectivo o al día siguiente.

### Dónde entra el pago

La Fase 14 deja el lugar listo: la solicitud ya nace en el servidor, con precio calculado por él, enlace propio, vencimiento y un solo intento por celular. Pagar sería **un paso entre aceptar y cocinar**, para no cobrar algo que la tienda no puede hacer y evitar devoluciones:

1. La tienda acepta y dice los minutos.
2. El cliente elige "Pagar ahora" o "Pagar al recoger". Si paga ahora, se abre la página del servicio.
3. El servidor confirma con el servicio. El pago se registra en el pedido y entra a cocina.
4. Si no paga en 10 minutos, se cancela sola.

Lo que se agrega entonces: `payment_account` (servicio y llave cifrada de cada negocio) y `online_payment` (intento, estado y referencia del servicio). `payment` gana el método `online`, sin persona ni tableta, y **el corte lo suma aparte**: no pasó por la terminal ni por la caja. Cada servicio se conecta detrás de las mismas tres operaciones: crear cobro, consultar y devolver.

También queda la **transferencia a su CLABE**, sin comisión, con la revisión manual que ya existe. Riesgo: comprobantes falsos.

La versión 1 ya deja listo lo necesario: enlace por negocio, precios calculados en el servidor, horario, origen de cada producto y pagos separados del pedido.

---

## 23. Fuentes consultadas

Revisadas el 26 de diciembre de 2026. Los precios y requisitos cambian; se confirman antes de contratar.

- Color del año 2027, Aqua Splash: [Dezeen](https://www.dezeen.com/?p=2390397) y [Pantone](https://www.pantone.com/na/en-us/color-of-the-year)
- Colores clave 2027: [WGSN y Coloro](https://www.wgsn.com/en/wgsn/press/press-releases/wgsn-and-coloro-reveal-colour-year-2027-luminous-blue-and-s/s-27-key)
- Avisos en iPhone: [WebKit](https://webkit.org/?p=13878)
- Soporte de .NET 11: [Microsoft](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
- RLS y roles en Neon: [guía de ejecución](https://neon.com/docs/guides/rls-query-execution) y [pruebas con conexión agrupada](https://neon.com/guides/test-rls-on-neon-branches)
- Regiones y Docker en Render: [regiones](https://render.com/docs/regions) y [Docker](https://render.com/docs/language-support)
- Instancia gratuita de Render: [documentación](https://render.com/docs/free)
- Uso comercial y precio de Vercel: [uso justo](https://vercel.com/docs/limits/fair-use-guidelines) y [plan Pro](https://vercel.com/docs/plans/pro-plan)
- Cloudflare R2: [precios](https://developers.cloudflare.com/r2/pricing)
- Cobro en línea, revisado el 30 de diciembre de 2026: Clip, [comisión](https://www.clip.mx/soluciones/checkout) y [documentación](https://developer.clip.mx/); Stripe, [tarifas de México](https://stripe.com/mx/pricing) y [Connect](https://stripe.com/en-mx/connect/pricing); [Conekta](https://www.conekta.com/pricing); Mercado Pago, [comisión](https://www.mercadopago.com.mx/herramientas-para-vender/check-out) y [cobrar con la cuenta de cada vendedor](https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace)
- Plataformas e impuestos: [LIVA](https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf) y [LISR](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf)
- Conteo sin ver lo esperado y retiros: [Qamarero](https://qamarero.com/arqueo-caja-restaurantes/) y [Mercado Pago](https://www.mercadopago.com.mx/blog/cierre-de-caja-restaurante-sin-errores)
- Leyes de la sección 22, consultadas el 30 de diciembre de 2026: [Federal del Trabajo](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFT.pdf), [Protección al Consumidor](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf) y [Datos Personales](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)
- Mapas, consultados el 30 de diciembre de 2026: [términos](https://cloud.google.com/maps-platform/terms/maps-service-terms) y [precios](https://developers.google.com/maps/billing-and-pricing/pricing) de Google, [OpenFreeMap](https://openfreemap.org), [Photon](https://photon.komoot.io) y [crédito a OpenStreetMap](https://www.openstreetmap.org/copyright)
- Precio de referencia: [Mercado Pago para restaurantes](https://www.mercadopago.com.mx/herramientas-para-vender/sistemas-de-gestion/restaurante)
