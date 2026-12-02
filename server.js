'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const Database = require('better-sqlite3');
const express = require('express');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const trackCatalog = require('./bkcore/hexgl/TrackCatalog');

const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = 'hexgl_session';
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const VALID_TRACKS = new Set(trackCatalog.tracks.map((track) => track.id));
const VALID_DIFFICULTIES = new Set(['casual', 'hard']);
const PRIVATE_PATHS = new Set(['/server.js', '/package.json', '/package-lock.json']);

function createApp(databasePath) {
  const resolvedDatabasePath = databasePath || process.env.DATABASE_PATH ||
    path.join(os.homedir(), '.hexgl', 'leaderboard.sqlite');
  fs.mkdirSync(path.dirname(resolvedDatabasePath), { recursive: true });

  const db = new Database(resolvedDatabasePath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scores (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      time_ms INTEGER NOT NULL,
      achieved_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, track, difficulty)
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS scores_rank ON scores(track, difficulty, time_ms, achieved_at);
  `);

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: false,
    hsts: process.env.NODE_ENV === 'production' ? undefined : false
  }));
  app.use(express.json({ limit: '10kb' }));
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);

  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many registration attempts. Try again later.' }
  });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Try again later.' }
  });

  function getCookie(req, name) {
    const header = req.headers.cookie || '';
    const cookie = header.split(';').map((part) => part.trim())
      .find((part) => part.startsWith(name + '='));
    return cookie ? cookie.slice(name.length + 1) : null;
  }

  function setSessionCookie(res, token) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie',
      SESSION_COOKIE + '=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
      Math.floor(SESSION_DURATION_MS / 1000) + secure);
  }

  function clearSessionCookie(res) {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie',
      SESSION_COOKIE + '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secure);
  }

  function currentUser(req) {
    const token = getCookie(req, SESSION_COOKIE);
    if (!token) return null;
    return db.prepare(`
      SELECT users.id, users.username, users.email
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(crypto.createHash('sha256').update(token).digest('hex'), Date.now()) || null;
  }

  function requireUser(req, res, next) {
    req.user = currentUser(req);
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    next();
  }

  async function createSession(user, res) {
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = Date.now() + SESSION_DURATION_MS;
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash, user.id, expiresAt);
    setSessionCookie(res, token);
  }

  function validLeaderboardQuery(req, res, next) {
    const track = req.query.track || 'Cityscape';
    const difficulty = req.query.difficulty || 'casual';
    if (!VALID_TRACKS.has(track) || !VALID_DIFFICULTIES.has(difficulty)) {
      return res.status(400).json({ error: 'Unknown track or difficulty.' });
    }
    req.leaderboard = { track, difficulty };
    next();
  }

  app.post('/api/register', registerLimiter, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
      }
      if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
        return res.status(400).json({ error: 'Username must be 3–24 letters, numbers, or underscores.' });
      }
      if (password.length < 10 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be 10–128 characters.' });
      }

      const salt = crypto.randomBytes(16);
      const passwordHash = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
      const result = db.prepare(`
        INSERT INTO users (email, username, password_salt, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(email, username, salt.toString('hex'), passwordHash.toString('hex'), Date.now());
      const user = { id: Number(result.lastInsertRowid), username, email };
      await createSession(user, res);
      res.status(201).json({ user });
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return res.status(409).json({ error: 'That email or username is already registered.' });
      }
      next(error);
    }
  });

  app.post('/api/login', loginLimiter, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length > 128) {
        return res.status(400).json({ error: 'Invalid email or password.' });
      }
      const user = db.prepare(`
        SELECT id, username, email, password_salt, password_hash FROM users WHERE email = ?
      `).get(email);
      if (!user) return res.status(401).json({ error: 'Invalid email or password.' });

      const suppliedHash = await scrypt(password, Buffer.from(user.password_salt, 'hex'), 64,
        { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
      const storedHash = Buffer.from(user.password_hash, 'hex');
      if (!crypto.timingSafeEqual(suppliedHash, storedHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const publicUser = { id: user.id, username: user.username, email: user.email };
      await createSession(publicUser, res);
      res.json({ user: publicUser });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/logout', (req, res) => {
    const token = getCookie(req, SESSION_COOKIE);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .run(crypto.createHash('sha256').update(token).digest('hex'));
    }
    clearSessionCookie(res);
    res.status(204).end();
  });

  app.get('/api/me', (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in.' });
    res.json({ user });
  });

  app.get('/api/leaderboard', validLeaderboardQuery, (req, res) => {
    const rows = db.prepare(`
      SELECT users.username, scores.time_ms AS timeMs, scores.achieved_at AS achievedAt
      FROM scores JOIN users ON users.id = scores.user_id
      WHERE scores.track = ? AND scores.difficulty = ?
      ORDER BY scores.time_ms ASC, scores.achieved_at ASC
      LIMIT 10
    `).all(req.leaderboard.track, req.leaderboard.difficulty);
    res.json({ track: req.leaderboard.track, difficulty: req.leaderboard.difficulty, scores: rows });
  });

  app.post('/api/scores', requireUser, (req, res, next) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const track = body.track;
    const difficulty = body.difficulty;
    const timeMs = body.timeMs;
    if (!VALID_TRACKS.has(track) || !VALID_DIFFICULTIES.has(difficulty) ||
        !Number.isSafeInteger(timeMs) || timeMs < 1000 || timeMs > 3600000) {
      return res.status(400).json({ error: 'Invalid race result.' });
    }
    try {
      db.prepare(`
        INSERT INTO scores (user_id, track, difficulty, time_ms, achieved_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (user_id, track, difficulty) DO UPDATE SET
          achieved_at = CASE WHEN excluded.time_ms < scores.time_ms THEN excluded.achieved_at ELSE scores.achieved_at END,
          time_ms = MIN(scores.time_ms, excluded.time_ms)
      `).run(req.user.id, track, difficulty, timeMs, Date.now());
      res.json({ saved: true });
    } catch (error) {
      next(error);
    }
  });

  app.get('/game', (req, res, next) => {
    res.sendFile(path.join(__dirname, 'index.html'), (error) => {
      if (error) next(error);
    });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.use((req, res, next) => {
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch (error) {
      return res.status(400).end();
    }
    const resolvedRequestPath = path.resolve(__dirname, '.' + decodedPath);
    if (PRIVATE_PATHS.has(decodedPath) || decodedPath.startsWith('/node_modules/') ||
        decodedPath.startsWith('/test/') || resolvedRequestPath === resolvedDatabasePath ||
        resolvedRequestPath === resolvedDatabasePath + '-shm' ||
        resolvedRequestPath === resolvedDatabasePath + '-wal') {
      return res.status(404).end();
    }
    next();
  });
  app.use(express.static(__dirname, { dotfiles: 'ignore', index: 'index.html' }));
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error(error);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'The server could not complete the request.' });
  });

  app.locals.database = db;
  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 8000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`HexGL platform listening on http://0.0.0.0:${port}`);
  });
}

module.exports = { createApp };
