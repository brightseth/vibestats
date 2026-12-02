// Zero-dependency Ed25519 profile & brief attestation (ported from vibestats-zero).
//
// Keys live at ~/.config/vibestats/keys/ed25519.json (mode 0600, never inside ~/.vibe).
// Signs canonical JSON of derived claims so CLI-derived profiles & Complement Briefs
// carry cryptographic proof without ever exposing raw session transcripts.

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const ATTESTATION_ALG = 'Ed25519-canonical-v1';

export function defaultKeyPath() {
  if (process.env.VIBESTATS_KEY_PATH) return process.env.VIBESTATS_KEY_PATH;
  const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(xdg, 'vibestats', 'keys', 'ed25519.json');
}

export function canonicalAttestationJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalAttestationJson).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalAttestationJson(value[k])}`).join(',')}}`;
}

export function sha256Hex(input) {
  return createHash('sha256').update(String(input), 'utf8').digest('hex');
}

export function keyFingerprintFromPublicPem(publicKeyPem) {
  const der = createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
  return `ed25519:${ createHash('sha256').update(der).digest('hex').slice(0, 20) }`;
}

export function loadOrCreateSigningKeypair(keyPath = defaultKeyPath()) {
  try {
    if (existsSync(keyPath)) {
      const parsed = JSON.parse(readFileSync(keyPath, 'utf8'));
      if (parsed?.publicKeyPem && parsed?.privateKeyPem) {
        return {
          publicKeyPem: parsed.publicKeyPem,
          privateKeyPem: parsed.privateKeyPem,
          keyFingerprint: keyFingerprintFromPublicPem(parsed.publicKeyPem),
        };
      }
    }
  } catch {
    // Regenerate cleanly if unreadable/corrupt
  }

  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const record = {
    alg: ATTESTATION_ALG,
    createdAtDay: new Date().toISOString().slice(0, 10),
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };

  try {
    const dir = dirname(keyPath);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(keyPath, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
    chmodSync(keyPath, 0o600);
  } catch {
    // Ephemeral environments (read-only sandboxes) still succeed with in-memory keypair
  }

  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    keyFingerprint: keyFingerprintFromPublicPem(publicKey),
  };
}

export function buildAttestableClaim({ archetype, scores = {}, metrics = {} } = {}) {
  const cleanScores = {};
  for (const key of ['orchestrator', 'shipper', 'architect', 'debugger', 'polyglot', 'sprinter', 'deepdiver', 'builder']) {
    cleanScores[key] = Math.max(0, Math.min(100, Math.round(Number(scores[key]) || 0)));
  }
  return {
    v: 1,
    archetype: String(archetype || 'builder'),
    scores: cleanScores,
    sessions_bucket: Number(metrics.sessions || 0) >= 100 ? '100+' : Number(metrics.sessions || 0) >= 25 ? '25-99' : '<25',
  };
}

export function signDerivedPayload({ archetype, scores, metrics } = {}, { keyPath } = {}) {
  const kp = loadOrCreateSigningKeypair(keyPath);
  const claim = buildAttestableClaim({ archetype, scores, metrics });
  const canonical = canonicalAttestationJson(claim);
  const payloadSha256 = sha256Hex(canonical);
  const sigBuf = sign(null, Buffer.from(canonical, 'utf8'), createPrivateKey(kp.privateKeyPem));
  const publicDerB64 = createPublicKey(kp.publicKeyPem).export({ type: 'spki', format: 'der' }).toString('base64url');

  return {
    alg: ATTESTATION_ALG,
    public_key: publicDerB64,
    key_fingerprint: kp.keyFingerprint,
    payload_sha256: payloadSha256,
    signature: sigBuf.toString('base64url'),
    signed_day: new Date().toISOString().slice(0, 10),
  };
}

const B64URL_RE = /^[A-Za-z0-9_-]{16,256}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function verifyDerivedAttestation(attestation, { archetype, scores, metrics } = {}) {
  if (!attestation || typeof attestation !== 'object') {
    return { valid: false, reason: 'missing_attestation' };
  }
  if (attestation.alg !== ATTESTATION_ALG) {
    return { valid: false, reason: 'unsupported_alg' };
  }
  const pubB64 = String(attestation.public_key || '');
  const sigB64 = String(attestation.signature || '');
  const signedDay = String(attestation.signed_day || '');
  if (!B64URL_RE.test(pubB64) || !B64URL_RE.test(sigB64) || !DAY_RE.test(signedDay)) {
    return { valid: false, reason: 'malformed_fields' };
  }

  try {
    const pubDer = Buffer.from(pubB64, 'base64url');
    const pubKey = createPublicKey({ key: pubDer, format: 'der', type: 'spki' });
    if (pubKey.asymmetricKeyType !== 'ed25519') {
      return { valid: false, reason: 'wrong_key_type' };
    }
    const claim = buildAttestableClaim({ archetype, scores, metrics });
    const canonical = canonicalAttestationJson(claim);
    const computedHash = sha256Hex(canonical);
    if (attestation.payload_sha256 && attestation.payload_sha256 !== computedHash) {
      return { valid: false, reason: 'hash_mismatch' };
    }
    const ok = verify(null, Buffer.from(canonical, 'utf8'), pubKey, Buffer.from(sigB64, 'base64url'));
    if (!ok) return { valid: false, reason: 'bad_signature' };

    const fingerprint = `ed25519:${createHash('sha256').update(pubDer).digest('hex').slice(0, 20)}`;
    return {
      valid: true,
      key_fingerprint: fingerprint,
      payload_sha256: computedHash,
      signed_day: signedDay,
    };
  } catch {
    return { valid: false, reason: 'crypto_error' };
  }
}

export function sanitizePublicAttestation(attestation) {
  if (!attestation || typeof attestation !== 'object') return null;
  if (attestation.verified !== true && attestation.alg !== ATTESTATION_ALG) return null;
  const fp = String(attestation.key_fingerprint || '');
  const day = String(attestation.signed_day || '');
  if (!/^ed25519:[0-9a-f]{20}$/.test(fp) || !DAY_RE.test(day)) return null;
  return {
    alg: ATTESTATION_ALG,
    verified: true,
    key_fingerprint: fp,
    signed_day: day,
    ...(typeof attestation.payload_sha256 === 'string' && /^[0-9a-f]{64}$/.test(attestation.payload_sha256)
      ? { payload_sha256: attestation.payload_sha256 }
      : {}),
  };
}
