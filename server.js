const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  createRoom,
  chooseTeam,
  joinRoom,
  startSeason,
  setTactic,
  submitReady,
  markAdvanced,
  publicRoom,
} = require('./game');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const rooms = new Map();
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(response, statusCode, payload) {
  const data = JSON.stringify(payload);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(data);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 32_768) {
        reject(new HttpError(413, 'Запрос слишком большой.'));
        request.destroy();
      }
    });
    request.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new HttpError(400, 'Не удалось прочитать запрос.'));
      }
    });
    request.on('error', reject);
  });
}

function roomFor(code) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) throw new HttpError(404, 'Комната не найдена. Проверьте код приглашения.');
  return room;
}

function requirePlayer(room, playerId) {
  if (!playerId || !room.players.some((player) => player.id === playerId)) {
    throw new HttpError(403, 'Эта сессия не входит в комнату.');
  }
}

async function handleApi(request, response, url) {
  const pathname = decodeURIComponent(url.pathname);
  const segments = pathname.split('/').filter(Boolean);

  if (request.method === 'GET' && pathname === '/api/health') {
    return sendJson(response, 200, { ok: true, rooms: rooms.size });
  }

  if (request.method === 'POST' && pathname === '/api/rooms') {
    const body = await readJson(request);
    let room = createRoom(body.name);
    while (rooms.has(room.code)) room = createRoom(body.name);
    rooms.set(room.code, room);
    const playerId = room.players[0].id;
    return sendJson(response, 201, { code: room.code, playerId, room: publicRoom(room, playerId) });
  }

  if (segments[0] !== 'api' || segments[1] !== 'rooms' || !segments[2]) {
    throw new HttpError(404, 'Маршрут не найден.');
  }

  const room = roomFor(segments[2]);
  const action = segments[3];

  if (!action && request.method === 'GET') {
    const playerId = url.searchParams.get('playerId');
    requirePlayer(room, playerId);
    room.updatedAt = Date.now();
    return sendJson(response, 200, { room: publicRoom(room, playerId) });
  }

  if (action === 'join' && request.method === 'POST') {
    const body = await readJson(request);
    const player = joinRoom(room, body.name);
    return sendJson(response, 201, { code: room.code, playerId: player.id, room: publicRoom(room, player.id) });
  }

  const body = await readJson(request);
  requirePlayer(room, body.playerId);

  if (action === 'team' && request.method === 'POST') chooseTeam(room, body.playerId, body.teamId);
  else if (action === 'start' && request.method === 'POST') startSeason(room);
  else if (action === 'tactics' && request.method === 'POST') setTactic(room, body.playerId, body.tactic);
  else if (action === 'ready' && request.method === 'POST') submitReady(room, body.playerId);
  else if (action === 'advance' && request.method === 'POST') markAdvanced(room, body.playerId);
  else throw new HttpError(404, 'Действие не найдено.');

  return sendJson(response, 200, { room: publicRoom(room, body.playerId) });
}

function serveStatic(request, response, url) {
  const pathname = decodeURIComponent(url.pathname);
  const requested = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(PUBLIC_DIR, `.${requested}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(error.code === 'ENOENT' ? 'Not found' : 'Server error');
      return;
    }
    response.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  let url;
  try {
    url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      throw new HttpError(405, 'Метод не поддерживается.');
    }
    serveStatic(request, response, url);
  } catch (error) {
    if (response.headersSent) return response.destroy();
    const statusCode = error instanceof HttpError ? error.statusCode : 400;
    sendJson(response, statusCode, { error: error.message || 'Не удалось выполнить запрос.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Duo League is ready on http://0.0.0.0:${PORT}`);
});
