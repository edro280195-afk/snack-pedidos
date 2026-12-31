# Casos compartidos

El servidor (C#) y la tableta (TypeScript) aplican las mismas reglas, porque la tableta también vende sin internet. Estos
archivos comprueban que los dos lleguen al mismo resultado: cada caso corre en ambos lados.

| Archivo            | Qué contiene                                                            |
| ------------------ | ----------------------------------------------------------------------- |
| `shop.json`        | La tienda de ejemplo: personas, menú y los puntos de partida (`setups`) |
| `scenarios/*.json` | Cambios paso a paso y cómo debe quedar todo                             |
| `cash.json`        | La fórmula del corte, con la cuenta hecha a mano                        |
| `commands.json`    | Los 22 comandos: qué permiso piden y desde qué pantallas                |
| `rejections.json`  | El texto de cada motivo de rechazo                                      |
| `offline.json`     | Lo que cada pantalla permite a quien puso su PIN sin internet           |
| `options.json`     | Cómo se lee cada opción: "Chile" en Quitar es "Sin chile"               |
| `prices.json`      | El precio de un producto con sus opciones                               |
| `drawings.json`    | Los dibujos para lo que no tiene foto                                   |

## Cómo se lee un escenario

- `setup`: puntos de partida de `shop.json`, en orden. `day` abre caja con $500; `order` crea el pedido 1 de Ana con un
  elote de $55 (`@i1`) y unas papas de $40 (`@i2`); `paid` lo cobra; `done` marca los dos hechos;
  `pickup` es lo que Luis manda desde la app a las 20:10.
- `steps`: quién (`by`, por omisión la cajera), desde dónde (`from`, por omisión el mostrador), a qué hora (`at`, hora UTC
  del 20 de diciembre de 2026) y qué. La cajera (`@cashier`) puede abrir y cortar; `@helper` trabaja en caja sin ese
  permiso. `expect` es `applied` si no se indica; cualquier otro valor es el código del rechazo.
- `then`: solo lo que importa del caso. En las listas sí debe coincidir la cantidad.
- Lo que empieza con `@` es un identificador; cada lado lo convierte al suyo.
- `only: "server"` marca lo que la tableta no puede saber sin internet.

Los pasos `customer.request` y `customer.pickup` no son comandos. El primero es lo que un cliente agrega a su pedido desde
su celular; el segundo, un pedido que alguien manda desde la app para pasar a recogerlo.

Las horas están en UTC. La tienda está en Matamoros, seis horas antes.
