'use strict';

var bkcore = bkcore || {};
bkcore.hexgl = bkcore.hexgl || {};

(function() {
  var tracks = [
    { id: 'Cityscape', title: 'Cityscape' },
    {
      id: 'AlpineRidge', title: 'Alpine Ridge', shape: 'oval', radiusX: 1550, radiusZ: 1900,
      lobes: 3, wave: 0.08, phase: 0.3, road: 0xb9c9d8, rail: 0x62d8ff, ground: 0x344a60,
      landmark: 0xd4eaff, ambient: 0x9cb8d0, sun: 0xbadfff, scenery: 'spires'
    },
    {
      id: 'DuneSea', title: 'Dune Sea', shape: 'rounded', radiusX: 1950, radiusZ: 1400,
      exponent: 0.72, lobes: 3, wave: 0.035, phase: 0.7, road: 0xc49b64, rail: 0xffd77a,
      ground: 0x62452f, landmark: 0xd5a052, ambient: 0xc4a179, sun: 0xffd596, scenery: 'dunes'
    },
    {
      id: 'LunarBasin', title: 'Lunar Basin', shape: 'oval', radiusX: 1700, radiusZ: 1650,
      lobes: 5, wave: 0.11, phase: 0.1, road: 0x8e91ae, rail: 0xc5c9ff, ground: 0x282640,
      landmark: 0x686b8e, ambient: 0x9693c0, sun: 0xc1b8ff, scenery: 'craters'
    },
    {
      id: 'JungleCrown', title: 'Jungle Crown', shape: 'oval', radiusX: 1900, radiusZ: 1350,
      lobes: 4, wave: 0.09, phase: 1.1, road: 0x5c9882, rail: 0x81edaf, ground: 0x183f35,
      landmark: 0x236447, ambient: 0x82aa80, sun: 0xb5e999, scenery: 'forest'
    },
    {
      id: 'GlacierPass', title: 'Glacier Pass', shape: 'oval', radiusX: 1350, radiusZ: 1950,
      lobes: 2, wave: 0.13, phase: 0.5, road: 0x75b8d2, rail: 0xb6f3ff, ground: 0x163c56,
      landmark: 0x4a9ab8, ambient: 0x8ac7e3, sun: 0xd6f7ff, scenery: 'spires'
    },
    {
      id: 'VolcanicSpine', title: 'Volcanic Spine', shape: 'rounded', radiusX: 1850, radiusZ: 1500,
      exponent: 0.62, lobes: 4, wave: 0.08, phase: 1.7, road: 0x633f49, rail: 0xff664e,
      ground: 0x271d29, landmark: 0xa43e31, ambient: 0xad6957, sun: 0xff9a5c, scenery: 'volcano'
    },
    {
      id: 'OceanLoop', title: 'Ocean Loop', shape: 'oval', radiusX: 2000, radiusZ: 1300,
      lobes: 5, wave: 0.07, phase: 2.2, road: 0x287a91, rail: 0x64efff, ground: 0x102c48,
      landmark: 0x1d526e, ambient: 0x77bad1, sun: 0x9beaff, scenery: 'towers'
    },
    {
      id: 'SkylineRush', title: 'Skyline Rush', shape: 'rounded', radiusX: 1450, radiusZ: 1950,
      exponent: 0.78, lobes: 3, wave: 0.06, phase: 2.6, road: 0x596a92, rail: 0xff6fd7,
      ground: 0x171c39, landmark: 0x3e4f82, ambient: 0x878fc1, sun: 0xd38de8, scenery: 'city'
    },
    {
      id: 'NebulaRun', title: 'Nebula Run', shape: 'oval', radiusX: 1800, radiusZ: 1750,
      lobes: 7, wave: 0.12, phase: 0.9, road: 0x6d4a9c, rail: 0xe17cff, ground: 0x201438,
      landmark: 0x503576, ambient: 0xa17cc5, sun: 0xe4b3ff, scenery: 'crystals'
    }
  ];

  function getTrack(id) {
    for (var i = 0; i < tracks.length; i++) {
      if (tracks[i].id === id) return tracks[i];
    }
    return null;
  }

  function createRoutePoints(track, segments) {
    if (typeof track === 'string') track = getTrack(track);
    if (!track || !track.radiusX || !track.radiusZ) return [];
    segments = segments || 480;

    var points = [];
    for (var i = 0; i < segments; i++) {
      var angle = Math.PI * 2 * i / segments - Math.PI / 2;
      var x = Math.cos(angle);
      var z = Math.sin(angle);
      if (track.shape === 'rounded') {
        var exponent = track.exponent || 0.75;
        x = (x < 0 ? -1 : 1) * Math.pow(Math.abs(x), exponent);
        z = (z < 0 ? -1 : 1) * Math.pow(Math.abs(z), exponent);
      }
      var radius = 1 + track.wave * Math.cos(track.lobes * angle + track.phase);
      points.push({
        x: track.radiusX * x * radius,
        z: track.radiusZ * z * radius
      });
    }
    return points;
  }

  var catalog = {
    tracks: tracks,
    getTrack: getTrack,
    createRoutePoints: createRoutePoints
  };
  bkcore.hexgl.TrackCatalog = catalog;
  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;
})();
