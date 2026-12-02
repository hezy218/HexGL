'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const trackCatalog = require('../bkcore/hexgl/TrackCatalog');

test('menu opens and closes profile and starts the selected procedural map', () => {
  const elements = {};
  const element = (id) => elements[id] || (elements[id] = {
    hidden: id === 'profile-page',
    style: {},
    focus() { this.focused = true; }
  });
  const document = {
    getElementById: element,
    createElement() {
      return { getContext: () => ({}) };
    }
  };
  let selectedTrack;
  const window = {
    innerWidth: 1280,
    innerHeight: 720,
    location: { reload() {} },
    HexGLPlatform: {
      isSignedIn: () => true,
      setSelectedTrack(track) { selectedTrack = track; }
    }
  };
  let gameOptions;
  const bkcore = {
    Utils: {
      getURLParameter: () => null,
      isTouchDevice: () => false
    },
    hexgl: {
      TrackCatalog: trackCatalog,
      HexGL: function(options) {
        gameOptions = options;
        this.load = () => {};
      }
    }
  };
  const launch = fs.readFileSync(path.join(__dirname, '..', 'launch.js'), 'utf8');

  vm.runInNewContext(launch, { bkcore, document, window });

  element('s-profile').onclick();
  assert.equal(element('profile-page').hidden, false);
  assert.equal(element('profile-close').focused, true);
  element('profile-close').onclick();
  assert.equal(element('profile-page').hidden, true);
  assert.equal(element('s-profile').focused, true);

  element('s-map').onclick();
  assert.equal(selectedTrack, 'AlpineRidge');
  element('start').onclick();
  element('step-2').onclick();
  assert.equal(gameOptions.track, 'AlpineRidge');
});

test('procedural map scripts register every catalog map with a loader', () => {
  const generatedCanvases = [];
  const bkcore = {
    ImageData: function ImageData() {},
    Utils: {
      createNormalMaterial(options) {
        return { normalMaterialOptions: options };
      }
    },
    hexgl: { TrackCatalog: trackCatalog, tracks: { Cityscape: {} } },
    threejs: {
      Loader: function Loader() {
        this.resources = null;
        this.load = (resources) => { this.resources = resources; };
        this.get = (type, name) => ({ type, name });
      }
    }
  };
  const context = {
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke() {},
    getImageData() {
      return { width: 2048, height: 2048, data: [] };
    }
  };
  function Texture(image) {
    this.image = image;
    this.repeat = { set(x, y) { this.x = x; this.y = y; } };
  }
  function MeshBasicMaterial(options) {
    Object.assign(this, options);
  }
  const THREE = {
    Texture,
    MeshBasicMaterial,
    RepeatWrapping: 1000
  };
  const document = {
    createElement() {
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => context
      };
      generatedCanvases.push(canvas);
      return canvas;
    }
  };
  const scripts = fs.readFileSync(
    path.join(__dirname, '..', 'bkcore/hexgl/tracks/ProceduralTracks.js'),
    'utf8'
  );

  vm.runInNewContext(scripts, { bkcore, document, THREE });

  for (const track of trackCatalog.tracks.slice(1)) {
    const map = bkcore.hexgl.tracks[track.id];
    assert.equal(typeof map.load, 'function');
    map.load({}, 0);
    assert.equal(map.points.length, 480, track.id);
    assert.ok(Number.isFinite(map.spawn.x) && Number.isFinite(map.spawn.z), track.id);
    assert.equal(map.lib.resources.textures['track.cityscape.diffuse'],
      'textures/tracks/cityscape/diffuse.jpg', track.id);
    map.buildMaterials();
    assert.equal(map.materials.road.map.name, 'track.cityscape.diffuse', track.id);
    assert.equal(map.materials.ground.map.repeat.x, 32, track.id);
    assert.equal(map.materials.landmark.map.needsUpdate, true, track.id);
    map.load({}, 3);
    assert.equal(map.lib.resources.textures['track.cityscape.normal'],
      'textures.full/tracks/cityscape/normal.jpg', track.id);
    assert.equal(map.lib.resources.textures['track.cityscape.specular'],
      'textures.full/tracks/cityscape/specular.jpg', track.id);
    map.buildMaterials(3);
    assert.equal(map.materials.road.normalMaterialOptions.diffuse.name,
      'track.cityscape.diffuse', track.id);
  }

  assert.equal(generatedCanvases.filter((canvas) =>
    canvas.width === 256 && canvas.height === 256
  ).length, 36);
});

test('procedural road geometry uses the UV type supported by legacy Three.js', () => {
  const scripts = fs.readFileSync(
    path.join(__dirname, '..', 'bkcore/hexgl/tracks/ProceduralTracks.js'),
    'utf8'
  );

  assert.match(scripts, /new THREE\.UV\(/);
  assert.doesNotMatch(scripts, /new THREE\.Vector2\(/);
});
