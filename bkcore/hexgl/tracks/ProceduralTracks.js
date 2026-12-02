'use strict';

var bkcore = bkcore || {};
bkcore.hexgl = bkcore.hexgl || {};
bkcore.hexgl.tracks = bkcore.hexgl.tracks || {};

(function() {
  var catalog = bkcore.hexgl.TrackCatalog;
  var mapSize = 2048;
  var worldSize = 6000;
  var roadWidth = 150;
  var pixelRatio = mapSize / worldSize;
  var roadTextureRegion = { u: 0.17, v: 0, width: 0.36, height: 0.69 };
  var roadTextureRepeats = 24;

  function makePixelMap(pixels) {
    var map = Object.create(bkcore.ImageData.prototype);
    map.pixels = pixels;
    map.loaded = true;
    return map;
  }

  function worldToPixel(point) {
    return {
      x: mapSize / 2 + point.x * pixelRatio,
      y: mapSize / 2 + point.z * pixelRatio
    };
  }

  function makeCollisionMap(points) {
    var canvas = document.createElement('canvas');
    canvas.width = mapSize;
    canvas.height = mapSize;
    var context = canvas.getContext('2d');

    context.fillStyle = '#000000';
    context.fillRect(0, 0, mapSize, mapSize);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = roadWidth * pixelRatio;
    context.strokeStyle = '#ffffff';
    context.beginPath();
    points.forEach(function(point, index) {
      var pixel = worldToPixel(point);
      if (index === 0) context.moveTo(pixel.x, pixel.y);
      else context.lineTo(pixel.x, pixel.y);
    });
    context.closePath();
    context.stroke();

    for (var checkpoint = 0; checkpoint < 3; checkpoint++) {
      var index = Math.floor(points.length * checkpoint / 3);
      var previous = points[(index + points.length - 1) % points.length];
      var point = points[index];
      var next = points[(index + 1) % points.length];
      var tangentX = next.x - previous.x;
      var tangentZ = next.z - previous.z;
      var tangentLength = Math.sqrt(tangentX * tangentX + tangentZ * tangentZ);
      var sideX = tangentZ / tangentLength;
      var sideZ = -tangentX / tangentLength;
      var halfWidth = roadWidth / 2;
      var start = worldToPixel({
        x: point.x - sideX * halfWidth,
        z: point.z - sideZ * halfWidth
      });
      var end = worldToPixel({
        x: point.x + sideX * halfWidth,
        z: point.z + sideZ * halfWidth
      });
      context.strokeStyle = 'rgb(255,255,' + checkpoint + ')';
      context.lineWidth = Math.max(2, roadWidth * pixelRatio * 0.65);
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
    }

    [points.length / 6, points.length * 5 / 6].forEach(function(position) {
      var index = Math.floor(position);
      var previous = points[(index + points.length - 1) % points.length];
      var point = points[index];
      var next = points[(index + 1) % points.length];
      var tangentX = next.x - previous.x;
      var tangentZ = next.z - previous.z;
      var tangentLength = Math.sqrt(tangentX * tangentX + tangentZ * tangentZ);
      var sideX = tangentZ / tangentLength;
      var sideZ = -tangentX / tangentLength;
      var halfWidth = roadWidth / 2;
      var start = worldToPixel({
        x: point.x - sideX * halfWidth,
        z: point.z - sideZ * halfWidth
      });
      var end = worldToPixel({
        x: point.x + sideX * halfWidth,
        z: point.z + sideZ * halfWidth
      });
      context.strokeStyle = 'rgb(255,32,0)';
      context.lineWidth = Math.max(2, roadWidth * pixelRatio * 0.45);
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
    });

    return makePixelMap(context.getImageData(0, 0, mapSize, mapSize));
  }

  function makeHeightMap() {
    var map = Object.create(bkcore.ImageData.prototype);
    map.loaded = true;
    map.pixels = { width: mapSize, height: mapSize };
    map.getPixel = function(x, y) {
      if (x < 0 || y < 0 || x >= mapSize || y >= mapSize) {
        return { r: 0, g: 0, b: 0, a: 0 };
      }
      return { r: 0, g: 0, b: 0, a: 255 };
    };
    map.getPixelFBilinear = function() { return 0; };
    return map;
  }

  function hexColor(color) {
    return '#' + ('000000' + (color >>> 0).toString(16)).slice(-6);
  }

  function shadeColor(color, amount) {
    var channels = [
      (color >> 16) & 255,
      (color >> 8) & 255,
      color & 255
    ];
    channels = channels.map(function(channel) {
      var adjusted = amount < 0 ? channel * (1 + amount) : channel + (255 - channel) * amount;
      return Math.max(0, Math.min(255, Math.round(adjusted)));
    });
    return '#' + channels.map(function(channel) {
      return ('0' + channel.toString(16)).slice(-2);
    }).join('');
  }

  function mixColors(color, other, amount) {
    var channels = [
      [(color >> 16) & 255, (other >> 16) & 255],
      [(color >> 8) & 255, (other >> 8) & 255],
      [color & 255, other & 255]
    ];
    return channels.reduce(function(mixed, channel) {
      return (mixed << 8) | Math.round(channel[0] * (1 - amount) + channel[1] * amount);
    }, 0);
  }

  function createPatternTexture(track, kind, repeatX, repeatY) {
    var canvas = document.createElement('canvas');
    var context = canvas.getContext('2d');
    canvas.width = 256;
    canvas.height = 256;
    context.fillStyle = hexColor(kind === 'ground' ? track.ground : track.landmark);
    context.fillRect(0, 0, canvas.width, canvas.height);

    var baseColor = kind === 'ground' ? track.ground : track.landmark;
    var accentColor = track.sun;
    var highlight = hexColor(mixColors(accentColor, baseColor, 0.55));
    var lowlight = shadeColor(baseColor, 0.1);

    var seed = 0;
    for (var character = 0; character < track.id.length; character++) {
      seed = (seed * 31 + track.id.charCodeAt(character)) >>> 0;
    }
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    context.fillStyle = lowlight;
    for (var mark = 0; mark < 96; mark++) {
      var x = Math.floor(random() * canvas.width);
      var y = Math.floor(random() * canvas.height);
      var size = kind === 'ground' ? 2 + Math.floor(random() * 5) : 4 + Math.floor(random() * 12);
      context.fillRect(x, y, size, size);
    }
    context.fillStyle = highlight;
    if (kind === 'landmark') {
      for (var band = 24; band < canvas.height; band += 48) {
        context.fillRect(0, band, canvas.width, 3);
      }
      for (var column = 18; column < canvas.width; column += 36) {
        for (var row = 10; row < canvas.height; row += 48) {
          context.fillRect(column, row, 12, 18);
        }
      }
    } else {
      for (var grid = 16; grid < canvas.width; grid += 32) {
        context.fillRect(grid, 0, 1, canvas.height);
        context.fillRect(0, grid, canvas.width, 1);
      }
    }

    var texture = new THREE.Texture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.needsUpdate = true;
    return texture;
  }

  function addRibbonVertex(geometry, point, side, sideSign, width, y) {
    geometry.vertices.push(new THREE.Vector3(
      point.x + side.x * sideSign * width,
      y,
      point.z + side.z * sideSign * width
    ));
  }

  function createRoadGeometry(points) {
    var geometry = new THREE.Geometry();
    var count = points.length;
    var halfWidth = roadWidth / 2;
    var segmentsPerTexture = count / roadTextureRepeats;
    for (var i = 0; i < count; i++) {
      var previous = points[(i + count - 1) % count];
      var next = points[(i + 1) % count];
      var dx = next.x - previous.x;
      var dz = next.z - previous.z;
      var length = Math.sqrt(dx * dx + dz * dz);
      var side = { x: dz / length, z: -dx / length };
      addRibbonVertex(geometry, points[i], side, 1, halfWidth, 0);
      addRibbonVertex(geometry, points[i], side, -1, halfWidth, 0);
    }

    for (var segment = 0; segment < count; segment++) {
      var current = segment * 2;
      var following = ((segment + 1) % count) * 2;
      geometry.faces.push(new THREE.Face3(current, following + 1, following));
      geometry.faces.push(new THREE.Face3(current, current + 1, following + 1));
      var segmentInTexture = segment % segmentsPerTexture;
      var u0 = roadTextureRegion.v +
        segmentInTexture / segmentsPerTexture * roadTextureRegion.height;
      var u1 = roadTextureRegion.v +
        (segmentInTexture + 1) / segmentsPerTexture * roadTextureRegion.height;
      var v0 = roadTextureRegion.u;
      var v1 = roadTextureRegion.u + roadTextureRegion.width;
      geometry.faceVertexUvs[0].push([
        new THREE.UV(u0, v0), new THREE.UV(u1, v1), new THREE.UV(u1, v0)
      ]);
      geometry.faceVertexUvs[0].push([
        new THREE.UV(u0, v0), new THREE.UV(u0, v1), new THREE.UV(u1, v1)
      ]);
    }
    geometry.computeFaceNormals();
    geometry.computeVertexNormals();
    return geometry;
  }

  function createBarrierGeometry(points) {
    var geometry = new THREE.Geometry();
    var count = points.length;
    var halfWidth = roadWidth / 2 + 18;
    var height = 28;

    for (var i = 0; i < count; i++) {
      var previous = points[(i + count - 1) % count];
      var next = points[(i + 1) % count];
      var dx = next.x - previous.x;
      var dz = next.z - previous.z;
      var length = Math.sqrt(dx * dx + dz * dz);
      var side = { x: dz / length, z: -dx / length };
      for (var sign = -1; sign <= 1; sign += 2) {
        var index = geometry.vertices.length;
        var x = points[i].x + side.x * sign * halfWidth;
        var z = points[i].z + side.z * sign * halfWidth;
        geometry.vertices.push(
          new THREE.Vector3(x, 0, z),
          new THREE.Vector3(x, height, z)
        );
        var nextIndex = ((i + 1) % count) * 4 + (sign === -1 ? 0 : 2);
        geometry.faces.push(new THREE.Face3(index, nextIndex, nextIndex + 1));
        geometry.faces.push(new THREE.Face3(index, nextIndex + 1, index + 1));
      }
    }
    geometry.computeFaceNormals();
    geometry.computeVertexNormals();
    return geometry;
  }

  function makeMesh(geometry, material, scene) {
    var mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    return mesh;
  }

  function addLandmarks(scene, track) {
    var material = track.materials.landmark;
    var trunkMaterial = new THREE.MeshBasicMaterial({
      color: mixColors(track.railColor, track.roadColor, 0.55)
    });
    var count = 24;

    for (var i = 0; i < count; i++) {
      var index = Math.floor(track.points.length * (i + 0.25) / count);
      var point = track.points[index];
      var radialLength = Math.sqrt(point.x * point.x + point.z * point.z) || 1;
      var offset = 520 + (i % 3) * 110;
      var x = point.x + point.x / radialLength * offset;
      var z = point.z + point.z / radialLength * offset;
      var height = 130 + (i % 5) * 48;
      var object;

      if (track.scenery === 'forest') {
        var trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(16, 24, height * 0.55, 6, 1),
          trunkMaterial
        );
        trunk.position.set(x, height * 0.275 - 6, z);
        scene.add(trunk);
        object = new THREE.Mesh(
          new THREE.CylinderGeometry(0, 95 + (i % 3) * 18, height * 0.8, 7, 1),
          material
        );
        object.position.set(x, height * 0.78 - 6, z);
      } else if (track.scenery === 'craters') {
        object = new THREE.Mesh(new THREE.SphereGeometry(80 + (i % 4) * 22, 8, 6), material);
        object.scale.y = 0.35;
        object.position.set(x, -8, z);
      } else if (track.scenery === 'city' || track.scenery === 'towers') {
        var width = track.scenery === 'city' ? 100 + (i % 4) * 30 : 70 + (i % 3) * 20;
        object = new THREE.Mesh(
          new THREE.CubeGeometry(width, height * 1.8, width),
          material
        );
        object.position.set(x, height * 0.9 - 6, z);
      } else {
        var radius = track.scenery === 'dunes' ? 90 + (i % 4) * 24 : 62 + (i % 3) * 16;
        var sides = track.scenery === 'dunes' ? 7 : 5 + (i % 3);
        object = new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 0.2, radius, height, sides, 1),
          material
        );
        object.position.set(x, height / 2 - 6, z);
      }

      object.rotation.y = i * 0.61;
      scene.add(object);
    }
  }

  function createTrack(track) {
    track.points = catalog.createRoutePoints(track.config, 480);
    track.checkpoints = { list: [0, 1, 2], start: 0, last: 2 };
    track.pixelRatio = pixelRatio;
    track.analyser = makeCollisionMap(track.points);
    track.heightMap = makeHeightMap();
    var start = track.points[0];
    var previous = track.points[track.points.length - 1];
    var next = track.points[1];
    track.spawn = { x: start.x, y: 12, z: start.z };
    track.spawnRotation = {
      x: 0,
      y: Math.tan(Math.atan2(next.x - previous.x, next.z - previous.z) / 2),
      z: 0
    };
  }

  function createTrackObject(config) {
    return {
      name: config.id,
      title: config.title,
      scenery: config.scenery,
      roadColor: config.road,
      railColor: config.rail,
      groundColor: config.ground,
      landmark: config.landmark,
      ambientColor: config.ambient,
      sunColor: config.sun,
      config: config,
      lib: null,
      analyser: null,
      heightMap: null,
      points: null,
      checkpoints: null,
      spawn: null,
      spawnRotation: null,
      pixelRatio: pixelRatio,

      load: function(opts, quality) {
        createTrack(this);
        this.lib = new bkcore.threejs.Loader(opts);
        var textureRoot = quality < 2 ? 'textures/' : 'textures.full/';
        var textures = {
          hex: textureRoot + 'hud/hex.jpg',
          spark: textureRoot + 'particles/spark.png',
          cloud: textureRoot + 'particles/cloud.png',
          'ship.feisar.diffuse': textureRoot + 'ships/feisar/diffuse.jpg',
          'booster.diffuse': textureRoot + 'ships/feisar/booster/booster.png',
          'booster.sprite': textureRoot + 'ships/feisar/booster/boostersprite.jpg',
          'track.cityscape.diffuse': textureRoot + 'tracks/cityscape/diffuse.jpg'
        };
        if (quality >= 2) {
          textures['track.cityscape.normal'] = textureRoot + 'tracks/cityscape/normal.jpg';
          textures['track.cityscape.specular'] = textureRoot + 'tracks/cityscape/specular.jpg';
        }
        this.lib.load({
          textures: textures,
          texturesCube: {
            'skybox.dawnclouds': textureRoot + 'skybox/dawnclouds/%1.jpg'
          },
          geometries: {
            'ship.feisar': 'geometries/ships/feisar/feisar.js',
            booster: 'geometries/booster/booster.js'
          },
          analysers: {},
          images: {
            'hud.bg': textureRoot + 'hud/hud-bg.png',
            'hud.speed': textureRoot + 'hud/hud-fg-speed.png',
            'hud.shield': textureRoot + 'hud/hud-fg-shield.png'
          },
          sounds: {
            bg: { src: 'audio/bg.ogg', loop: true, usePanner: false },
            crash: { src: 'audio/crash.ogg', loop: false, usePanner: true },
            destroyed: { src: 'audio/destroyed.ogg', loop: false, usePanner: false },
            boost: { src: 'audio/boost.ogg', loop: false, usePanner: true },
            wind: { src: 'audio/wind.ogg', loop: true, usePanner: true }
          }
        });
      },

      buildMaterials: function(quality) {
        quality = quality || 0;
        var roadTexture = this.lib.get('textures', 'track.cityscape.diffuse');
        var roadMaterial = quality >= 2 ?
          bkcore.Utils.createNormalMaterial({
            diffuse: roadTexture,
            specular: this.lib.get('textures', 'track.cityscape.specular'),
            normal: this.lib.get('textures', 'track.cityscape.normal'),
            ambient: 0xffffff,
            shininess: 42,
            metal: true,
            perPixel: quality > 2
          }) :
          new THREE.MeshBasicMaterial({ map: roadTexture });
        this.materials = {
          road: roadMaterial,
          barrier: new THREE.MeshBasicMaterial({
            color: mixColors(this.railColor, this.roadColor, 0.55),
            doubleSided: true
          }),
          ground: new THREE.MeshBasicMaterial({
            map: createPatternTexture(this.config, 'ground', 32, 32)
          }),
          landmark: new THREE.MeshBasicMaterial({
            map: createPatternTexture(this.config, 'landmark', 1, 1)
          }),
          ship: new THREE.MeshBasicMaterial({
            map: this.lib.get('textures', 'ship.feisar.diffuse'),
            ambient: 0xaaaaaa
          }),
          booster: new THREE.MeshBasicMaterial({
            map: this.lib.get('textures', 'booster.diffuse'),
            transparent: true
          })
        };
      },

      buildScenes: function(ctx, quality) {
        var sceneCube = new THREE.Scene();
        var cameraCube = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 6000);
        sceneCube.add(cameraCube);
        var skyShader = THREE.ShaderUtils.lib.cube;
        skyShader.uniforms.tCube.texture = this.lib.get('texturesCube', 'skybox.dawnclouds');
        var skyMaterial = new THREE.ShaderMaterial({
          fragmentShader: skyShader.fragmentShader,
          vertexShader: skyShader.vertexShader,
          uniforms: skyShader.uniforms,
          depthWrite: false
        });
        var sky = new THREE.Mesh(new THREE.CubeGeometry(100, 100, 100), skyMaterial);
        sky.flipSided = true;
        sceneCube.add(sky);
        ctx.manager.add('sky', sceneCube, cameraCube);

        var camera = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 60000);
        var scene = new THREE.Scene();
        scene.add(camera);
        scene.add(new THREE.AmbientLight(this.ambientColor));
        var sun = new THREE.DirectionalLight(this.sunColor, 1.5, 30000);
        sun.position.set(-4000, 1200, 1800);
        sun.lookAt(new THREE.Vector3());
        if (quality > 2) {
          sun.castShadow = true;
          sun.shadowCameraNear = 50;
          sun.shadowCameraFar = camera.far * 2;
          sun.shadowCameraRight = 3000;
          sun.shadowCameraLeft = -3000;
          sun.shadowCameraTop = 3000;
          sun.shadowCameraBottom = -3000;
          sun.shadowBias = 0.0001;
          sun.shadowDarkness = 0.7;
          sun.shadowMapWidth = 2048;
          sun.shadowMapHeight = 2048;
        }
        scene.add(sun);

        var ground = new THREE.Mesh(new THREE.CubeGeometry(8000, 16, 8000), this.materials.ground);
        ground.position.y = -10;
        scene.add(ground);
        var roadGeometry = createRoadGeometry(this.points);
        if (quality >= 2) roadGeometry.computeTangents();
        var road = makeMesh(roadGeometry, this.materials.road, scene);
        var barriers = makeMesh(createBarrierGeometry(this.points), this.materials.barrier, scene);
        road.receiveShadow = true;
        barriers.castShadow = quality > 2;
        addLandmarks(scene, this);

        var start = this.points[0];
        var previous = this.points[this.points.length - 1];
        var next = this.points[1];
        var tangentX = next.x - previous.x;
        var tangentZ = next.z - previous.z;
        var tangentLength = Math.sqrt(tangentX * tangentX + tangentZ * tangentZ);
        var sideX = tangentZ / tangentLength;
        var sideZ = -tangentX / tangentLength;
        var gateMaterial = this.materials.barrier;
        var gateSide = roadWidth / 2 + 35;
        [-1, 1].forEach(function(sign) {
          var post = new THREE.Mesh(new THREE.CubeGeometry(20, 100, 20), gateMaterial);
          post.position.set(start.x + sideX * gateSide * sign, 50, start.z + sideZ * gateSide * sign);
          scene.add(post);
        });
        var gate = new THREE.Mesh(new THREE.CubeGeometry(roadWidth + 90, 14, 18), gateMaterial);
        gate.position.set(start.x, 100, start.z);
        gate.rotation.y = Math.atan2(sideX, sideZ);
        scene.add(gate);

        var ship = ctx.createMesh(
          scene,
          this.lib.get('geometries', 'ship.feisar'),
          this.spawn.x,
          this.spawn.y,
          this.spawn.z,
          this.materials.ship
        );
        var booster = ctx.createMesh(
          ship,
          this.lib.get('geometries', 'booster'),
          0,
          0.665,
          -3.8,
          this.materials.booster
        );
        booster.depthWrite = false;
        var boosterSprite = new THREE.Sprite({
          map: this.lib.get('textures', 'booster.sprite'),
          blending: THREE.AdditiveBlending,
          useScreenCoordinates: false,
          color: 0xffffff
        });
        boosterSprite.scale.set(0.02, 0.02, 0.02);
        boosterSprite.mergeWith3D = false;
        booster.add(boosterSprite);
        var boosterLight = new THREE.PointLight(0x00a2ff, 4.0, 60);
        boosterLight.position.set(0, 0.665, -4);
        if (quality > 0) ship.add(boosterLight);

        var controls = new bkcore.hexgl.ShipControls(ctx);
        controls.collisionMap = this.analyser;
        controls.collisionPixelRatio = pixelRatio;
        controls.collisionDetection = true;
        controls.heightMap = this.heightMap;
        controls.heightPixelRatio = pixelRatio;
        controls.heightBias = 4;
        controls.heightScale = 10;
        controls.control(ship);
        ctx.components.shipControls = controls;
        ctx.tweakShipControls();

        var effectParams = {
          scene: scene,
          shipControls: controls,
          booster: booster,
          boosterSprite: boosterSprite,
          boosterLight: boosterLight,
          useParticles: false
        };
        if (quality > 2) {
          effectParams.textureCloud = this.lib.get('textures', 'cloud');
          effectParams.textureSpark = this.lib.get('textures', 'spark');
          effectParams.useParticles = true;
        }
        ctx.components.shipEffects = new bkcore.hexgl.ShipEffects(effectParams);
        ctx.components.cameraChase = new bkcore.hexgl.CameraChase({
          target: ship,
          camera: camera,
          cameraCube: ctx.manager.get('sky').camera,
          lerp: 0.5,
          yoffset: 8,
          zoffset: 10,
          viewOffset: 10
        });

        ctx.manager.add('game', scene, camera, function(delta) {
          if (delta > 25 && this.objects.lowFPS < 1000) this.objects.lowFPS++;
          var dt = delta / 16.6;
          this.objects.components.shipControls.update(dt);
          this.objects.components.shipEffects.update(dt);
          this.objects.components.cameraChase.update(
            dt,
            this.objects.components.shipControls.getSpeedRatio()
          );
          this.objects.composers.game.render(dt);
          if (this.objects.hud) {
            this.objects.hud.update(
              this.objects.components.shipControls.getRealSpeed(100),
              this.objects.components.shipControls.getRealSpeedRatio(),
              this.objects.components.shipControls.getShield(100),
              this.objects.components.shipControls.getShieldRatio()
            );
          }
          this.objects.extras.vignetteColor.setHex(
            this.objects.components.shipControls.getShieldRatio() < 0.2 ? 0x992020 : 0x458ab1
          );
        }, {
          components: ctx.components,
          composers: ctx.composers,
          extras: ctx.extras,
          quality: quality,
          hud: ctx.hud,
          time: 0,
          lowFPS: 0
        });
      }
    };
  }

  catalog.tracks.forEach(function(config) {
    if (config.id !== 'Cityscape') {
      bkcore.hexgl.tracks[config.id] = createTrackObject(config);
    }
  });
})();
