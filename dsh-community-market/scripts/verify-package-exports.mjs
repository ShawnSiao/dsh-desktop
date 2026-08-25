import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8'))
const paths = [...new Set([
  manifest.main,
  manifest.types,
  manifest.exports['.'].types,
  manifest.exports['.'].default,
  manifest.exports['./client'].types,
  manifest.exports['./client'].default,
  manifest.exports['./contracts'].types,
  manifest.exports['./contracts'].default,
  manifest.exports['./package.json'],
])]
for (const path of paths) {
  if (typeof path !== 'string' || path.length === 0 || isAbsolute(path)) {
    throw new Error(`invalid package export target: ${String(path)}`)
  }
  const absolute = resolve(packageRoot, path)
  const pathWithinPackage = relative(packageRoot, absolute)
  if (pathWithinPackage === '..' || pathWithinPackage.startsWith(`..${sep}`)) {
    throw new Error(`package export escapes package root: ${path}`)
  }
  if (!existsSync(absolute)) throw new Error(`missing package export: ${path}`)
}
console.log(`verify-package-exports: ${paths.length} runtime and type exports exist`)
