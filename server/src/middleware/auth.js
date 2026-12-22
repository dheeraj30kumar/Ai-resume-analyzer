import { User } from '../models/User.js';
import { isAdminEmail, readAuthCookie, verifyAuthToken } from '../services/authService.js';

export async function requireAuth(req, res, next) {
  try {
    const token = readAuthCookie(req);
    if (!token) {
      return res.status(401).json({ error: 'Please log in to continue.' });
    }

    let payload;
    try {
      payload = verifyAuthToken(token);
    } catch (err) {
      if (err?.statusCode) return next(err);
      return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
    }

    const user = await User.findById(payload.sub).select('_id name email role emailVerified +tokenVersion');
    if (!user || !user.emailVerified || payload.ver !== user.tokenVersion) {
      return res.status(401).json({ error: 'Your session is no longer valid. Please log in again.' });
    }
    if (user.role === 'admin' && !isAdminEmail(user.email)) {
      user.role = 'user';
      await user.save();
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role || (role === 'admin' && !isAdminEmail(req.user.email))) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}
