import { Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "./env";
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

  logger.info("Socket.IO initialized");
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToVenue(venueId: string, event: string, payload: unknown) {
  io?.to(`venue:${venueId}`).emit(event, payload);
}
