// Neon Coast GP — car factory. Three low-poly body styles (GT, open-wheel, touring),
// each in its own colour, with spinning wheels, a rear wing, headlights and brake
// lights that actually light up. Silhouettes differ so rivals read apart at a glance.
import * as THREE from 'three';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function numberPlateTexture(num, bg) {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#fff'; g.font = '900 64px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(num), w / 2, h / 2 + 2);
  });
}

function paintMaterial(color, metalness = 0.55, roughness = 0.32) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function buildWheel(r) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.34, 18),
    new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.95 }),
  );
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.36, 10),
    new THREE.MeshStandardMaterial({ color: 0xd7dce6, metalness: 0.9, roughness: 0.25 }),
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  return g;
}

// style: 'gt' | 'open' | 'tour'. Returns { group, wheels, brakeLights, headlight, bodyMat }
export function buildCar(colorHex, style, number, opts = {}) {
  const car = new THREE.Group();
  car.name = `car-${number}`;
  const paint = paintMaterial(colorHex);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.35, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1a2e, roughness: 0.08, metalness: 0.9 });
  const accent = paintMaterial(0x11131a, 0.7, 0.4);
  const wheels = [];
  const wheelR = style === 'open' ? 0.42 : 0.38;

  function addWheel(x, z) {
    const w = buildWheel(wheelR);
    w.position.set(x, wheelR, z);
    car.add(w);
    wheels.push(w);
    return w;
  }

  if (style === 'open') {
    // Open-wheel single seater: slim nose, exposed wheels, big rear wing.
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 2.4), paint);
    nose.position.set(0, 0.42, 0.9); car.add(nose);
    const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.7), paint);
    noseTip.position.set(0, 0.36, 2.15); car.add(noseTip);
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 1.9), paint);
    tub.position.set(0, 0.55, -0.35); car.add(tub);
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 1.0), glass);
    cockpit.position.set(0, 0.86, -0.45); car.add(cockpit);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 16, Math.PI), dark);
    halo.position.set(0, 0.98, -0.05); halo.rotation.x = 0; halo.rotation.z = Math.PI;
    car.add(halo);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.5), accent);
    wing.position.set(0, 1.02, -1.75); car.add(wing);
    for (const sx of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.55), paint);
      end.position.set(sx * 0.85, 0.82, -1.75); car.add(end);
    }
    const frontWing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.42), accent);
    frontWing.position.set(0, 0.3, 2.35); car.add(frontWing);
    addWheel(-0.82, 1.35); addWheel(0.82, 1.35); addWheel(-0.82, -1.35); addWheel(0.82, -1.35);
  } else if (style === 'tour') {
    // Touring car: tall cabin, boxy, big roof — reads chunky next to the GTs.
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.3), paint);
    body.position.set(0, 0.62, 0); car.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.62, 2.3), glass);
    cabin.position.set(0, 1.18, -0.2); car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 2.35), paint);
    roof.position.set(0, 1.52, -0.2); car.add(roof);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.45), accent);
    wing.position.set(0, 1.28, -2.1); car.add(wing);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.3, 0.4), accent);
    bumper.position.set(0, 0.4, 2.2); car.add(bumper);
    addWheel(-0.95, 1.45); addWheel(0.95, 1.45); addWheel(-0.95, -1.45); addWheel(0.95, -1.45);
  } else {
    // GT: low wide wedge, long bonnet, sculpted rear wing.
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.5, 4.5), paint);
    lower.position.set(0, 0.5, 0); car.add(lower);
    const bonnet = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 1.7), paint);
    bonnet.position.set(0, 0.82, 1.25); bonnet.rotation.x = -0.06; car.add(bonnet);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.5, 1.9), glass);
    cabin.position.set(0, 0.95, -0.45); car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.7), paint);
    roof.position.set(0, 1.22, -0.45); car.add(roof);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.07, 0.5), accent);
    wing.position.set(0, 1.12, -2.2); car.add(wing);
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.3), accent);
      strut.position.set(sx * 0.7, 0.9, -2.2); car.add(strut);
    }
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 0.5), accent);
    splitter.position.set(0, 0.26, 2.35); car.add(splitter);
    addWheel(-0.98, 1.5); addWheel(0.98, 1.5); addWheel(-0.98, -1.5); addWheel(0.98, -1.5);
  }

  // Racing stripe down the middle (a thin bright box on the body).
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, style === 'open' ? 3.6 : 4.4),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  stripe.position.set(0, style === 'open' ? 0.66 : 0.82, 0.15);
  car.add(stripe);

  // Number roundels on the doors / sides.
  const plateTex = numberPlateTexture(number, '#10131c');
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  for (const sx of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), plateMat);
    plate.position.set(sx * (style === 'open' ? 0.54 : 0.99), style === 'open' ? 0.62 : 0.66, -0.3);
    plate.rotation.y = sx * Math.PI / 2;
    car.add(plate);
  }

  // Headlights (front) and brake lights (rear) — brake lights flare on braking.
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x550000 });
  const brakeLights = [];
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.06), headMat);
    hl.position.set(sx * 0.62, 0.55, style === 'open' ? 2.52 : 2.28);
    car.add(hl);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.06), brakeMat.clone());
    bl.position.set(sx * 0.6, 0.62, style === 'open' ? -1.86 : -2.28);
    car.add(bl);
    brakeLights.push(bl);
  }

  // Real light only for the player (perf): a spotlight cone ahead at night.
  let headlight = null;
  if (opts.headlight) {
    headlight = new THREE.SpotLight(0xffe9b0, 0, 55, 0.62, 0.5, 1.2);
    headlight.position.set(0, 0.8, 2.2);
    const target = new THREE.Object3D();
    target.position.set(0, 0, 22);
    car.add(target);
    headlight.target = target;
    car.add(headlight);
  }

  car.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return { group: car, wheels, brakeLights, headlight, paint };
}
