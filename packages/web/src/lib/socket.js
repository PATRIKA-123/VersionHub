import { io } from "socket.io-client";

const envBase = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(envBase || undefined, {
      withCredentials: true,
      transports: ["websocket", "polling"],
      autoConnect: true,
    });
  }
  return socketInstance;
}

export function getServerOrigin() {
  return envBase || window.location.origin;
}
