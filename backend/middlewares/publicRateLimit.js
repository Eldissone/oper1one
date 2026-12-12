const store = new Map();

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || 'unknown';
};

const createRateLimit = ({ windowMs, maxRequests, keyPrefix }) => {
  const safeWindowMs = Number.isFinite(windowMs) ? windowMs : 60 * 1000;
  const safeMaxRequests = Number.isFinite(maxRequests) ? maxRequests : 120;
  const prefix = keyPrefix ? String(keyPrefix) : 'global';

  return (req, res, next) => {
    const ip = getClientIp(req);
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    const entry = store.get(key);

    if (!entry || now > entry.resetAt) {
      store.set(key, { count: 1, resetAt: now + safeWindowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > safeMaxRequests) {
      return res.status(429).json({
        success: false,
        message: 'Muitas requisicoes. Tente novamente em alguns minutos.'
      });
    }

    store.set(key, entry);
    next();
  };
};

const publicRateLimit = createRateLimit({ windowMs: 60 * 1000, maxRequests: 120, keyPrefix: 'public' });
const authRateLimit = createRateLimit({ windowMs: 60 * 1000, maxRequests: 12, keyPrefix: 'auth' });
const authResetRateLimit = createRateLimit({ windowMs: 60 * 1000, maxRequests: 8, keyPrefix: 'auth-reset' });

module.exports = { publicRateLimit, createRateLimit, authRateLimit, authResetRateLimit };
