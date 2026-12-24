const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const HTML_PATH = path.join(__dirname, 'hoc_vien_nhan_gia.html');

// HTTP server serves the game HTML directly
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, online: players.size }));
  }
  if (req.url === '/' || req.url === '/index.html' || req.url === '/hoc_vien_nhan_gia.html') {
    fs.readFile(HTML_PATH, (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end('Khong doc duoc file hoc_vien_nhan_gia.html');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

// Real-time WebSocket server (no artificial player cap)
const wss = new WebSocketServer({ server });
const players = new Map(); // id -> state
let nextId = 1;

function broadcastZone(zoneIdx, msgObj, excludeId = null) {
  const payload = JSON.stringify(msgObj);
  for (const [id, p] of players.entries()) {
    if (id === excludeId) continue;
    if (zoneIdx !== null && p.zoneIdx !== zoneIdx) continue;
    if (p.ws.readyState === 1) p.ws.send(payload);
  }
}

function broadcastAll(msgObj) {
  const payload = JSON.stringify(msgObj);
  for (const p of players.values()) {
    if (p.ws.readyState === 1) p.ws.send(payload);
  }
}

wss.on('connection', (ws) => {
  const id = 'p' + nextId++;
  const state = {
    ws, id, name: 'Ninja', school: 'fire', skin: 's01',
    weapon: 'basic', lv: 1, zoneIdx: 0,
    x: 130, y: 534, dir: 1, atk: false, srv: 's1', updatedAt: Date.now()
  };
  players.set(id, state);

  ws.send(JSON.stringify({ type: 'welcome', id, online: players.size }));

  // Send existing players in same zone
  const snapshot = [];
  for (const [oid, op] of players.entries()) {
    if (oid === id || op.zoneIdx !== state.zoneIdx || op.srv !== state.srv) continue;
    snapshot.push({
      id: op.id, name: op.name, school: op.school, skin: op.skin,
      weapon: op.weapon, lv: op.lv, zoneIdx: op.zoneIdx,
      x: op.x, y: op.y, dir: op.dir, atk: op.atk, srv: op.srv
    });
  }
  ws.send(JSON.stringify({ type: 'snapshot', players: snapshot, online: players.size }));
  broadcastAll({ type: 'count', online: players.size });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'state') {
      const oldZone = state.zoneIdx;
      state.name = String(msg.name || 'Ninja').slice(0, 16);
      state.school = String(msg.school || 'fire');
      state.skin = String(msg.skin || 's01');
      state.weapon = String(msg.weapon || 'basic');
      state.lv = Math.max(1, Math.min(2509, Number(msg.lv) || 1));
      state.zoneIdx = Math.max(0, Math.min(6, Number(msg.zoneIdx) || 0));
      state.x = Number(msg.x) || 130;
      state.y = Number(msg.y) || 534;
      state.dir = msg.dir === -1 ? -1 : 1;
      state.atk = !!msg.atk;
      state.srv = msg.srv === 's2' ? 's2' : 's1';
      state.updatedAt = Date.now();

      if (oldZone !== state.zoneIdx) {
        broadcastZone(oldZone, { type: 'leave', id }, id);
        const list = [];
        for (const [oid, op] of players.entries()) {
          if (oid === id || op.zoneIdx !== state.zoneIdx || op.srv !== state.srv) continue;
          list.push({
            id: op.id, name: op.name, school: op.school, skin: op.skin,
            weapon: op.weapon, lv: op.lv, zoneIdx: op.zoneIdx,
            x: op.x, y: op.y, dir: op.dir, atk: op.atk, srv: op.srv
          });
        }
        ws.send(JSON.stringify({ type: 'snapshot', players: list, online: players.size }));
      }
      broadcastZone(state.zoneIdx, {
        type: 'peer',
        p: {
          id, name: state.name, school: state.school, skin: state.skin,
          weapon: state.weapon, lv: state.lv, zoneIdx: state.zoneIdx,
          x: state.x, y: state.y, dir: state.dir, atk: state.atk, srv: state.srv
        }
      }, id);
    }
  });

  ws.on('close', () => {
    const z = state.zoneIdx;
    players.delete(id);
    broadcastZone(z, { type: 'leave', id });
    broadcastAll({ type: 'count', online: players.size });
  });
});

server.listen(PORT, () => {
  console.log(`Hoc Vien Nhan Gia Online running at http://localhost:${PORT}`);
});