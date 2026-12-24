import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { attachGame } from './game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const io = new Server(server, { perMessageDeflate: false, maxHttpBufferSize: 16384 });   // gói lớn nhất của game (giọng karaoke) chưa tới 1 KB
const PORT = process.env.PORT || 3000;

// Luôn hỏi lại bản mới (ETag → 304 nếu không đổi) để sau khi deploy không bị lẫn file cũ và mới
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));
const game = attachGame(io);
app.get('/health', (_q, res) => res.json({ ok: true, players: game.players.size }));

server.listen(PORT, () => console.log(`🍻 Quán Anh Ken – Nhậu Online: http://localhost:${PORT}`));
