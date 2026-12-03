// Neon Coast GP — track definitions. Each track is a closed loop of control points
// (x = east, z = south, y = elevation) fed to a Catmull-Rom spline; the builder turns
// it into a drivable ribbon with curbs, walls and scenery. No track copies a real circuit.
export const TRACKS = [
  {
    id: 'neon-coast',
    name: 'NEON COAST',
    subtitle: 'Night street circuit · harbour lights',
    laps: 3,
    width: 15,
    timeOfDay: 'night',
    skyTop: 0x060a1e, skyBottom: 0x27336b, fogColor: 0x0a1026, fogDensity: 0.0016,
    sunColor: 0xaebfff, sunIntensity: 1.0, ambient: 0x4a5a94, ambientIntensity: 1.5,
    groundColor: 0x0d1420, seaColor: 0x06182e,
    weatherPool: ['clear', 'clear', 'rain', 'fog'],
    grip: 1.0, description: '1.7 km · 14 corners · night rain possible',
    // A coastal loop: long harbour straight, tight marina hairpins, sweeping cliff sweepers.
    points: [
      [0, 0, 0], [120, -8, 0], [235, -30, 2], [310, -95, 6], [330, -190, 10],
      [290, -285, 8], [210, -330, 4], [120, -300, 0], [60, -215, 2], [95, -130, 6],
      [180, -105, 12], [260, -140, 16], [300, -210, 12], [250, -260, 6], [150, -250, 2],
      [70, -180, 0], [30, -90, 0],
    ],
    scenery: 'city',
    pitAt: 0.02,
  },
  {
    id: 'cinder-pass',
    name: 'CINDER PASS',
    subtitle: 'Sunset canyon · dust and elevation',
    laps: 3,
    width: 14,
    timeOfDay: 'sunset',
    skyTop: 0x3a1c58, skyBottom: 0xff9440, fogColor: 0x6b3d26, fogDensity: 0.0011,
    sunColor: 0xffc07a, sunIntensity: 2.3, ambient: 0x9a6242, ambientIntensity: 1.15,
    groundColor: 0x3a2418, seaColor: 0x2a160e,
    weatherPool: ['clear', 'clear', 'clear', 'fog'],
    grip: 0.97, description: '1.5 km · 12 corners · big climbs',
    // A canyon climb: steep uphill esses, a diving hairpin, a fast downhill kink.
    points: [
      [0, 0, 0], [110, 20, 6], [190, 90, 18], [210, 190, 30], [150, 270, 38],
      [50, 300, 34], [-40, 250, 22], [-90, 150, 12], [-60, 60, 6], [-120, -20, 10],
      [-160, -110, 22], [-110, -190, 30], [-20, -180, 18], [40, -100, 6],
    ],
    scenery: 'canyon',
    pitAt: 0.02,
  },
  {
    id: 'glacier-rush',
    name: 'GLACIER RUSH',
    subtitle: 'Daylight snow run · low grip, high speed',
    laps: 3,
    width: 16,
    timeOfDay: 'day',
    skyTop: 0x6fa8d8, skyBottom: 0xdfeefc, fogColor: 0xbdd5ea, fogDensity: 0.0013,
    sunColor: 0xfff2d0, sunIntensity: 1.9, ambient: 0x9db8d6, ambientIntensity: 0.85,
    groundColor: 0xe8eef4, seaColor: 0x9fc4e0,
    weatherPool: ['clear', 'clear', 'snow', 'fog'],
    grip: 0.88, description: '2.1 km · 11 corners · slippery snow',
    // A fast snow loop: long frozen-lake straight, banked sweepers, one ice hairpin.
    points: [
      [0, 0, 0], [150, -10, 0], [280, -60, 3], [350, -160, 6], [320, -280, 4],
      [220, -350, 0], [90, -330, -2], [-20, -260, 0], [-60, -150, 3], [-20, -60, 2],
      [60, -120, 5], [140, -180, 8], [220, -230, 5], [280, -300, 2], [180, -330, 0],
      [60, -300, -1], [-10, -200, 0],
    ],
    scenery: 'snow',
    pitAt: 0.02,
  },
];

// Championship points: 1st..8th.
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

// Seven rivals, each a different driver: top speed, cornering skill, aggression
// (how hard they fight / block), consistency (how often they make mistakes) and
// a racing-line offset so the field spreads across the road.
export const RIVALS = [
  { name: 'ROOK TANAKA', short: 'ROOK', color: 0xff2d55, style: 'gt', top: 1.00, skill: 0.97, aggro: 0.95, consist: 0.96, lane: 0.25 },
  { name: 'MIRA VALE', short: 'MIRA', color: 0x22d3ee, style: 'open', top: 0.99, skill: 0.98, aggro: 0.45, consist: 0.99, lane: -0.3 },
  { name: 'DANTE KROSS', short: 'DANTE', color: 0xf59e0b, style: 'gt', top: 0.98, skill: 0.93, aggro: 0.85, consist: 0.90, lane: 0.45 },
  { name: 'SABLE ORTIZ', short: 'SABLE', color: 0xa78bfa, style: 'tour', top: 0.97, skill: 0.94, aggro: 0.65, consist: 0.95, lane: -0.5 },
  { name: 'JUNO PARK', short: 'JUNO', color: 0x34d399, style: 'open', top: 0.96, skill: 0.90, aggro: 0.55, consist: 0.92, lane: 0.15 },
  { name: 'IVAN KOVAC', short: 'IVAN', color: 0xe5e7eb, style: 'tour', top: 0.95, skill: 0.88, aggro: 0.75, consist: 0.86, lane: -0.15 },
  { name: 'PIPER SOL', short: 'PIPER', color: 0xf472b6, style: 'gt', top: 0.94, skill: 0.86, aggro: 0.35, consist: 0.97, lane: 0.55 },
];

export const PLAYER = {
  name: 'YOU', short: 'YOU', color: 0xffd75e, style: 'gt',
};

export const TYRES = {
  soft:   { label: 'SOFT',   grip: 1.06, wearRate: 1.9, color: '#ef4444' },
  medium: { label: 'MEDIUM', grip: 1.0,  wearRate: 1.0, color: '#fbbf24' },
  hard:   { label: 'HARD',   grip: 0.95, wearRate: 0.45, color: '#e5e7eb' },
};

export const DIFFICULTY = {
  rookie: { label: 'ROOKIE', rivalTop: 0.90, rubber: 0.10, playerTop: 1.04 },
  pro:    { label: 'PRO',    rivalTop: 0.97, rubber: 0.22, playerTop: 1.0 },
  apex:   { label: 'APEX',   rivalTop: 1.03, rubber: 0.30, playerTop: 0.98 },
};
