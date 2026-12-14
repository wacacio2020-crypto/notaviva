const ENC_PREFIX = 'nv-e2e-v1';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const saltBuf = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: 120_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isNoteEncryptedHtml(html: string): boolean {
  if (!html) return false;
  return html.includes('data-nv-enc="v1"') || html.includes("data-nv-enc='v1'");
}

export async function encryptNoteHtml(plainHtml: string, password: string): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Criptografia Web Crypto não suportada neste navegador.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const encoded = new TextEncoder().encode(plainHtml || '<p></p>');
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBuf },
    key,
    encoded
  );
  const cipherB64 = toBase64(new Uint8Array(cipherBuffer));
  const saltB64 = toBase64(salt);
  const ivB64 = toBase64(iv);

  return (
    `<div class="nv-e2e-locked" data-nv-enc="v1" data-nv-v="${ENC_PREFIX}" ` +
    `data-nv-salt="${saltB64}" data-nv-iv="${ivB64}" data-nv-cipher="${cipherB64}">` +
    `<p><strong>Nota protegida com criptografia AES-256-GCM.</strong></p>` +
    `<p>Digite a senha no editor para descriptografar e visualizar o conteúdo.</p>` +
    `</div>`
  );
}

export async function decryptNoteHtml(encryptedHtml: string, password: string): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Criptografia Web Crypto não suportada neste navegador.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(encryptedHtml, 'text/html');
  const box = doc.querySelector('[data-nv-enc="v1"]');
  const saltB64 = box?.getAttribute('data-nv-salt') || '';
  const ivB64 = box?.getAttribute('data-nv-iv') || '';
  const cipherB64 = box?.getAttribute('data-nv-cipher') || '';

  if (!saltB64 || !ivB64 || !cipherB64) {
    throw new Error('Formato de criptografia inválido ou corrompido.');
  }

  const salt = fromBase64(saltB64);
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(cipherB64);
  const key = await deriveAesKey(password, salt);
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuf = cipher.buffer.slice(cipher.byteOffset, cipher.byteOffset + cipher.byteLength) as ArrayBuffer;

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf },
      key,
      cipherBuf
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Senha incorreta ou dados corrompidos.');
  }
}

export interface EncryptedBackupEnvelope {
  format: 'notaviva-encrypted-backup-v1';
  salt: string;
  iv: string;
  cipher: string;
  createdAt: string;
  summary: {
    notesCount: number;
    notebooksCount: number;
  };
}

export function isEncryptedBackupPayload(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Partial<EncryptedBackupEnvelope>;
    return (
      Boolean(parsed) &&
      parsed.format === 'notaviva-encrypted-backup-v1' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.cipher === 'string'
    );
  } catch {
    return false;
  }
}

export async function encryptBackupVault<T extends { notebooks: unknown[]; notes: unknown[] }>(
  vault: T,
  password: string
): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('Criptografia Web Crypto não suportada neste navegador.');
  }
  const cleanPw = password.trim();
  if (cleanPw.length < 4) {
    throw new Error('Escolha uma senha de pelo menos 4 caracteres para proteger o backup.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPw, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(vault));
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBuf },
    key,
    encoded
  );
  const envelope: EncryptedBackupEnvelope = {
    format: 'notaviva-encrypted-backup-v1',
    salt: toBase64(salt),
    iv: toBase64(iv),
    cipher: toBase64(new Uint8Array(cipherBuffer)),
    createdAt: new Date().toISOString(),
    summary: {
      notesCount: Array.isArray(vault.notes) ? vault.notes.length : 0,
      notebooksCount: Array.isArray(vault.notebooks) ? vault.notebooks.length : 0,
    },
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupVault<T>(rawText: string, password: string): Promise<T> {
  if (!crypto?.subtle) {
    throw new Error('Criptografia Web Crypto não suportada neste navegador.');
  }
  let parsed: EncryptedBackupEnvelope;
  try {
    parsed = JSON.parse(rawText) as EncryptedBackupEnvelope;
  } catch {
    throw new Error('Arquivo de backup criptografado inválido.');
  }
  if (
    parsed.format !== 'notaviva-encrypted-backup-v1' ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.cipher
  ) {
    throw new Error('Formato de backup criptografado não reconhecido.');
  }
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const cipher = fromBase64(parsed.cipher);
  const key = await deriveAesKey(password.trim(), salt);
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const cipherBuf = cipher.buffer.slice(cipher.byteOffset, cipher.byteOffset + cipher.byteLength) as ArrayBuffer;
  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf },
      key,
      cipherBuf
    );
    return JSON.parse(new TextDecoder().decode(plainBuffer)) as T;
  } catch {
    throw new Error('Senha do backup incorreta ou arquivo corrompido.');
  }
}
