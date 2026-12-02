'use strict';

(function() {
  var currentUser = null;
  var authMode = 'register';

  function formatTime(milliseconds) {
    var minutes = Math.floor(milliseconds / 60000);
    var seconds = Math.floor((milliseconds % 60000) / 1000);
    var remainder = milliseconds % 1000;
    return minutes + "'" + (seconds < 10 ? '0' : '') + seconds + "''" +
      (remainder < 100 ? (remainder < 10 ? '00' : '0') : '') + remainder;
  }

  function getTrackTitle(trackId) {
    var catalog = bkcore.hexgl.TrackCatalog;
    var track = catalog && catalog.getTrack(trackId);
    return track ? track.title : trackId;
  }

  function request(url, options) {
    options = options || {};
    options.credentials = 'same-origin';
    if (options.body) {
      options.headers = options.headers || {};
      options.headers['Content-Type'] = 'application/json';
    }
    return fetch(url, options).then(function(response) {
      return response.json().catch(function() { return {}; }).then(function(data) {
        if (!response.ok) throw new Error(data.error || 'Request failed.');
        return data;
      });
    });
  }

  function showMessage(message, isError) {
    var status = document.getElementById('account-message');
    status.textContent = message || '';
    status.className = isError ? 'error' : '';
  }

  function renderAccount() {
    var form = document.getElementById('account-form');
    var registerFields = document.getElementById('register-fields');
    var title = document.getElementById('account-title');
    var submit = document.getElementById('account-submit');
    var toggle = document.getElementById('account-mode-toggle');
    var signedIn = document.getElementById('signed-in');

    if (currentUser) {
      form.hidden = true;
      signedIn.hidden = false;
      document.getElementById('signed-in-name').textContent = currentUser.username;
      document.getElementById('signed-in-email').textContent = currentUser.email;
      return;
    }

    form.hidden = false;
    signedIn.hidden = true;
    registerFields.hidden = authMode !== 'register';
    document.getElementById('account-username').required = authMode === 'register';
    document.getElementById('account-password').autocomplete =
      authMode === 'register' ? 'new-password' : 'current-password';
    title.textContent = authMode === 'register' ? 'Create account' : 'Sign in';
    submit.textContent = authMode === 'register' ? 'Create account' : 'Sign in';
    toggle.textContent = authMode === 'register' ? 'Already registered? Sign in' : 'Need an account? Register';
  }

  function renderLeaderboard(elementId, track, difficulty) {
    var list = document.getElementById(elementId);
    var url = '/api/leaderboard?track=' + encodeURIComponent(track) +
      '&difficulty=' + encodeURIComponent(difficulty);
    return request(url).then(function(data) {
      while (list.firstChild) list.removeChild(list.firstChild);
      if (!data.scores.length) {
        var empty = document.createElement('li');
        empty.className = 'leaderboard-empty';
        empty.textContent = 'No times yet. Set the first record!';
        list.appendChild(empty);
        return data.scores;
      }
      data.scores.forEach(function(score, index) {
        var row = document.createElement('li');
        var rank = document.createElement('span');
        var name = document.createElement('span');
        var time = document.createElement('span');
        rank.className = 'leaderboard-rank';
        name.className = 'leaderboard-name';
        time.className = 'leaderboard-time';
        rank.textContent = (index + 1) + '.';
        name.textContent = score.username;
        time.textContent = formatTime(score.timeMs);
        row.appendChild(rank);
        row.appendChild(name);
        row.appendChild(time);
        list.appendChild(row);
      });
      return data.scores;
    });
  }

  function refreshLeaderboards(track, difficulty) {
    track = track || window.HexGLSelectedTrack || 'Cityscape';
    difficulty = difficulty || 'casual';
    var title = getTrackTitle(track) + ' · ' + difficulty.charAt(0).toUpperCase() + difficulty.slice(1) + ' leaderboard';
    document.getElementById('leaderboard-heading').textContent = title;
    document.getElementById('finish-board-title').textContent = title;
    return Promise.all([
      renderLeaderboard('menu-leaderboard', track, difficulty).catch(function(error) {
        document.getElementById('menu-leaderboard').textContent = error.message;
      }),
      renderLeaderboard('finish-ladder', track, difficulty).catch(function(error) {
        document.getElementById('finish-ladder').textContent = error.message;
      })
    ]);
  }

  function submitScore(timeMs, track, difficulty) {
    return request('/api/scores', {
      method: 'POST',
      body: JSON.stringify({ timeMs: timeMs, track: track, difficulty: difficulty })
    }).then(function(result) {
      return refreshLeaderboards(track, difficulty).then(function() { return result; });
    });
  }

  function initialize() {
    var form = document.getElementById('account-form');
    var toggle = document.getElementById('account-mode-toggle');

    form.addEventListener('submit', function(event) {
      event.preventDefault();
      var isRegister = authMode === 'register';
      var payload = {
        email: document.getElementById('account-email').value,
        password: document.getElementById('account-password').value
      };
      if (isRegister) payload.username = document.getElementById('account-username').value;
      showMessage('Working...', false);
      request(isRegister ? '/api/register' : '/api/login', {
        method: 'POST',
        body: JSON.stringify(payload)
      }).then(function(data) {
        currentUser = data.user;
        form.reset();
        renderAccount();
        showMessage('Signed in. Your best times will appear on the shared leaderboard.', false);
        return refreshLeaderboards();
      }).catch(function(error) {
        showMessage(error.message, true);
      });
    });

    toggle.addEventListener('click', function() {
      authMode = authMode === 'register' ? 'login' : 'register';
      showMessage('', false);
      renderAccount();
    });

    document.getElementById('account-logout').addEventListener('click', function() {
      request('/api/logout', { method: 'POST' }).then(function() {
        currentUser = null;
        renderAccount();
        showMessage('Signed out.', false);
      }).catch(function(error) {
        showMessage(error.message, true);
      });
    });

    request('/api/me').then(function(data) {
      currentUser = data.user;
      renderAccount();
    }).catch(function() {
      renderAccount();
    });
    refreshLeaderboards();
  }

  window.HexGLPlatform = {
    refreshLeaderboards: refreshLeaderboards,
    submitScore: submitScore,
    setSelectedTrack: function(track) {
      window.HexGLSelectedTrack = track;
      return refreshLeaderboards(track);
    },
    isSignedIn: function() { return currentUser !== null; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }
})();
