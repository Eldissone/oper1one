const crypto = require('crypto');

const SHARE_TOKEN_VERSION = 'v1';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7;

const base64UrlEncode = (buffer) => {
  return Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
};

const base64UrlDecode = (value) => {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLength = normalized.length % 4;
  const padded = normalized + (padLength ? '='.repeat(4 - padLength) : '');
  return Buffer.from(padded, 'base64');
};

const getShareKey = () => {
  const secret = process.env.SHARE_URL_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('SHARE_URL_SECRET ou JWT_SECRET nao configurado');
  }
  return crypto.createHash('sha256').update(secret).digest();
};

const getShareTokenTtlSeconds = () => {
  return parseInt(process.env.SHARE_URL_TTL_SECONDS, 10) || DEFAULT_TTL_SECONDS;
};

const createShareToken = (payload) => {
  const key = getShareKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(payload);
  const ciphertext = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, tag, ciphertext]);
  return `${SHARE_TOKEN_VERSION}.${base64UrlEncode(packed)}`;
};

const decodeShareToken = (token) => {
  if (!token) return null;
  const raw = String(token).trim();
  const parts = raw.split('.');
  const version = parts.length > 1 ? parts[0] : SHARE_TOKEN_VERSION;
  const body = parts.length > 1 ? parts.slice(1).join('.') : raw;
  if (!body || version !== SHARE_TOKEN_VERSION) return null;
  try {
    const data = base64UrlDecode(body);
    if (data.length < 12 + 16) return null;
    const iv = data.subarray(0, 12);
    const tag = data.subarray(12, 28);
    const ciphertext = data.subarray(28);
    const key = getShareKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext);
  } catch (error) {
    return null;
  }
};

module.exports = {
  createShareToken,
  decodeShareToken,
  getShareTokenTtlSeconds
};
