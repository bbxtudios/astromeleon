#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { findConfigPath, loadCmsConfig } from '../integration/load-config.js';
import { hashPassword } from '../server/auth.js';
import { check } from './check.js';
import { changeAdminPath } from './admin-path.js';
import { addBlocks, availableBlocks, init, writeAgentsNote, type Report } from './init.js';
import { CliError } from './project.js';
import { scan } from './scan.js';

const HELP = `astromeleon: panel visual para webs Astro

  npx astromeleon init [--pages]     Prepara la web. Con --pages añade bloques básicos
                                    y la creación de páginas desde el panel.
       [--admin-path <dirección>]   Dónde se abre el panel: "gestion", o "auto" para una
                                    al azar de 8 caracteres. Por defecto, /admin.
  npx astromeleon admin-path <dirección|auto>
                                    Cambia la dirección del panel.
  npx astromeleon add <bloque...>    Copia bloques básicos a la web (o "all").
  npx astromeleon scan               Describe una web existente: páginas, textos fijos, datos.
  npx astromeleon check              Comprueba config, contenido y plantillas.
  npx astromeleon hash               Genera la contraseña cifrada y el secreto de sesión.
  npx astromeleon config <archivo>   Guarda la config completa en JSON, para el Worker.

  --root <carpeta>                  Raíz de la web, si no es la carpeta actual.

Guía para agentes: node_modules/astromeleon/llms.txt`;

function printReport(report: Report): void {
  for (const file of report.created) console.log(`  + ${file}`);
  for (const file of report.kept) console.log(`  = ${file} (ya existía, sin cambios)`);
  for (const note of report.notes) console.log(`  ! ${note}`);
}

/** Pide la contraseña sin mostrarla; también la acepta por tubería. */
function askPassword(): Promise<string> {
  const hidden = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({ input: process.stdin, output: hidden, terminal: process.stdin.isTTY });
  if (process.stdin.isTTY) process.stderr.write('Contraseña del panel: ');
  return new Promise((done) => {
    let answered = false;
    input.once('line', (line) => {
      answered = true;
      input.close();
      process.stderr.write('\n');
      done(line);
    });
    input.once('close', () => !answered && done(''));
  });
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      pages: { type: 'boolean', default: false },
      root: { type: 'string', default: '.' },
      'admin-path': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, ...args] = positionals;
  values.root = resolve(values.root);
  if (values.help || !command) {
    console.log(HELP);
    return 0;
  }
  switch (command) {
    case 'init': {
      const report = init(values.root, { pages: values.pages, adminPath: values['admin-path'] });
      printReport(report);
      console.log(
        `\nListo. Describe lo editable en src/cms/cms.config.ts, arranca "astro dev" y abre ${report.adminPath}`
      );
      return 0;
    }
    case 'admin-path': {
      const [value] = args;
      if (!value) throw new CliError('Indica la dirección: npx astromeleon admin-path gestion (o "auto").');
      const { path, config, mentions } = changeAdminPath(values.root, value);
      writeAgentsNote(values.root, path);
      console.log(`  + ${config}\n  + AGENTS.md (apartado de astromeleon)`);
      const pending = mentions.filter((file) => file !== 'AGENTS.md');
      if (pending.length > 0) {
        console.log(`\nEstos archivos nombran la dirección anterior; revísalos:\n${pending.map((file) => `  ! ${file}`).join('\n')}`);
      }
      console.log(`\nEl panel se abre ahora en ${path}. Guárdala: no aparece en la web.`);
      return 0;
    }
    case 'add':
      if (args.length === 0) {
        console.log(`Bloques disponibles: ${availableBlocks().join(', ')}, all`);
        return 1;
      }
      printReport(addBlocks(values.root, args));
      return 0;
    case 'scan':
      console.log(scan(values.root));
      return 0;
    case 'config': {
      const [file] = args;
      if (!file) throw new CliError('Indica el archivo de destino: npx astromeleon config worker/cms.json');
      const path = findConfigPath(values.root);
      if (!path) throw new CliError('No hay src/cms/cms.config.ts. Créalo con "npx astromeleon init".');
      const { config } = await loadCmsConfig(values.root, path);
      writeFileSync(resolve(values.root, file), `${JSON.stringify(config, null, 2)}\n`);
      console.log(`  + ${file}`);
      return 0;
    }
    case 'check': {
      const { findings, config } = await check(values.root);
      for (const { level, message } of findings) console.log(`${level === 'error' ? '✗' : '!'} ${message}`);
      const errors = findings.filter((finding) => finding.level === 'error').length;
      const count = (record: object) => Object.keys(record).length;
      console.log(
        `${findings.length ? '\n' : ''}${count(config.pages)} páginas, ${count(config.blocks)} bloques, ${count(config.globals)} globales, ${count(config.collections)} colecciones: ${errors ? `${errors} errores` : 'sin errores'}.`
      );
      return errors > 0 ? 1 : 0;
    }
    case 'hash': {
      const password = await askPassword();
      if (password.length < 10) throw new CliError('Usa una contraseña de al menos 10 caracteres.');
      const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
      console.log(`CMS_ADMIN_PASSWORD=${await hashPassword(password)}\nCMS_SESSION_SECRET=${secret}`);
      return 0;
    }
    default:
      throw new CliError(`No existe el comando "${command}".\n\n${HELP}`);
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
);
