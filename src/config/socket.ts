import { Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "./env";
import { REDIS_CHANNELS, redisSub } from "./redis";
import logger from "./logger";

let io: SocketIOServer | null = null;

export function initSocket(server: HttpServer) {
  io = new SocketIOServer(server, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    const userId = socket.handshake.auth?.userId;
    if (userId) {
      socket.join(`user:${userId}`);
    }

    socket.on("venue:join", (venueId: string) => {
      if (venueId) socket.join(`venue:${venueId}`);
    });

    socket.on("venue:leave", (venueId: string) => {
      if (venueId) socket.leave(`venue:${venueId}`);
    });
  });

  // Wire Redis Pub/Sub -> Socket.IO fan-out
  redisSub
    .subscribe(REDIS_CHANNELS.NOTIFICATIONS, REDIS_CHANNELS.SLOTS)
    .then(() => logger.info("Subscribed to Redis Pub/Sub channels (notifications, slots)"))
    .catch((err) => logger.warn(`Redis Pub/Sub subscribe skipped: ${err.message}`));

  redisSub.on("message", (channel, raw) => {
    try {
      const data = JSON.parse(raw);
      if (channel === REDIS_CHANNELS.NOTIFICATIONS && data.userId) {
        io?.to(`user:${data.userId}`).emit("notification:new", data.notification);
      } else if (channel === REDIS_CHANNELS.SLOTS && data.venueId) {
        io?.to(`venue:${data.venueId}`).emit("slot:updated", data);
      }
    } catch {
      // Ignore malformed pub/sub message
    }
  });

  logger.info("Socket.IO initialized");
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToVenue(venueId: string, event: string, payload: unknown) {
  io?.to(`venue:${venueId}`).emit(event, payload);
}
