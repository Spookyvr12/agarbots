// server.js
// Simple local Agar-like WebSocket server for educational use.
// Run: node server.js
const WebSocket = require('ws');
const PORT = 8080;

const wss = new WebSocket.Server({ port: PORT }, () => {
  console.log(`Server listening on ws://localhost:${PORT}`);
});

// Data model: rooms -> {clients: Map(id -> clientObj), code, region}
const rooms = new Map();

function makeRoom(code, region) {
  return {
    code,
    region,
    clients: new Map()
  };
}

function broadcastRoom(room) {
  const payload = {
    type: 'state',
    clients: Array.from(room.clients.values()).map(c => ({
      id: c.id,
      name: c.name,
      x: c.x,
      y: c.y,
      mass: c.mass
    }))
  };
  const raw = JSON.stringify(payload);
  for (const c of room.clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

let nextClientId = 1;

wss.on('connection', (ws, req) => {
  // Expect first message to be join: {type:'join', code:'ABC', region:'us', name:'bob', mobile:true}
  let client = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'join') {
        const code = msg.code || 'DEFAULT';
        const region = msg.region || 'any';
        const roomKey = `${region}:${code}`;
        if (!rooms.has(roomKey)) rooms.set(roomKey, makeRoom(code, region));
        const room = rooms.get(roomKey);

        const id = `c${nextClientId++}`;
        client = {
          id,
          ws,
          name: msg.name || id,
          x: Math.random() * 1000,
          y: Math.random() * 1000,
          mass: 10 + Math.random() * 20,
          roomKey
        };
        room.clients.set(id, client);

        // confirm join
        ws.send(JSON.stringify({ type: 'joined', id, code, region }));
        broadcastRoom(room);
        console.log(`Client joined: ${client.name} (${id}) in ${roomKey}`);
        return;
      }

      if (!client) return; // ignore until joined

      const room = rooms.get(client.roomKey);
      if (!room) return;

      if (msg.type === 'move') {
        // msg: {type:'move', x:..., y:...}
        client.x = +msg.x;
        client.y = +msg.y;
        broadcastRoom(room);
      }

      if (msg.type === 'setname') {
        client.name = msg.name;
        broadcastRoom(room);
      }

      // other message types could be added for split/eject etc.
    } catch (err) {
      console.error('Invalid message', err);
    }
  });

  ws.on('close', () => {
    if (client) {
      const room = rooms.get(client.roomKey);
      if (room) {
        room.clients.delete(client.id);
        broadcastRoom(room);
        // cleanup empty room
        if (room.clients.size === 0) rooms.delete(client.roomKey);
      }
      console.log(`Client disconnected: ${client && client.name}`);
    }
  });
});
