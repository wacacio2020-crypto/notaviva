const BIO_CRED_KEY = 'notaviva_bio_cred_v1';
const BIO_NOTES_KEY = 'notaviva_bio_notes_v1';
const BIO_LOGIN_KEY = 'notaviva_bio_login_v1';
const IDB_NAME = 'notaviva_keystore_v1';
const IDB_STORE = 'keys';
const IDB_KEY_NAME = 'device-wrap-key';

interface StoredCredentialMeta {
  credentialIdB64: string;
  createdAt: string;
}

interface WrappedNoteSecret {
  ivB64: string;
  cipherB64: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padLen = (4 - (str.length % 4)) % 4;
  const b64 = (str + '='.repeat(padLen)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB indisponível.'));
  });
}

async function getOrCreateDeviceWrapKey(): Promise<CryptoKey> {
  const db = await openKeyDb();
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const getReq = tx.objectStore(IDB_STORE).get(IDB_KEY_NAME);
    getReq.onsuccess = () => resolve(getReq.result as CryptoKey | undefined);
    getReq.onerror = () => reject(getReq.error);
  });
  if (existing) {
    db.close();
    return existing;
  }
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(key, IDB_KEY_NAME);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return key;
}

async function deleteDeviceWrapKey(): Promise<void> {
  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY_NAME);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore IndexedDB cleanup errors
  }
}

export async function isBiometricsSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      typeof PublicKeyCredential === 'undefined' ||
      !navigator.credentials
    ) {
      return false;
    }
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export function hasBiometricEnrollment(): boolean {
  try {
    return Boolean(localStorage.getItem(BIO_CRED_KEY));
  } catch {
    return false;
  }
}

export async function enrollBiometrics(userLabel = 'Usuário NotaViva'): Promise<void> {
  if (!(await isBiometricsSupported())) {
    throw new Error('Autenticação biométrica indisponível neste navegador ou dispositivo.');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'NotaViva',
        id: window.location.hostname,
      },
      user: {
        id: userId,
        name: userLabel,
        displayName: userLabel,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Cadastro biométrico cancelado.');
  }

  await getOrCreateDeviceWrapKey();

  const meta: StoredCredentialMeta = {
    credentialIdB64: toBase64Url(new Uint8Array(credential.rawId)),
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(BIO_CRED_KEY, JSON.stringify(meta));
}

export async function verifyBiometrics(): Promise<boolean> {
  const rawMeta = localStorage.getItem(BIO_CRED_KEY);
  if (!rawMeta) return false;

  const meta = JSON.parse(rawMeta) as StoredCredentialMeta;
  const credId = fromBase64Url(meta.credentialIdB64);
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credIdBuf = credId.buffer.slice(credId.byteOffset, credId.byteOffset + credId.byteLength) as ArrayBuffer;

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [{ id: credIdBuf, type: 'public-key' }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export async function removeBiometrics(): Promise<void> {
  try {
    localStorage.removeItem(BIO_CRED_KEY);
    localStorage.removeItem(BIO_NOTES_KEY);
    localStorage.removeItem(BIO_LOGIN_KEY);
  } catch {
    // Ignore storage issues
  }
  await deleteDeviceWrapKey();
}

function loadBioNotesMap(): Record<string, WrappedNoteSecret> {
  try {
    const raw = localStorage.getItem(BIO_NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, WrappedNoteSecret>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function hasBiometricNotePassword(noteId: string): boolean {
  if (!hasBiometricEnrollment()) return false;
  const map = loadBioNotesMap();
  return Boolean(map[noteId]);
}

export function clearBiometricNotePassword(noteId: string): void {
  try {
    const map = loadBioNotesMap();
    if (map[noteId]) {
      delete map[noteId];
      localStorage.setItem(BIO_NOTES_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage issues
  }
}

export async function saveBiometricNotePassword(noteId: string, password: string): Promise<void> {
  if (!hasBiometricEnrollment()) return;
  const key = await getOrCreateDeviceWrapKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(password);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  const map = loadBioNotesMap();
  map[noteId] = {
    ivB64: toBase64Url(iv),
    cipherB64: toBase64Url(new Uint8Array(cipherBuf)),
  };
  localStorage.setItem(BIO_NOTES_KEY, JSON.stringify(map));
}

export async function unlockNotePasswordWithBiometrics(noteId: string): Promise<string | null> {
  const map = loadBioNotesMap();
  const entry = map[noteId];
  if (!entry) return null;

  const ok = await verifyBiometrics();
  if (!ok) {
    throw new Error('Verificação biométrica cancelada ou não reconhecida.');
  }

  const key = await getOrCreateDeviceWrapKey();
  const iv = fromBase64Url(entry.ivB64);
  const cipher = fromBase64Url(entry.cipherB64);
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuf = cipher.buffer.slice(cipher.byteOffset, cipher.byteOffset + cipher.byteLength) as ArrayBuffer;
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuf }, key, cipherBuf);
  return new TextDecoder().decode(plainBuf);
}

export function hasBiometricLoginCredentials(): boolean {
  if (!hasBiometricEnrollment()) return false;
  try {
    return Boolean(localStorage.getItem(BIO_LOGIN_KEY));
  } catch {
    return false;
  }
}

export function clearBiometricLoginCredentials(): void {
  try {
    localStorage.removeItem(BIO_LOGIN_KEY);
  } catch {
    // Ignore storage issues
  }
}

export async function saveBiometricLoginCredentials(email: string, password: string): Promise<void> {
  if (!hasBiometricEnrollment()) return;
  const key = await getOrCreateDeviceWrapKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = JSON.stringify({ email: email.trim(), password });
  const encoded = new TextEncoder().encode(payload);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  const wrapped: WrappedNoteSecret = {
    ivB64: toBase64Url(iv),
    cipherB64: toBase64Url(new Uint8Array(cipherBuf)),
  };
  localStorage.setItem(BIO_LOGIN_KEY, JSON.stringify(wrapped));
}

export async function unlockBiometricLoginCredentials(): Promise<{
  email: string;
  password: string;
} | null> {
  const raw = localStorage.getItem(BIO_LOGIN_KEY);
  if (!raw) return null;

  const wrapped = JSON.parse(raw) as WrappedNoteSecret;
  const key = await getOrCreateDeviceWrapKey();
  const iv = fromBase64Url(wrapped.ivB64);
  const cipher = fromBase64Url(wrapped.cipherB64);
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuf = cipher.buffer.slice(cipher.byteOffset, cipher.byteOffset + cipher.byteLength) as ArrayBuffer;
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuf }, key, cipherBuf);
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as {
    email?: string;
    password?: string;
  };
  if (!parsed?.email || !parsed?.password) return null;
  return { email: parsed.email, password: parsed.password };
}
