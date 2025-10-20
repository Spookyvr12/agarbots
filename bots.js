// bots.js
// Spawns multiple bot clients that connect to the local server and move toward a named player.
// Usage example:
//   node bots.js TARGET_NAME ROOM_CODE REGION NUM_BOTS
// Example:
//   node bots.js Alice ABC us 50

const WebSocket = require('ws');

const args = process.argv.slice(2);
if (args.length < 4) {
  console.log('Usage: node bots.js TARGET_NAME ROOM_CODE REGION NUM_BOTS');
  process.exit(1);
}
const [TARGET_NAME, ROOM_CODE, REGION, NUM_BOTS_RAW] = args;
const NUM_BOTS = Math.max(1, Math.min(200, parseInt(NUM_BOTS_RAW, 10) || 50));
const SERVER = 'ws://localhost:8080';

function createBot(index) {
  const ua = `FakeMobileBot/${index} (Mobile)`;
  const ws = new WebSocket(SERVER, {
    headers: { 'User-Agent': ua }
  });

  let id = null;
  let pos = { x: 0, y: 0, mass: 10 };
  let joined = false;
  const name = `bot_${index}`;

  ws.on('open', () => {
    // join message
    ws.send(JSON.stringify({
      type: 'join',
      code: ROOM_CODE,
      region: REGION,
      name,
      mobile: true
    }));
  });

  let latestState = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'joined') {
        id = msg.id;
        joined = true;
        // After join, bots keep an internal loop to find the target and move
      }

      if (msg.type === 'state') {
        latestState = msg;
      }
    } catch (err) {
      console.error('bot parse error', err);
    }
  });

  ws.on('close', () => {});
  ws.on('error', (e) => {});

  // Bot main loop: every 200ms try to find target and move a bit toward it
  const loop = setInterval(() => {
    if (!joined || !latestState) return;

    // find target player
    const target = latestState.clients.find(c => c.name === TARGET_NAME);
    if (!target) {
      // no target yet: wander randomly
      pos.x += (Math.random() - 0.5) * 10;
      pos.y += (Math.random() - 0.5) * 10;
    } else {
      // simple steering toward the target
      const dx = target.x - pos.x;
      const dy = target.y - pos.y;
      const dist = Math.sqrt(dx*dx + dy*dy) || 1;
      const speed = 2 + Math.max(0, 5 - (pos.mass/20)); // heavier = slower
      pos.x += (dx / dist) * speed;
      pos.y += (dy / dist) * speed;
    }

    // send move update
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'move', x: pos.x, y: pos.y }));
    }
  }, 200);

  return { ws, name, stop: () => clearInterval(loop) };
}

// spawn a fake "target" player in the same server so bots have something to seek
function spawnTarget(targetName, roomCode, region) {
  const ws = new WebSocket(SERVER);
  ws.on('open', () => {
    ws.send(JSON.stringify({ type: 'join', code: roomCode, region, name: targetName }));
  });
  // allow external control via keypress? For simplicity, we'll move the target randomly
  let tx = 500, ty = 500;
  setInterval(() => {
    tx += (Math.random() - 0.5) * 30;
    ty += (Math.random() - 0.5) * 30;
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'move', x: tx, y: ty }));
  }, 400);
  return ws;
}


// === run ===
console.log(`Spawning target "${TARGET_NAME}" in room ${REGION}:${ROOM_CODE}`);
spawnTarget(TARGET_NAME, ROOM_CODE, REGION);

console.log(`Spawning ${NUM_BOTS} bots...`);
const bots = [];
for (let i = 0; i < NUM_BOTS; i++) {
  const b = createBot(i+1);
  bots.push(b);
}

// optionally stop after some time
setTimeout(() => {
  console.log('Stopping bots after 2 minutes.');
  bots.forEach(b => b.stop());
  process.exit(0);
}, 2 * 60 * 1000); // 2 minutes
