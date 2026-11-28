const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const source = readFileSync(path.join(root, 'public/sw.js'), 'utf8')

function workerFixture(fetcher) {
  const listeners = {}
  const store = new Map()
  const key = request => typeof request === 'string' ? request : request.url
  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map())
      const cache = store.get(name)
      return {
        async add(url) { cache.set(url, { ok: true, type: 'basic', url, clone() { return this } }) },
        async put(request, response) { cache.set(key(request), response) },
      }
    },
    async match(request) { for (const cache of store.values()) if (cache.has(key(request))) return cache.get(key(request)) },
    async keys() { return [...store.keys()] },
    async delete(name) { return store.delete(name) },
  }
  const self = { location: { origin: 'https://example.test' }, addEventListener(type, handler) { listeners[type] = handler } }
  runInNewContext(source, { self, caches, URL, fetch: fetcher, Response: { error() { return { offlineError: true } } } })
  const lifecycle = async type => {
    let pending
    listeners[type]({ waitUntil(value) { pending = value } })
    await pending
  }
  const request = (url, mode = 'cors') => ({ url: `https://example.test${url}`, method: 'GET', mode })
  const dispatch = async req => {
    let pending
    listeners.fetch({ request: req, respondWith(value) { pending = value } })
    return pending && await pending
  }
  return { lifecycle, request, dispatch, store, caches }
}

const response = value => ({ ok: true, type: 'basic', value, clone() { return this } })

test('new version waits for existing pages and removes only previous app caches', async () => {
  assert.match(source, /mi-argentina-v[\da-f]{16}/)
  assert.doesNotMatch(source, /skipWaiting\(|clients\.claim\(/)
  const f = workerFixture(async () => response('ok'))
  await f.caches.open('mi-argentina-v9')
  await f.caches.open('someone-else')
  await f.lifecycle('install')
  await f.lifecycle('activate')
  assert.ok((await f.caches.keys()).some(name => name.startsWith('mi-argentina-v') && name !== 'mi-argentina-v9'))
  assert.ok(!(await f.caches.keys()).includes('mi-argentina-v9'))
  assert.ok((await f.caches.keys()).includes('someone-else'))
})

test('online navigation always retrieves fresh HTML; offline returns anonymous fallback', async () => {
  let online = true
  let visits = 0
  const f = workerFixture(async (_request, init) => {
    assert.equal(init.cache, 'no-store')
    if (!online) throw new Error('offline')
    return response(`build-${++visits}`)
  })
  await f.lifecycle('install')
  assert.equal((await f.dispatch(f.request('/', 'navigate'))).value, 'build-1')
  assert.equal((await f.dispatch(f.request('/', 'navigate'))).value, 'build-2')
  online = false
  assert.equal((await f.dispatch(f.request('/', 'navigate'))).url, '/offline.html')
  assert.ok(![...f.store.values()].some(cache => cache.has('https://example.test/')))
})

test('API account/payment responses are never cached, while fingerprinted assets are reused', async () => {
  let requests = 0
  const f = workerFixture(async () => response(++requests))
  await f.lifecycle('install')
  assert.equal((await f.dispatch(f.request('/api/user/u1'))).value, 1)
  assert.equal((await f.dispatch(f.request('/api/user/u1'))).value, 2)
  assert.equal((await f.dispatch(f.request('/_next/static/chunks/abc123.js'))).value, 3)
  assert.equal((await f.dispatch(f.request('/_next/static/chunks/abc123.js'))).value, 3)
  assert.equal(requests, 3)
  assert.ok(![...f.store.values()].some(cache => cache.has('https://example.test/api/user/u1')))
})

test('public assets with stable names update from network on every request', async () => {
  let requests = 0
  const f = workerFixture(async () => response(++requests))
  await f.lifecycle('install')
  assert.equal((await f.dispatch(f.request('/icons/logo.webp'))).value, 1)
  assert.equal((await f.dispatch(f.request('/icons/logo.webp'))).value, 2)
  assert.equal(requests, 2)
})

test('storage failures cannot hide a successful network response', async () => {
  const f = workerFixture(async () => response('latest-image'))
  await f.lifecycle('install')
  const originalOpen = f.caches.open
  f.caches.open = async () => { throw new Error('storage quota exceeded') }
  assert.equal((await f.dispatch(f.request('/icons/logo.webp'))).value, 'latest-image')
  f.caches.open = originalOpen
})
