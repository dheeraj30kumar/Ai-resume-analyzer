function getAllowedOrigins() {
  const configured = String(process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .map((origin) => {
      try {
        return new URL(origin).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  if (process.env.APP_URL) {
    try {
      configured.push(new URL(process.env.APP_URL).origin);
    } catch {
      return configured;
    }
  }
  return configured;
}

export function requireSameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const origin = req.get('origin');
  if (!origin || !getAllowedOrigins().includes(origin)) {
    return res.status(403).json({ error: 'Request origin is not allowed.' });
  }
  return next();
}

export function getCorsAllowedOrigins() {
  return getAllowedOrigins();
}
