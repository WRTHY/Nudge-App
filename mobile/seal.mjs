// The phone's side of the relay's encryption, with the browser's own crypto (WebCrypto and
// CompressionStream), byte for byte the same as src/main/relay.js on the desktop: the room id and key
// come from HKDF over the sync code, and a document is gzipped, then sealed with AES-256-GCM bound to
// the device id. Runs in Node 20+ too, which is how the tests check the two agree.

const VERSION = 'v1';
export const CODE = /^[A-Za-z0-9_-]{32,128}$/;
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
const gzip = (bytes) => pipe(bytes, new CompressionStream('gzip'));
const gunzip = (bytes) => pipe(bytes, new DecompressionStream('gzip'));

/** A new random sync code (32 bytes, URL-safe base64), like relay.newCode(). */
export function newCode() {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Split a sync link ("https://relay.example/#code") into its relay address and code, the same rules
 * as the desktop. Throws a message fit to show.
 */
export function parseLink(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('Paste the sync link from Nudge on your computer');
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error("That doesn't look like a sync link"); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) throw new Error('The link must start with https://');
  const code = u.hash.replace(/^#/, '') || null;
  if (!code) throw new Error('That link has no sync code. In Nudge on your computer, use Settings, Data, Copy sync link.');
  if (!CODE.test(code)) throw new Error("The sync code in that link isn't complete. Copy the whole link again.");
  u.hash = ''; u.search = '';
  return { url: u.toString().replace(/\/+$/, ''), code };
}

/** { room, key }: the room id the relay sees, and the AES key it never does. */
export async function keysFor(code) {
  if (!CODE.test(String(code))) throw new Error('Bad sync code');
  const base = await subtle().importKey('raw', enc.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const params = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('nudge-sync-v1'), info: enc.encode(info) });
  const room = hex(await subtle().deriveBits(params('room'), base, 256));
  const key = await subtle().deriveKey(params('encrypt'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { room, key };
}

/** Encrypt a device's document: "v1." + base64(iv | tag | ciphertext), as the desktop writes it. */
export async function seal(key, device, text) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const out = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(String(device)) }, key, await gzip(enc.encode(text))));
  // WebCrypto puts the 16-byte tag at the end; the desktop's format has it right after the iv.
  const ct = out.subarray(0, out.length - 16), tag = out.subarray(out.length - 16);
  const all = new Uint8Array(12 + 16 + ct.length);
  all.set(iv, 0); all.set(tag, 12); all.set(ct, 28);
  return `${VERSION}.${b64(all)}`;
}

export async function open(key, device, body) {
  const [v, data] = String(body).split('.');
  if (v !== VERSION || !data) throw new Error('unknown format');
  const buf = unb64(data);
  const iv = buf.subarray(0, 12), tag = buf.subarray(12, 28), ct = buf.subarray(28);
  const joined = new Uint8Array(ct.length + 16);
  joined.set(ct, 0); joined.set(tag, ct.length);
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(String(device)) }, key, joined);
  return dec.decode(await gunzip(new Uint8Array(plain)));
}
