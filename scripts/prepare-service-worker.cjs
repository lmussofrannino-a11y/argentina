const { createHash } = require('node:crypto')
const { readdirSync, readFileSync, writeFileSync } = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')

function digestDirectory(hash, dir) {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = path.join(dir, entry.name)
    if (relative === path.join('public', 'sw.js')) continue // Generated output must not hash itself.
    if (entry.isDirectory()) digestDirectory(hash, relative)
    else if (entry.isFile()) {
      hash.update(relative.replaceAll('\\', '/'))
      hash.update(readFileSync(path.join(root, relative)))
    }
  }
}

function generateServiceWorker() {
  const hash = createHash('sha256')
  for (const dir of ['src', 'public']) digestDirectory(hash, dir)
  for (const file of ['package.json', 'next.config.ts', 'prisma/schema.prisma', 'scripts/sw-template.js']) {
    hash.update(file)
    hash.update(readFileSync(path.join(root, file)))
  }
  const version = hash.digest('hex').slice(0, 16)
  const template = readFileSync(path.join(__dirname, 'sw-template.js'), 'utf8')
  const source = template.replace('__BUILD_VERSION__', version)
  const output = path.join(root, 'public', 'sw.js')
  if (readFileSync(output, 'utf8') !== source) writeFileSync(output, source)
  return version
}

if (require.main === module) console.log(`Service worker versión ${generateServiceWorker()}`)
module.exports = { generateServiceWorker }
