import User from '../models/User.js';
import { HttpError } from '../utils/http.js';

/**
 * Ensures the authenticated user exists, is active, and holds the admin role.
 */
export async function requireAdmin(req, res, next) {
  try {
    if (!req.userId) {
      return next(new HttpError(401, 'Unauthorized'));
    }

    const user = await User.findById(req.userId).select('name email role isActive');
    if (!user) {
      return next(new HttpError(401, 'Unauthorized'));
    }
    if (user.isActive === false) {
      return next(new HttpError(403, 'Account is suspended'));
    }
    if (user.role !== 'admin') {
      return next(new HttpError(403, 'Admin access required'));
    }

    req.adminUser = user;
    return next();
  } catch (err) {
    return next(err);
  }
}
