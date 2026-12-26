// Compila la app del negocio para producción con la dirección de la API de este ambiente.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const value = process.env.API_BASE_URL?.trim();
const address = value && URL.canParse(value) ? new URL(value) : undefined;
const isLocal = address?.hostname === 'localhost';

if (!address || address.origin !== value || (address.protocol !== 'https:' && !isLocal)) {
  console.error(
    'Falta API_BASE_URL o no es válida. Debe ser https y sin diagonal al final. Ejemplo: https://api.ejemplo.com',
  );
  process.exit(1);
}

const cli = dirname(createRequire(import.meta.url).resolve('@angular/cli/package.json'));
const result = spawnSync(
  process.execPath,
  [join(cli, 'bin', 'ng.js'), 'build', 'business', '--define', `API_BASE_URL='${value}'`],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
