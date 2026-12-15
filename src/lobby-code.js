// A short code locates a live host on Metered. It never doubles as a seat credential.
const LobbyCode = (() => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = text => new TextEncoder().encode(text);
  const base64 = data => btoa(String.fromCharCode(...new Uint8Array(data)));
  const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  function normalize(value) {
    const raw = String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
    return raw.length === 8 && [...raw].every(c => alphabet.includes(c))
      ? raw.slice(0, 4) + '-' + raw.slice(4) : '';
  }
  function generate() {
    return normalize(Array.from(crypto.getRandomValues(new Uint8Array(8)), b => alphabet[b & 31]).join(''));
  }
  async function derive(code) {
    if (!normalize(code)) throw Error('Enter the eight characters of your table code.');
    const base = await crypto.subtle.importKey('raw', bytes(normalize(code)), 'PBKDF2', false, ['deriveBits']);
    const material = new Uint8Array(await crypto.subtle.deriveBits({
      name: 'PBKDF2', hash: 'SHA-256', salt: bytes('ChronicleDesk lobby v1'), iterations: 310000
    }, base, 256));
    const channel = 'chronicledesk-room-' + Array.from(material.slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
    const key = await crypto.subtle.importKey('raw', material.slice(12, 28), 'AES-GCM', false, ['encrypt', 'decrypt']);
    // Bind requests and encrypted replies to the connection identities and a fresh attempt.
    const params = (iv, context) => ({ name: 'AES-GCM', iv, additionalData: bytes(JSON.stringify([channel, ...context])) });
    async function seal(context, payload) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(params(iv, context), key, bytes(JSON.stringify(payload)));
      return { iv: base64(iv), data: base64(data) };
    }
    async function open(context, message) {
      if (typeof message?.iv !== 'string' || message.iv.length !== 16 ||
          typeof message.data !== 'string' || message.data.length > 1024) return null;
      try {
        const plain = await crypto.subtle.decrypt(params(decode(message.iv), context), key, decode(message.data));
        return JSON.parse(new TextDecoder().decode(plain));
      } catch { return null; }
    }
    return { channel, seal, open };
  }
  return { normalize, generate, derive };
})();
