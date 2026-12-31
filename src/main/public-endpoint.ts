import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
const blocked = '只支援公開網路的 HTTPS 網址'
export function publicName(url: URL) {
  const name = url.hostname
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    !isIP(name) &&
    name.length <= 253 &&
    /^(?:[a-z0-9-]{1,63}\.)+[a-z][a-z0-9-]{1,62}$/i.test(name) &&
    !/\.(?:local|localhost|internal|home|lan|arpa|invalid|test|onion|corp|intranet)$/i.test(name)
  )
}
export function publicAddress(ip: string) {
  const address = ipaddr.parse(ip)
  return (
    address.range() === 'unicast' &&
    (address.kind() === 'ipv4' || address.match(ipaddr.parse('2000::'), 3))
  )
}
export async function endpoint(url: URL, signal: AbortSignal) {
  if (!publicName(url)) throw Error(blocked)
  signal.throwIfAborted()
  const records = await new Promise<import('node:dns').LookupAddress[]>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    lookup(url.hostname, { all: true, verbatim: false })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop))
  })
  if (!records.length || !records.every((r) => publicAddress(r.address))) throw Error(blocked)
  const chosen = records[0]
  signal.throwIfAborted()
  // The approved IP is used for this request only. TLS keeps the original hostname.
  return {
    signal,
    agent: false as const,
    family: chosen.family,
    autoSelectFamily: false,
    lookup: ((_host, _opts, cb) =>
      cb(null, chosen.address, chosen.family)) as import('node:net').LookupFunction,
  }
}
