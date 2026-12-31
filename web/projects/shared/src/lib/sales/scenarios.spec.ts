import access from '../../../../../../rules/scenarios/access.json';
import complete from '../../../../../../rules/scenarios/complete.json';
import day from '../../../../../../rules/scenarios/day.json';
import items from '../../../../../../rules/scenarios/items.json';
import orders from '../../../../../../rules/scenarios/orders.json';
import payments from '../../../../../../rules/scenarios/payments.json';
import pickups from '../../../../../../rules/scenarios/pickups.json';
import requests from '../../../../../../rules/scenarios/requests.json';
import shop from '../../../../../../rules/shop.json';
import { DeviceRole } from '../access/roles';
import { applyCommand } from './apply-command';
import { Command } from './commands';
import { createItem, settle } from './order-rules';
import { countAhead } from './queue-rules';
import { Pickup, PlanStatus, ShopState } from './state';

/** Los mismos casos que la API corre contra PostgreSQL. Aquí los identificadores "@algo" se usan tal cual. */
type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

interface Step {
  readonly at: string;
  readonly type: string;
  readonly by?: string;
  readonly from?: DeviceRole;
  readonly payload: Readonly<Record<string, Json>>;
  readonly expect?: string;
}

interface Scenario {
  readonly name: string;
  readonly only?: string;
  readonly exact?: boolean;
  readonly business?: { readonly planStatus: PlanStatus };
  readonly setup: readonly string[];
  readonly steps: readonly Step[];
  readonly then: Readonly<Record<string, Json>>;
}

const files = {
  access,
  complete,
  day,
  items,
  orders,
  payments,
  pickups,
  requests,
} as unknown as Readonly<Record<string, readonly Scenario[]>>;
const initial = shop.state as unknown as ShopState;
const setups = shop.setups as unknown as Readonly<Record<string, readonly Step[]>>;

const DATE = '2026-12-20T';

/** Cambian en cada corrida o los pone la API. */
const IGNORED = ['revision', 'publicToken'];

const fullTime = (time: string): string =>
  new Date(time.length === 8 ? `${DATE}${time}Z` : time).toISOString();

function shortTime(time: string): string {
  const full = time.replace('.000Z', 'Z');
  return full.startsWith(DATE) ? full.slice(DATE.length, -1) : full;
}

function run(state: ShopState, step: Step): ShopState {
  if (step.type === 'customer.request') {
    return request(state, step);
  }
  if (step.type === 'customer.pickup') {
    return pickup(state, step);
  }
  const command = {
    commandId: 'comando',
    type: step.type,
    staffMemberId: step.by ?? '@cashier',
    occurredAt: fullTime(step.at),
    payload: { publicToken: 'enlace', ...step.payload },
  } as unknown as Command;
  const outcome = applyCommand(freeze(state), command, step.from ?? 'counter');
  expect(outcome.rejection ?? 'applied', `${step.type} de las ${step.at}`).toBe(
    step.expect ?? 'applied',
  );
  if (outcome.rejection !== null) {
    expect(outcome.state).toBe(state);
  }
  return outcome.state;
}

/** Lo que pide un cliente llega de la API ya anotado en el pedido. */
function request(state: ShopState, step: Step): ShopState {
  const { orderId, itemId, productId, unitPrice } = step.payload as Readonly<
    Record<string, string>
  > & { readonly unitPrice: number };
  const product = state.catalog.products.find((candidate) => candidate.id === productId);
  if (product === undefined) {
    throw new Error(`No existe ${productId}`);
  }
  const at = fullTime(step.at);
  const item = createItem(
    {
      id: itemId,
      productId,
      categoryId: product.categoryId,
      productName: product.name,
      photoId: null,
      unitPrice,
      options: [],
    },
    'customer',
    'pending',
    true,
    at,
  );
  return {
    ...state,
    orders: state.orders.map((order) =>
      order.id === orderId ? settle({ ...order, items: [...order.items, item] }, at) : order,
    ),
  };
}

/** Lo que alguien manda desde la app llega de la API aparte de los pedidos. */
function pickup(state: ShopState, step: Step): ShopState {
  const { orderId, customerName, items } = step.payload as unknown as {
    readonly orderId: string;
    readonly customerName: string;
    readonly items: readonly {
      readonly itemId: string;
      readonly productId: string;
      readonly unitPrice: number;
    }[];
  };
  const at = Date.parse(fullTime(step.at));
  const lines = items.map(({ itemId, productId, unitPrice }) => {
    const product = state.catalog.products.find((candidate) => candidate.id === productId);
    if (product === undefined) {
      throw new Error(`No existe ${productId}`);
    }
    const { categoryId, name: productName } = product;
    return {
      id: itemId,
      productId,
      categoryId,
      productName,
      photoId: null,
      unitPrice,
      options: [],
    };
  });
  const asked: Pickup = {
    id: orderId,
    customerName,
    phone: '8991234567',
    collected: 0,
    total: lines.reduce((sum, line) => sum + line.unitPrice, 0),
    createdAt: new Date(at).toISOString(),
    expiresAt: new Date(at + 5 * 60_000).toISOString(),
    publicToken: 'enlace',
    items: lines,
  };
  return { ...state, pickups: [...state.pickups, asked] };
}

/** Cualquier intento de modificar el estado que recibe una regla se vuelve un error. */
function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

function compare(expected: Json, actual: unknown, path: string, exact: boolean): void {
  if (Array.isArray(expected)) {
    const list = actual as readonly unknown[];
    expect(list.length, path).toBe(expected.length);
    expected.forEach((value: Json, index) => {
      compare(value, list[index], `${path}[${String(index)}]`, exact);
    });
  } else if (typeof expected === 'object' && expected !== null) {
    expect(actual, path).toBeTypeOf('object');
    expect(actual, path).not.toBeNull();
    const data = actual as Readonly<Record<string, unknown>>;
    if (exact) {
      const present = Object.keys(data).filter((key) => !IGNORED.includes(key));
      expect(present.sort(), path).toEqual(Object.keys(expected).sort());
    }
    for (const [key, value] of Object.entries(expected)) {
      expect(data, path).toHaveProperty(key);
      compare(value, data[key], `${path}.${key}`, exact);
    }
  } else {
    const isTime = typeof actual === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(actual);
    expect(isTime ? shortTime(actual) : actual, path).toBe(expected);
  }
}

describe.each(Object.keys(files))('Casos compartidos: %s', (file) => {
  const scenarios = files[file].filter((scenario) => scenario.only !== 'server');

  it.each(scenarios)('$name', (scenario) => {
    const start: ShopState = {
      ...initial,
      business: { ...initial.business, ...scenario.business },
    };
    const steps = [...scenario.setup.flatMap((name) => setups[name]), ...scenario.steps];
    const state = steps.reduce(run, start);

    const { ahead, ...then } = scenario.then;
    for (const [key, expected] of Object.entries(then)) {
      compare(expected, state[key as keyof ShopState], key, scenario.exact === true);
    }
    const queue = (ahead ?? {}) as Readonly<Record<string, number>>;
    for (const [orderId, count] of Object.entries(queue)) {
      const order = state.orders.find((candidate) => candidate.id === orderId);
      expect(order && countAhead(order, state.orders), `antes de ${orderId}`).toBe(count);
    }
  });
});
