# Antojo Listo (repositorio snack-pedidos)

- La especificación completa está en docs/especificacion.md. Lee las secciones que cite la fase antes de programar.
- La referencia visual es docs/referencia-visual.html.
- Trabaja una fase a la vez y detente al terminarla.
- Identificadores en inglés. Comentarios, textos de interfaz y mensajes de commit en español natural.
- docs/bd.txt y docs/r2.txt son secretos: nunca los muestres, copies ni subas.
- Es multinegocio: toda tabla, consulta, grupo de tiempo real, archivo, enlace y aviso lleva business_id. Hay pruebas que lo verifican.
- El negocio activo sale de la credencial, nunca de un dato que mande el cliente.
- Al vender solo se escribe el nombre del cliente. Todo lo demás se toca; las cantidades usan teclado numérico en pantalla. Un motivo se escribe solo si se elige "Otro", que está en todas las listas de motivos.
- Todo cambio de pedido o de caja pasa por un comando con commandId. Nunca lo modifiques por otro camino.
- Las reglas de pedidos y caja están en C# y en TypeScript. Los casos de rules/ comprueban que den lo mismo: cambia los tres.
- Los cortes no se borran ni se cambian. Todo movimiento de dinero guarda quién, desde qué tableta y si había entrado.
- El día de venta lo marcan la apertura y el corte de caja, nunca el reloj.
- Dinero en decimal, nunca en double. Fechas en UTC.
- Sin TODO, sin datos simulados y sin métodos vacíos en lo que se entrega.
- Antes de cada commit: dotnet test, pnpm test y pnpm lint sin errores.
