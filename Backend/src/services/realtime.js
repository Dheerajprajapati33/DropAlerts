import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

let io = null;

/**
 * Attaches Socket.IO to the HTTP server and authenticates admin dashboard clients.
 */
export function initRealtime(httpServer) {
  const origin =
    process.env.CORS_ORIGIN === '*' || !process.env.CORS_ORIGIN
      ? '*'
      : process.env.CORS_ORIGIN.split(',').map((s) => s.trim());

  io = new Server(httpServer, {
    cors: {
      origin,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const rawToken =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.match(/^Bearer (.+)$/i)?.[1];
      if (!rawToken) return next(new Error('Unauthorized'));

      const payload = jwt.verify(rawToken, process.env.JWT_SECRET);
      const user = await User.findById(payload.sub).select('role isActive email name');
      if (!user || user.isActive === false || user.role !== 'admin') {
        return next(new Error('Forbidden'));
      }

      socket.adminUser = user;
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join('admins');
    socket.emit('admin:connected', {
      ok: true,
      user: {
        id: String(socket.adminUser._id),
        name: socket.adminUser.name,
        email: socket.adminUser.email,
      },
      timestamp: new Date().toISOString(),
    });
  });

  return io;
}

/**
 * Broadcasts an event to all connected admin panel sessions (safe no-op in tests).
 */
export function emitAdminEvent(event, payload = {}) {
  if (!io) return;
  io.to('admins').emit(event, {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}
