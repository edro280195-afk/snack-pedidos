// Genera la app para tabletas Android y para Google TV: es la misma. Con --debug sirve para probar en esta computadora, sin firmarla.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const web = dirname(import.meta.dirname);
const android = join(web, 'android');
const isDebug = process.argv.includes('--debug');
const isWindows = process.platform === 'win32';

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const run = (command, args, options = {}) => {
  const { status, error } = spawnSync(command, args, { cwd: web, stdio: 'inherit', ...options });
  if (status !== 0) {
    fail(error?.message ?? `No terminó: ${args.at(-1)}`);
  }
};

if (!isDebug && !existsSync(join(android, 'keystore.properties'))) {
  fail(
    'Falta la llave para firmar la app. Cómo crearla está en el README, en "App para tabletas".',
  );
}

// Android Studio ya trae Java y el SDK: solo hay que encontrarlos.
const find = (what, candidates) =>
  candidates.find((path) => path && existsSync(path)) ??
  fail(`No encontré ${what}. Instala Android Studio.`);
const javaHome = find('Java', [
  process.env.JAVA_HOME,
  'C:/Program Files/Android/Android Studio/jbr',
  '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
  '/opt/android-studio/jbr',
]);
const sdk = find('el SDK de Android', [
  process.env.ANDROID_HOME,
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android/Sdk'),
  join(homedir(), 'Library/Android/sdk'),
  join(homedir(), 'Android/Sdk'),
]);

run(process.execPath, [join(web, 'scripts/build.mjs'), 'business']);

const capacitor = dirname(createRequire(import.meta.url).resolve('@capacitor/cli/package.json'));
run(process.execPath, [join(capacitor, 'bin/capacitor'), 'sync', 'android']);

const task = isDebug ? 'assembleDebug' : 'assembleRelease';
run(isWindows ? '.\\gradlew.bat' : './gradlew', [task], {
  cwd: android,
  shell: isWindows,
  env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk },
});

const { version } = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8'));
const kind = isDebug ? 'debug' : 'release';
const apk = join(web, 'dist', `antojo-listo-${version}${isDebug ? '-prueba' : ''}.apk`);
copyFileSync(join(android, `app/build/outputs/apk/${kind}/app-${kind}.apk`), apk);
console.log(`Lista: ${apk}`);
