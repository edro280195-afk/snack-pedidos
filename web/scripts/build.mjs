// Compila una de las apps para producción con las direcciones de este ambiente.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const API = { API_BASE_URL: 'https://api.ejemplo.com' };
const NEEDS = {
  business: { ...API, CUSTOMER_URL: 'https://pedido.ejemplo.com' },
  customer: API,
};

const app = process.argv[2];
if (!(app in NEEDS)) {
  console.error('Di qué app: business o customer.');
  process.exit(1);
}

const defines = Object.entries(NEEDS[app]).flatMap(([name, example]) => {
  const value = process.env[name]?.trim();
  const address = value && URL.canParse(value) ? new URL(value) : undefined;
  const isLocal = address?.hostname === 'localhost';
  if (!address || address.origin !== value || (address.protocol !== 'https:' && !isLocal)) {
    console.error(
      `Falta ${name} o no es válida. Debe ser https y sin diagonal al final. Ejemplo: ${example}`,
    );
    process.exit(1);
  }

  return ['--define', `${name}='${value}'`];
});

const cli = dirname(createRequire(import.meta.url).resolve('@angular/cli/package.json'));
const result = spawnSync(process.execPath, [join(cli, 'bin', 'ng.js'), 'build', app, ...defines], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
