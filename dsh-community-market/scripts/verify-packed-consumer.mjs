import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporaryRoot = mkdtempSync(resolve(packageRoot, '.packed-consumer-'))

function run(command, args, cwd = packageRoot) {
  const npmCli = resolve(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  const executable = process.platform === 'win32' && command === 'npm' ? process.execPath : command
  const commandArgs = process.platform === 'win32' && command === 'npm' ? [npmCli, ...args] : args
  const result = spawnSync(executable, commandArgs, {
    cwd,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error([
      `${command} ${args.join(' ')} failed with exit code ${String(result.status)}`,
      result.stdout,
      result.stderr,
    ].filter(Boolean).join('\n'))
  }
  return result.stdout
}

function exportTargets(manifest) {
  return [...new Set([
    manifest.main,
    manifest.types,
    manifest.exports?.['.']?.types,
    manifest.exports?.['.']?.default,
    manifest.exports?.['./client']?.types,
    manifest.exports?.['./client']?.default,
    manifest.exports?.['./contracts']?.types,
    manifest.exports?.['./contracts']?.default,
    manifest.exports?.['./package.json'],
  ])]
}

function resolveExport(packageDirectory, target) {
  if (typeof target !== 'string' || target.length === 0 || isAbsolute(target)) {
    throw new Error(`invalid packed export target: ${String(target)}`)
  }
  const absolute = resolve(packageDirectory, target)
  const pathWithinPackage = relative(packageDirectory, absolute)
  if (pathWithinPackage === '..' || pathWithinPackage.startsWith(`..${sep}`)) {
    throw new Error(`packed export escapes package root: ${target}`)
  }
  if (!existsSync(absolute)) throw new Error(`packed export is missing: ${target}`)
  return absolute
}

try {
  const packOutput = run('npm', [
    'pack',
    '--ignore-scripts',
    '--json',
    '--pack-destination',
    temporaryRoot,
  ])
  const packResult = JSON.parse(packOutput)
  const filename = packResult?.[0]?.filename
  if (typeof filename !== 'string' || filename.length === 0) {
    throw new Error('npm pack did not report an archive filename')
  }
  const archive = resolve(temporaryRoot, filename)
  run('tar', ['-xzf', archive, '-C', temporaryRoot])

  const extractedDirectory = resolve(temporaryRoot, 'package')
  const packedManifest = JSON.parse(readFileSync(resolve(extractedDirectory, 'package.json'), 'utf8'))
  const nodeModulesDirectory = resolve(temporaryRoot, 'node_modules')
  const packageDirectory = resolve(nodeModulesDirectory, packedManifest.name)
  mkdirSync(nodeModulesDirectory)
  renameSync(extractedDirectory, packageDirectory)
  const targets = exportTargets(packedManifest)
  for (const target of targets) resolveExport(packageDirectory, target)

  const consumerRequire = createRequire(pathToFileURL(resolve(temporaryRoot, 'consumer.mjs')))
  const host = await import(pathToFileURL(consumerRequire.resolve(packedManifest.name)).href)
  if (typeof host.apply !== 'function' || typeof host.DefaultCatalogService !== 'function') {
    throw new Error('packed Host export did not expose the Market plugin surface')
  }
  const contracts = await import(pathToFileURL(consumerRequire.resolve(`${packedManifest.name}/contracts`)).href)
  if (typeof contracts.parseCatalogSnapshot !== 'function') {
    throw new Error('packed contracts export did not expose parseCatalogSnapshot')
  }

  const clientArtifact = consumerRequire.resolve(`${packedManifest.name}/client`)
  const registrations = []
  const window = {
    __ModuleLoader__: {
      load(registration) {
        registrations.push(registration)
      },
    },
  }
  runInNewContext(readFileSync(clientArtifact, 'utf8'), { window }, { filename: clientArtifact })
  if (registrations.length !== 1 || registrations[0]?.id !== packedManifest.name || typeof registrations[0]?.factory !== 'function') {
    throw new Error('packed Client export did not register the expected Loader module')
  }

  process.stdout.write(`verify-packed-consumer: ${targets.length} exports loaded from ${filename}\n`)
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true })
}
