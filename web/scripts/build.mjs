// Compila la app del negocio para producción con las direcciones de este ambiente.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const EXAMPLES = {
  API_BASE_URL: 'https://api.ejemplo.com',
  CUSTOMER_URL: 'https://pedido.ejemplo.com',
};

const defines = Object.entries(EXAMPLES).flatMap(([name, example]) => {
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
const result = spawnSync(
  process.execPath,
  [join(cli, 'bin', 'ng.js'), 'build', 'business', ...defines],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
