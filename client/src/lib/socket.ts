import { io, type Socket } from 'socket.io-client'

let socketInstance: Socket | null = null

function getWsUrl(): string {
  return (process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000').replace(/\/$/, '')
}

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(getWsUrl(), {
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling'],
    })
  }
  return socketInstance
}

export function connectSocket(): Socket {
  const socket = getSocket()
  if (!socket.connected) {
    socket.connect()
  }
  return socket
}

export function disconnectSocket(): void {
  if (socketInstance?.connected) {
    socketInstance.disconnect()
  }
}
