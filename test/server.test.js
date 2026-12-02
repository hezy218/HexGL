'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../server');
const trackCatalog = require('../bkcore/hexgl/TrackCatalog');

test('track catalog provides nine bounded routes in addition to Cityscape', () => {
  assert.equal(trackCatalog.tracks.length, 10);
  assert.equal(trackCatalog.tracks.filter((track) => track.id !== 'Cityscape').length, 9);
  for (const track of trackCatalog.tracks.filter((entry) => entry.id !== 'Cityscape')) {
    const points = trackCatalog.createRoutePoints(track, 240);
    assert.equal(points.length, 240);
    for (const point of points) {
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.z));
      assert.ok(Math.abs(point.x) < 3000 && Math.abs(point.z) < 3000);
    }
  }
});

test('accounts authenticate and leaderboard keeps each players best time', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hexgl-test-'));
  const app = createApp(path.join(directory, 'test.sqlite'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    app.locals.database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const registerResponse = await fetch(baseUrl + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'pilot_one',
      email: 'pilot@example.com',
      password: 'a-strong-password'
    })
  });
  assert.equal(registerResponse.status, 201);
  const { user } = await registerResponse.json();
  assert.equal(user.username, 'pilot_one');
  const cookie = registerResponse.headers.get('set-cookie').split(';')[0];

  const duplicateRegistration = await fetch(baseUrl + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'PILOT_ONE',
      email: 'another@example.com',
      password: 'a-strong-password'
    })
  });
  assert.equal(duplicateRegistration.status, 409);

  const storedPassword = app.locals.database.prepare(
    'SELECT password_salt, password_hash FROM users WHERE id = ?'
  ).get(user.id);
  assert.notEqual(storedPassword.password_hash, 'a-strong-password');
  assert.notEqual(storedPassword.password_hash, storedPassword.password_salt);

  const invalidLogin = await fetch(baseUrl + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'pilot@example.com', password: 'wrong-password' })
  });
  assert.equal(invalidLogin.status, 401);
  const loginResponse = await fetch(baseUrl + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'pilot@example.com', password: 'a-strong-password' })
  });
  assert.equal(loginResponse.status, 200);
  const loginCookie = loginResponse.headers.get('set-cookie').split(';')[0];

  const scoreRequest = (timeMs) => fetch(baseUrl + '/api/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ track: 'Cityscape', difficulty: 'casual', timeMs })
  });
  assert.equal((await scoreRequest(125000)).status, 200);
  assert.equal((await scoreRequest(130000)).status, 200);
  assert.equal((await scoreRequest(3600001)).status, 400);

  const leaderboardResponse = await fetch(baseUrl + '/api/leaderboard?track=Cityscape&difficulty=casual');
  const leaderboard = await leaderboardResponse.json();
  assert.deepEqual(leaderboard.scores.map((score) => [score.username, score.timeMs]), [
    ['pilot_one', 125000]
  ]);
  assert.equal((await fetch(baseUrl + '/api/leaderboard?track=AlpineRidge&difficulty=casual')).status, 200);
  assert.equal((await fetch(baseUrl + '/api/leaderboard?track=unknown&difficulty=casual')).status, 400);
  assert.equal((await fetch(baseUrl + '/api/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track: 'Cityscape', difficulty: 'casual', timeMs: 120000 })
  })).status, 401);

  const logoutResponse = await fetch(baseUrl + '/api/logout', {
    method: 'POST',
    headers: { Cookie: loginCookie }
  });
  assert.equal(logoutResponse.status, 204);
  assert.equal((await fetch(baseUrl + '/api/me', { headers: { Cookie: loginCookie } })).status, 401);
});

test('registration and score endpoints reject invalid data', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hexgl-test-'));
  const app = createApp(path.join(directory, 'test.sqlite'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    app.locals.database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'x',
      email: 'not-an-email',
      password: 'short'
    })
  });
  assert.equal(response.status, 400);

  const malformedJson = await fetch('http://127.0.0.1:' + server.address().port + '/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{'
  });
  assert.equal(malformedJson.status, 400);

  const privateFile = await fetch('http://127.0.0.1:' + server.address().port + '/server.js');
  assert.equal(privateFile.status, 404);
});

test('game endpoint serves the game entry page', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hexgl-test-'));
  const app = createApp(path.join(directory, 'test.sqlite'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    app.locals.database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const response = await fetch('http://127.0.0.1:' + server.address().port + '/game');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(await response.text(), /<title>HexGL by BKcore<\/title>/);
});
