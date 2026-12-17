/* Encrypted sync bundles between Storyteller and the Pocket phone app.
   Uses the browser's built-in WebCrypto (AES-256-GCM, key from your passphrase with PBKDF2-SHA256, 250,000 rounds).
   The passphrase never leaves the device and is not stored. If you forget it, the file can't be opened by anyone. */
(function (root) {
  const enc = new TextEncoder(), dec = new TextDecoder(), ITER = 250000, AAD = enc.encode('storyteller-pocket-v1');
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const ok = () => !!(root.crypto && root.crypto.subtle);
  async function key(pass, salt, iter) {
    const m = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function pipe(u8, Ctor) { // compat-ok
    const s = new Blob([u8]).stream().pipeThrough(new Ctor('gzip')); // compat-ok
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function encrypt(obj, pass) {
    if (!ok()) throw new Error('Encryption needs a secure page. Open Storyteller on this computer (127.0.0.1) or the Pocket app from its https address.');
    if (!pass || pass.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
    let data = enc.encode(JSON.stringify(obj)), z = 0;
    // (no compression: it isn't available on older Safari, and the files are small anyway)
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, await key(pass, salt, ITER), data));
    return JSON.stringify({ app: 'storyteller-pocket', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, z, salt: b64(salt), iv: b64(iv), data: b64(ct) });
  }
  async function decrypt(text, pass) {
    if (!ok()) throw new Error('Decryption needs a secure page. Open Storyteller on this computer (127.0.0.1) or the Pocket app from its https address.');
    let h; try { h = JSON.parse(text); } catch (e) { throw new Error('That file is not a Storyteller phone bundle.'); }
    if (h.app !== 'storyteller-pocket' || h.v !== 1 || !h.salt || !h.iv || !h.data) throw new Error('That file is not a Storyteller phone bundle (or it is from a newer version).');
    if (!(h.iter >= 100000 && h.iter <= 2000000)) throw new Error('Unsupported bundle settings.');
    let pt;
    try { pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(h.iv), additionalData: AAD }, await key(pass, unb64(h.salt), h.iter), unb64(h.data))); }
    catch (e) { throw new Error('Wrong passphrase, or the file is damaged.'); }
    if (h.z) { if (!root.DecompressionStream) throw new Error('This bundle was made by a newer app. Update this one.'); pt = await pipe(pt, DecompressionStream); } // compat-ok
    return JSON.parse(dec.decode(pt));
  }
  root.Bundle = { available: ok, encrypt, decrypt };
})(typeof window !== 'undefined' ? window : self);
