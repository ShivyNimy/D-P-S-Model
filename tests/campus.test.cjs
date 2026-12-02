const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const three = require('../vendor/three.min.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Exercise the actual scene-building and control code without requiring a GPU.
// The vendored Three.js classes are real; only the DOM and renderer are mocked.
function createCampus({ loadThree = true, touch = false, instancing = true, storage, inspect = false } = {}) {
  const labels = [];
  const scripts = [];
  let frame;
  let now = 0;
  let scene;
  let camera;
  let renderer;
  let renderCount = 0;
  let document;

  class Element {
    constructor() {
      this.style = {};
      this.dataset = {};
      this.children = [];
      this.listeners = {};
      this.attributes = {};
      const classes = new Set();
      this.classList = {
        contains: name => classes.has(name),
        toggle: (name, force) => {
          const enabled = force === undefined ? !classes.has(name) : force;
          if (enabled) classes.add(name);
          else classes.delete(name);
          return enabled;
        },
      };
    }
    appendChild(child) { this.children.push(child); return child; }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 120, height: 120 }; }
    setPointerCapture() {}
    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
    dispatch(type, event = {}) {
      for (const listener of this.listeners[type] || []) listener.call(this, event);
    }
    getContext() {
      return {
        fillRect() {}, fillText(text) { labels.push(text); }, beginPath() {}, arc() {},
        fill() {}, moveTo() {}, lineTo() {}, stroke() {},
      };
    }
    requestPointerLock() { document.pointerLockElement = this; }
  }

  const elements = Object.fromEntries(
    ['err', 'load', 'go', 'cv', 'loc', 'rn', 'rd', 'ri', 'mmc', 'discovered', 'progress', 'room-kicker', 'lockhint', 'stick', 'knob', 'touch-run', 'touch-jump', 'touch-use', 'interaction', 'interaction-text', 'toast', 'quality'].map(id => [id, new Element()])
  );
  elements.err.style.display = 'none';
  const buttons = [2, 1, 0, -1].map(floor => {
    const button = new Element();
    button.dataset.f = String(floor);
    button.classList.toggle('on', floor === 0);
    return button;
  });
  document = new Element();
  document.pointerLockElement = null;
  document.getElementById = id => elements[id];
  document.querySelectorAll = selector => selector === '.fb' ? buttons : [];
  document.createElement = () => new Element();
  document.head = { appendChild: element => scripts.push(element) };

  class Renderer {
    constructor() {
      renderer = this;this.domElement = new Element();this.shadowMap = {};
      this.capabilities = { isWebGL2: instancing };this.extensions = { get: () => null };
    }
    setPixelRatio(value) { this.pixelRatio = value; }
    setSize() {}
    setClearColor() {}
    render(nextScene, nextCamera) { scene = nextScene; camera = nextCamera; renderCount++; }
  }

  const context = vm.createContext({
    THREE: { ...three, WebGLRenderer: Renderer },
    document,
    performance: { now: () => now },
    innerWidth: 1024,
    innerHeight: 768,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: touch }),
    localStorage: storage,
    addEventListener() {},
    requestAnimationFrame: callback => { frame = callback; },
    setTimeout: () => 1,
    clearTimeout() {},
  });
  context.window = context;
  // Some safety tests inject obstacles and position the player precisely. This
  // instrumentation exists only in the VM, not in the shipped browser game.
  const source = inspect ? script.replace('build();buildFloorSurfaces();',
    'build();window.__testWorld={pos,walls,solidFurniture,floors,chairs,doors,drawers,npcs,lift,interactables,collides,floorAt,findInteraction,doorSegment,doorHitsSolid,seatBounds,motionObstructed,canReachSeat};buildFloorSurfaces();') : script;
  if (inspect) assert.notEqual(source, script, 'test instrumentation point must exist');
  vm.runInContext(source, context, { filename: 'index.html' });
  if (loadThree) scripts[0].onload();

  return {
    context, document, elements, buttons, labels, scripts,
    get world() { return context.__testWorld; },
    get scene() { return scene; },
    get camera() { return camera; },
    get renderer() { return renderer; },
    get player() { return scene?.getObjectByName('player-avatar'); },
    get renderCount() { return renderCount; },
    step(milliseconds = 16) {
      assert.ok(frame, 'an animation frame should be scheduled');
      now += milliseconds;
      const callback = frame;
      frame = undefined;
      callback();
    },
  };
}

function closeTo(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be near ${expected}`);
}
function walkFor(campus, code, frames) {
  campus.document.dispatch('keydown', { code });
  for (let i = 0; i < frames; i++) campus.step();
  campus.document.dispatch('keyup', { code });
}
function press(campus, code) {
  campus.document.dispatch('keydown', { code });campus.document.dispatch('keyup', { code });
}
function waitFrames(campus, frames) { for (let i = 0; i < frames; i++) campus.step(); }

test('the entire campus builds, including correctly placed room ceilings', () => {
  const campus = createCampus();
  assert.equal(campus.elements.err.style.display, 'none', campus.elements.err.textContent);
  assert.equal(campus.elements.cv.children.length, 1);
  assert.ok(campus.renderCount > 0, 'the scene should reach its first render');
  for (const label of ['Storage', 'Nursery-A', 'Library', 'Cafeteria']) {
    assert.ok(campus.labels.includes(label), `${label} should be built`);
  }

  const planeAt = (x, y, z) => {
    for (const object of campus.scene.children) {
      if (object.geometry?.type !== 'PlaneGeometry') continue;
      if (!object.isInstancedMesh) {
        if (object.position.distanceTo(new three.Vector3(x, y, z)) < 1e-5) return object;
        continue;
      }
      const matrix = new three.Matrix4(), position = new three.Vector3(), rotation = new three.Quaternion(), scale = new three.Vector3();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);matrix.decompose(position, rotation, scale);
        if (position.distanceTo(new three.Vector3(x, y, z)) < 1e-5) return { rotation: new three.Euler().setFromQuaternion(rotation) };
      }
    }
    return null;
  };
  for (const [x, y, z] of [[-19, -0.03, -1], [-19, 3.97, -3.5], [-19, 7.97, -3.5]]) {
    const ceiling = planeAt(x, y, z);
    assert.ok(ceiling, `room ceiling should be at ${x}, ${y}, ${z}`);
    closeTo(ceiling.rotation.x, Math.PI / 2);
  }
  const plaza = campus.scene.children.find(object => object.geometry?.type === 'CircleGeometry' && object.position.z === 60);
  assert.ok(plaza, 'fountain plaza should exist');
  closeTo(plaza.rotation.x, -Math.PI / 2);
});

test('the main facade has the reference-inspired roofline, piers and window rows', () => {
  const campus = createCampus({ instancing: false });
  assert.ok(campus.scene.getObjectByName('main-school-sign'));
  assert.ok(campus.labels.includes('DELHI PUBLIC SCHOOL FIROZABAD'));
  const roof = campus.scene.getObjectByName('main-building-roof');
  assert.ok(roof && roof.scale.x > 56 && roof.position.y > 12);
  assert.equal(campus.scene.children.filter(object => object.name === 'main-building-pier').length, 9);
  const frontWindows = campus.scene.children.filter(object => object.name === 'campus-window' && Math.abs(object.position.z - 24.3) < .001);
  assert.equal(frontWindows.filter(object => object.position.y === 2).length, 12);
  assert.equal(frontWindows.filter(object => object.position.y === 6).length, 17);
  assert.equal(frontWindows.filter(object => object.position.y === 10).length, 17);
  for (const stage of campus.scene.children.filter(object => object.material?.color?.getHex() === 0x8b4513)) {
    assert.ok(stage.position.z + stage.scale.z / 2 < 24, 'interior stages should not stick through the facade');
  }
});

test('room and outdoor floor finishes never overlap at the same height', () => {
  const samples = [
    // Room floors used to overlap the larger corridor slab on all three levels.
    ['ground-floor classroom', -15.11, 11.27, 0, 0xd2b48c],
    ['first-floor laboratory', 15.1, 11.27, 4, 0xd2b48c],
    ['second-floor dance room', 14.37, 2.83, 8, 0xdeb887],
    ['basement storage', -14.1, -3.43, -4, 0x555555],
    ['basement hall', 1.23, 10.42, -4, 0x555555],
    ['pre-primary activity room', -62.1, 24.3, 0, 0xd2b48c],
    ['pre-primary classroom', -47.17, 24.31, 0, 0xd2b48c],
    ['first-floor corridor', 0.23, 15.2, 4, 0xe8dcc8],
    ['overlapping sports fields', 60.7, -90.3, 0, 0x8bc34a],
    ['football field', 40.4, -90.3, 0, 0x4caf50],
    ['plaza and footpath', 0.73, 50.4, 0, 0xc9a96a],
    ['approach to plaza', 0.73, 45.3, 0, 0xd4c4a8],
    ['left edge of path junction', -2.4, 48.25, 0, 0xd4c4a8],
    ['left edge of plaza junction', -2.4, 48.4, 0, 0xc9a96a],
    ['right edge of path junction', 2.4, 48.25, 0, 0xd4c4a8],
    ['right edge of plaza junction', 2.4, 48.4, 0, 0xc9a96a],
  ];
  for (let floor = 0; floor < 3; floor++) {
    for (let row = 0; row < 6; row++) {
      const z = -3.37 + row * 5;
      samples.push([`floor ${floor} west room ${row}`, -14.43, z, floor * 4, 0xd2b48c]);
      const eastColor = floor === 2 && row === 0 ? 0xc8b898 : floor === 2 && row === 1 ? 0xdeb887 : 0xd2b48c;
      samples.push([`floor ${floor} east room ${row}`, 14.37, z, floor * 4, eastColor]);
      const corridorColor = floor === 0 && z > 20 ? 0xd4c4a8 : 0xe8dcc8;
      samples.push([`floor ${floor} corridor ${row}`, 0.23, z, floor * 4, corridorColor]);
    }
  }
  for (const instancing of [false, true]) {
    const campus = createCampus({ instancing });campus.scene.updateMatrixWorld(true);
    const surfaces = campus.scene.children.filter(object => ['PlaneGeometry', 'ShapeGeometry', 'CircleGeometry'].includes(object.geometry?.type));
    for (const [label, x, z, y, color] of samples) {
      const ray = new three.Raycaster(new three.Vector3(x, y + 0.15, z), new three.Vector3(0, -1, 0), 0, 0.2);
      const unique = new Map();
      for (const hit of ray.intersectObjects(surfaces)) {
        const key = `${hit.object.id}:${hit.instanceId ?? ''}`;
        unique.set(key, hit);
      }
      const hits = [...unique.values()].sort((a, b) => b.point.y - a.point.y);
      assert.ok(hits.length, `${label} should have a visible floor`);
      assert.equal(hits[0].object.material.color.getHex(), color, `${label} should retain its intended finish`);
      for (let i = 1; i < hits.length; i++) {
        assert.ok(Math.abs(hits[i - 1].point.y - hits[i].point.y) > 1e-5,
          `${label} has coplanar surfaces with colors ${hits[i - 1].object.material.color.getHexString()} and ${hits[i].object.material.color.getHexString()} (instancing=${instancing})`);
      }
    }
  }
});

test('no visible floor patches share the same area and height', () => {
  const campus = createCampus({ instancing: false });campus.scene.updateMatrixWorld(true);
  const levels = [-3.99, 0, 0.01, 0.02, 0.03, 4.01, 8.01];
  const patches = campus.scene.children.flatMap(object => {
    if (!['PlaneGeometry', 'ShapeGeometry', 'CircleGeometry'].includes(object.geometry?.type)) return [];
    const normal = new three.Vector3(0, 0, 1).transformDirection(object.matrixWorld);
    if (normal.y < 0.9999) return [];
    object.geometry.computeBoundingBox();
    const bounds = object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld);
    if (!levels.some(y => Math.abs(bounds.min.y - y) < 1e-5)) return [];
    return [{ object, bounds }];
  });
  for (let i = 0; i < patches.length; i++) {
    for (let j = i + 1; j < patches.length; j++) {
      const a = patches[i], b = patches[j];
      if (Math.abs(a.bounds.min.y - b.bounds.min.y) > 1e-5) continue;
      const x1 = Math.max(a.bounds.min.x, b.bounds.min.x), x2 = Math.min(a.bounds.max.x, b.bounds.max.x);
      const z1 = Math.max(a.bounds.min.z, b.bounds.min.z), z2 = Math.min(a.bounds.max.z, b.bounds.max.z);
      if (x2 - x1 < 0.001 || z2 - z1 < 0.001) continue;
      // A circular or cut-out shape can have overlapping bounding boxes without
      // overlapping geometry, so raycast several points in their intersection.
      for (const fx of [0.17, 0.43, 0.73]) for (const fz of [0.19, 0.47, 0.79]) {
        const ray = new three.Raycaster(new three.Vector3(x1 + (x2 - x1) * fx, a.bounds.min.y + 0.1, z1 + (z2 - z1) * fz), new three.Vector3(0, -1, 0), 0, 0.2);
        assert.ok(!ray.intersectObject(a.object).length || !ray.intersectObject(b.object).length,
          `coplanar floor surfaces overlap at level ${a.bounds.min.y}`);
      }
    }
  }
});

test('stairs have matching openings in floors and ceilings', () => {
  for (const instancing of [false, true]) {
    const campus = createCampus({ instancing });campus.scene.updateMatrixWorld(true);
    const hit = (mesh, x, z, y, dy) => new three.Raycaster(new three.Vector3(x, y, z), new three.Vector3(0, dy, 0)).intersectObject(mesh).length;
    const floorHit = (x, z, y) => {
      const ray = new three.Raycaster(new three.Vector3(x, y + 0.2, z), new three.Vector3(0, -1, 0), 0, 0.3);
      return ray.intersectObjects(campus.scene.children, true).some(item => Math.abs(item.point.y - (y + 0.01)) < 1e-5);
    };
    for (const [y, x, z] of [[0, -6, 15.2], [4, 5, 11], [8, 5, 11]]) {
      const ceiling = campus.scene.children.find(item => item.geometry?.type === 'ShapeGeometry' && Math.abs(item.position.y - (y - 0.02)) < 1e-6);
      assert.ok(ceiling, `ceiling below level ${y} should have a stair cutout`);
      assert.equal(floorHit(x, z, y), false, `stairs should not be covered by the floor at ${y}`);
      assert.equal(hit(ceiling, x, z, y - 0.2, 1), 0, `stairs should not be covered by the ceiling at ${y}`);
      assert.equal(floorHit(0, 15, y), true, `the rest of the floor remains solid at ${y}`);
      assert.ok(hit(ceiling, 0, 15, y - 0.2, 1) > 0, `the rest of the ceiling remains solid at ${y}`);
    }
    const ground = campus.scene.children.find(item => item.geometry?.type === 'ShapeGeometry' && Math.abs(item.position.y) < 1e-6 && item.material.color.getHex() === 0x7cb342);
    assert.ok(ground);
    assert.equal(hit(ground, -6, 15.2, 0.2, -1), 0, 'ground below the entrance should leave the basement stairs open');
  }
});

test('the elevator shaft remains open through every floor and ceiling', () => {
  for (const instancing of [false, true]) {
    const campus = createCampus({ instancing, inspect: true });
    campus.world.lift.car.position.y = -2;campus.step();campus.scene.updateMatrixWorld(true);
    for (const y of [-4, 0, 4, 8]) {
      for (const z of [-6.4, -5.4]) {
        const floorRay = new three.Raycaster(new three.Vector3(-3.6, y + .18, z), new three.Vector3(0, -1, 0), 0, .3);
        const floorHits = floorRay.intersectObjects(campus.scene.children, true).filter(hit => Math.abs(hit.point.y - (y + .01)) < .004);
        assert.equal(floorHits.length, 0, `shaft should be clear of floor geometry at level ${y}, z=${z}`);
        if (y > -4) {
          const ceilingRay = new three.Raycaster(new three.Vector3(-3.6, y - .15, z), new three.Vector3(0, 1, 0), 0, .2);
          const ceilingHits = ceilingRay.intersectObjects(campus.scene.children, true).filter(hit => Math.abs(hit.point.y - (y - .02)) < .025);
          assert.equal(ceilingHits.length, 0, `shaft should be clear of ceiling geometry below level ${y}, z=${z}`);
        }
      }
    }
  }
});

test('open doorways do not obscure the third-person camera', () => {
  const campus = createCampus();campus.scene.updateMatrixWorld(true);
  const openings = [
    [[6.6, 5.25, 11.5], [1, 0, 0]],     // east-side room
    [[-8.5, 1.25, 11.5], [-1, 0, 0]],   // west-side room
    [[-55, 1.25, 39], [0, 0, -1]],     // pre-primary entrance
    [[58, 1.25, 44], [0, 0, -1]],      // auditorium entrance
  ];
  for (const [origin, direction] of openings) {
    const ray = new three.Raycaster(new three.Vector3(...origin), new three.Vector3(...direction), 0.01, 3);
    assert.equal(ray.intersectObjects(campus.scene.children, true).length, 0, `doorway at ${origin} should be clear`);
  }
});

test('static geometry is batched where available, with a WebGL1 fallback', () => {
  const batched = createCampus();
  let instances = 0;
  batched.scene.traverse(item => { if (item.isInstancedMesh) instances += item.count; });
  assert.ok(instances > 500, `expected many batched boxes, got ${instances}`);
  const fallback = createCampus({ instancing: false });
  assert.equal(fallback.elements.err.style.display, 'none', fallback.elements.err.textContent);
  assert.ok(fallback.renderCount > 0);
  fallback.scene.traverse(item => assert.notEqual(item.isInstancedMesh, true));
});

test('instanced moving geometry follows doors without re-uploading unchanged frames', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const door = campus.scene.getObjectByName('door-KG-A'),panel = door.getObjectByName('door-panel');
  const batch = campus.scene.children.find(item => item.name === 'campus-moving-batch' && item.material === panel.material);
  assert.ok(batch && !panel.visible, 'the door panel should be drawn by its instanced batch');
  const matchesPanel = () => {
    const matrix = new three.Matrix4();
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, matrix);
      if (matrix.elements.every((value, n) => Math.abs(value - panel.matrixWorld.elements[n]) < 1e-5)) return true;
    }
    return false;
  };
  campus.world.pos.set(-8.5, 1.7, 11.5);waitFrames(campus, 120);
  assert.ok(matchesPanel());const version = batch.instanceMatrix.version;waitFrames(campus, 30);
  assert.equal(batch.instanceMatrix.version, version, 'idle batches should not be uploaded again');
  press(campus, 'KeyE');waitFrames(campus, 80);
  assert.ok(batch.instanceMatrix.version > version);assert.ok(matchesPanel(), 'the visible batch must match the animated door');
});

test('the student avatar and follow camera are visible from the start', () => {
  const campus = createCampus();
  assert.ok(campus.player, 'the scene should contain a student avatar');
  assert.ok(campus.player.getObjectByName('backpack'));
  assert.ok(campus.player.getObjectByName('head'));
  assert.equal(campus.player.visible, true);
  closeTo(campus.player.position.y, 0);
  const target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  assert.ok(campus.camera.position.distanceTo(target) > 5, 'camera should follow from behind');
  const direction = campus.camera.getWorldDirection(new three.Vector3());
  assert.ok(direction.dot(target.sub(campus.camera.position).normalize()) > 0.999, 'camera should look at the player');
  assert.equal(campus.elements.discovered.textContent, '0 / 41');
});

test('mouse orbit, camera-relative movement, animation and jumping work', () => {
  const campus = createCampus();
  campus.context.begin();
  assert.equal(campus.elements.go.style.display, 'none');
  assert.equal(campus.document.pointerLockElement, campus.elements.cv.children[0]);

  const originalCamera = campus.camera.position.clone();
  campus.document.dispatch('mousemove', { movementX: -500, movementY: -350 });
  campus.document.dispatch('pointerlockchange');
  campus.document.dispatch('mousemove', { movementX: -500, movementY: -350 });
  campus.step();
  assert.ok(campus.camera.position.distanceTo(originalCamera) < 1e-6, 'cursor warp must not turn the camera');
  campus.document.dispatch('mousemove', { movementX: 200, movementY: 0 });
  for (let i = 0; i < 45; i++) campus.step(); // allow the smoothed orbit to settle
  const forward = campus.camera.getWorldDirection(new three.Vector3()).setY(0).normalize();
  const beforeForward = campus.player.position.clone();
  campus.document.dispatch('keydown', { code: 'KeyW' });
  let largestLegSwing = 0;
  for (let i = 0; i < 30; i++) {
    campus.step();largestLegSwing = Math.max(largestLegSwing, Math.abs(campus.player.getObjectByName('left-leg').rotation.x));
  }
  campus.document.dispatch('keyup', { code: 'KeyW' });
  const deltaForward = campus.player.position.clone().sub(beforeForward);
  assert.ok(deltaForward.x * forward.x + deltaForward.z * forward.z > 2, 'W should move in the viewing direction');
  closeTo(deltaForward.x * -forward.z + deltaForward.z * forward.x, 0, 0.001);
  assert.ok(largestLegSwing > 0.05, 'legs should animate while walking');

  const beforeRight = campus.player.position.clone();
  campus.document.dispatch('keydown', { code: 'KeyD' });
  for (let i = 0; i < 30; i++) campus.step();
  campus.document.dispatch('keyup', { code: 'KeyD' });
  const deltaRight = campus.player.position.clone().sub(beforeRight);
  assert.ok(deltaRight.x * -forward.z + deltaRight.z * forward.x > 2, 'D should move to the camera\'s right');
  closeTo(deltaRight.x * forward.x + deltaRight.z * forward.z, 0, 0.001);

  const groundHeight = campus.player.position.y;
  campus.document.dispatch('keydown', { code: 'Space' });
  campus.step();campus.step();
  campus.document.dispatch('keyup', { code: 'Space' });
  assert.ok(campus.player.position.y > groundHeight + 0.1, 'Space should jump');

  campus.document.pointerLockElement = null;
  campus.document.dispatch('pointerlockchange');
  campus.elements.cv.children[0].dispatch('click');
  assert.equal(campus.document.pointerLockElement, campus.elements.cv.children[0], 'clicking the canvas should reacquire pointer lock');
});

test('locomotion eases between idle, walking, turning, running, jumping and landing', () => {
  const campus = createCampus();campus.context.begin();waitFrames(campus, 10);
  assert.equal(campus.player.userData.animation, 'idle');
  const positions = [];
  campus.document.dispatch('keydown', { code: 'KeyW' });
  for (let i = 0; i < 20; i++) { campus.step();positions.push(campus.player.position.z); }
  assert.equal(campus.player.userData.animation, 'walk');
  assert.ok(positions[0] - positions[1] < positions[18] - positions[19], 'movement accelerates smoothly');
  campus.document.dispatch('keyup', { code: 'KeyW' });waitFrames(campus, 30);
  assert.equal(campus.player.userData.animation, 'idle');
  campus.document.dispatch('keydown', { code: 'ShiftLeft' });campus.document.dispatch('keydown', { code: 'KeyS' });
  campus.step();assert.equal(campus.player.userData.animation, 'turn');
  assert.ok(Math.abs(campus.player.rotation.y) > 0 && Math.abs(campus.player.rotation.y) < Math.PI, 'the character turns gradually');
  waitFrames(campus, 30);assert.equal(campus.player.userData.animation, 'run');
  campus.document.dispatch('keyup', { code: 'KeyS' });campus.document.dispatch('keyup', { code: 'ShiftLeft' });
  waitFrames(campus, 30);press(campus, 'Space');
  const states = new Set();let maxHeight = campus.player.position.y;
  for (let i = 0; i < 100; i++) { campus.step();states.add(campus.player.userData.animation);maxHeight = Math.max(maxHeight, campus.player.position.y); }
  for (const state of ['jump', 'fall', 'land', 'idle']) assert.ok(states.has(state), `expected ${state} animation`);
  assert.ok(maxHeight > 1);closeTo(campus.player.position.y, 0, .02);
});

test('camera zoom is bounded and holding jump does not auto-bounce', () => {
  const campus = createCampus();campus.context.begin();campus.step();
  const canvas = campus.elements.cv.children[0];let prevented = false;
  canvas.dispatch('wheel', { deltaY: -10000, preventDefault() { prevented = true; } });campus.step();
  let target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  closeTo(campus.camera.position.distanceTo(target), 2.5);
  assert.equal(prevented, true);
  canvas.dispatch('wheel', { deltaY: 10000, preventDefault() {} });
  for (let i = 0; i < 90; i++) campus.step();
  target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  assert.ok(campus.camera.position.distanceTo(target) <= 10.01);
  assert.ok(campus.camera.position.distanceTo(target) > 9.9);
  campus.document.dispatch('keydown', { code: 'Space' });
  for (let i = 0; i < 200; i++) campus.step();
  closeTo(campus.player.position.y, 0);
});

test('diagonal movement is normalized and reset returns to the plaza', () => {
  const campus = createCampus();campus.context.begin();
  function walk(keys) {
    const start = campus.player.position.clone();
    for (const code of keys) campus.document.dispatch('keydown', { code });
    for (let i = 0; i < 30; i++) campus.step();
    for (const code of keys) campus.document.dispatch('keyup', { code });
    return campus.player.position.distanceTo(start);
  }
  const straight = walk(['KeyW']);
  campus.document.dispatch('keydown', { code: 'KeyR' });
  closeTo(campus.player.position.x, 0);closeTo(campus.player.position.z, 70);
  const diagonal = walk(['KeyW', 'KeyD']);
  closeTo(diagonal, straight);
});

test('each floor selector keeps the player and camera on the selected floor', () => {
  const campus = createCampus();campus.context.begin();
  campus.document.dispatch('pointerlockchange');
  campus.document.dispatch('mousemove', { movementX: 1, movementY: 0 }); // discard cursor warp
  campus.document.dispatch('mousemove', { movementX: 0, movementY: 250 }); // look down toward the ceiling
  for (const floor of [-1, 0, 1, 2, -1]) {
    const button = campus.buttons.find(item => +item.dataset.f === floor);
    button.dispatch('click');campus.step();campus.step();
    closeTo(campus.player.position.y, floor * 4);
    assert.ok(campus.camera.position.y < floor * 4 + 4, 'camera should not clip through the ceiling');
    assert.deepEqual(campus.buttons.filter(item => item.classList.contains('on')).map(item => +item.dataset.f), [floor]);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
  }
  campus.document.dispatch('keydown', { code: 'Digit2' });
  closeTo(campus.player.position.y, 8);
});

test('players can discover rooms on each above-ground floor', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  for (const [floor, room] of [[0, 'KG-A'], [1, 'Class V-A'], [2, 'Class XI-Sci']]) {
    campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');campus.step();
    walk('KeyW', 44);walk('KeyA', 150);
    assert.equal(campus.elements.loc.textContent, room, `floor ${floor} at ${campus.player.position.toArray()}`);
    assert.equal(campus.elements.rn.textContent, room);
    assert.equal(campus.elements.ri.style.display, 'block');
    closeTo(campus.player.position.y, floor * 4);
  }
  assert.equal(campus.elements.discovered.textContent, '3 / 41');
  walk('KeyD', 150);walk('KeyA', 150);
  assert.equal(campus.elements.discovered.textContent, '3 / 41', 'revisiting does not double-count');
});

test('all 41 rooms can be discovered in one visit', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  const plans = [
    [['Nursery-A', 'Nursery-B', 'Prep', 'KG-A', 'KG-B', 'Class I-A'], ['Physics Lab', 'Chemistry Lab', 'Biology Lab', 'Wellness Clinic', 'Admin Office', 'Principal']],
    [['Class II-A', 'Class III-A', 'Class IV-A', 'Class V-A', 'Class VI-A', 'Class VII-A'], ['Computer Lab', 'Maths Lab', 'AR/VR Lab', 'Robotics Lab', 'Staff Room', 'Conference']],
    [['Class VIII-A', 'Class IX-A', 'Class X-A', 'Class XI-Sci', 'Class XII-Sci', 'Class XII-Com'], ['Library', 'Dance Room', 'Music Room', 'Art Room', 'Sr Staff Room', 'AV Room']],
  ];
  for (let floor = 0; floor < plans.length; floor++) {
    for (let side = 0; side < 2; side++) {
      for (let row = 0; row < 6; row++) {
        campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');
        if (floor === 0 && side === 0 && row === 4) {
          // Approach KG-B around the basement stairwell.
          walk('KeyS', 44);walk('KeyA', 112);walk('KeyW', 25);walk('KeyA', 80);
        } else if (side === 1 && row === 3) {
          // Approach the room beside the main stairwell from its outer passage.
          walk('KeyD', 90);walk('KeyW', 44);walk('KeyD', 90);
        } else {
          const z = -3.5 + row * 5;
          walk(z < 15 ? 'KeyW' : 'KeyS', Math.round(Math.abs(15 - z) / 0.08));
          walk(side === 0 ? 'KeyA' : 'KeyD', 170);
        }
        assert.equal(campus.elements.loc.textContent, plans[floor][side][row], `floor ${floor}, row ${row} at ${campus.player.position.toArray()}`);
        closeTo(campus.player.position.y, floor * 4);
      }
    }
  }
  assert.equal(campus.elements.discovered.textContent, '36 / 41');
  campus.buttons.find(item => +item.dataset.f === -1).dispatch('click');
  assert.equal(campus.elements.loc.textContent, 'Multipurpose Hall');
  walk('KeyW', 87);walk('KeyA', 112);walk('KeyW', 113);walk('KeyA', 35);
  assert.equal(campus.elements.loc.textContent, 'Storage');
  walk('KeyD', 35);walk('KeyS', 175);walk('KeyA', 35);
  assert.equal(campus.elements.loc.textContent, 'Server Room');
  assert.equal(campus.elements.discovered.textContent, '39 / 41');
  campus.document.dispatch('keydown', { code: 'KeyR' });
  walk('KeyA', 688);walk('KeyW', 594);walk('KeyD', 100);
  assert.equal(campus.elements.loc.textContent, 'PP Classroom');
  walk('KeyA', 225);
  assert.equal(campus.elements.loc.textContent, 'PP Activity Room');
  assert.equal(campus.elements.discovered.textContent, '41 / 41');
});

test('the east-side rooms beside the stairs remain reachable on every floor', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  for (const [floor, room] of [[0, 'Wellness Clinic'], [1, 'Robotics Lab'], [2, 'Art Room']]) {
    campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');
    // Walk around the stair opening before approaching the door.
    walk('KeyD', 90);walk('KeyW', 44);walk('KeyD', 90);
    assert.equal(campus.elements.loc.textContent, room, `floor ${floor} at ${campus.player.position.toArray()}`);
    closeTo(campus.player.position.y, floor * 4);
  }
});

test('upper-floor corridors reach rooms at the north end', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  for (const [floor, left, right] of [[1, 'Class II-A', 'Computer Lab'], [2, 'Class VIII-A', 'Library']]) {
    campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');
    walk('KeyW', 231);walk('KeyA', 170);
    assert.equal(campus.elements.loc.textContent, left, `floor ${floor} at ${campus.player.position.toArray()}`);
    closeTo(campus.player.position.y, floor * 4);
    campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');
    walk('KeyW', 231);walk('KeyD', 170);
    assert.equal(campus.elements.loc.textContent, right, `floor ${floor} at ${campus.player.position.toArray()}`);
    closeTo(campus.player.position.y, floor * 4);
  }
});

test('both pre-primary rooms open onto their central corridor', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  walk('KeyA', 688);walk('KeyW', 594);walk('KeyD', 100);
  assert.equal(campus.elements.loc.textContent, 'PP Classroom', `at ${campus.player.position.toArray()}`);
  walk('KeyA', 225);
  assert.equal(campus.elements.loc.textContent, 'PP Activity Room', `at ${campus.player.position.toArray()}`);
  assert.equal(campus.elements.discovered.textContent, '2 / 41');
});

test('the camera keeps the student in view while crossing a doorway', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  campus.buttons.find(item => +item.dataset.f === 1).dispatch('click');
  walk('KeyD', 90);walk('KeyW', 42);walk('KeyD', 10);
  for (let i = 0; i < 20; i++) campus.step();
  closeTo(campus.player.position.x, 8, 0.05);
  const target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  assert.ok(campus.camera.position.distanceTo(target) > 1.7, 'camera should move to the side instead of into the doorway');
  assert.ok(campus.camera.position.x > target.x, 'camera should follow the student into the room');
  assert.equal(campus.player.visible, true);
  assert.ok(campus.player.getObjectByName('shirt').material.opacity > 0.8);
});

test('the camera finds an unobstructed view near a room wall', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walk('KeyW', 44);walk('KeyA', 150);walk('KeyW', 22);walk('KeyD', 15);
  assert.equal(campus.elements.loc.textContent, 'KG-A');
  campus.document.dispatch('pointerlockchange');
  campus.document.dispatch('mousemove', { movementX: 1, movementY: 0 });
  campus.document.dispatch('mousemove', { movementX: -Math.PI / (2 * .0025), movementY: 0 });
  for (let i = 0; i < 10; i++) campus.step();
  const target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  const toCamera = campus.camera.position.clone().sub(target), distance = toCamera.length();
  campus.scene.updateMatrixWorld(true);
  const ray = new three.Raycaster(target, toCamera.normalize(), 0.15, distance);
  const environment = campus.scene.children.filter(object => object !== campus.player);
  assert.equal(ray.intersectObjects(environment, true).length, 0, 'no wall should obscure the avatar');
  assert.equal(campus.player.visible, true);
  assert.ok(campus.player.getObjectByName('shirt').material.opacity > 0.8, 'the avatar stays visible when a side view is available');
  const staticBatch = campus.scene.children.find(item => item.isInstancedMesh);
  assert.equal(staticBatch.material.opacity, 1, 'camera adjustments must not fade campus materials');
});

test('the fountain blocks movement but the main entrance is accessible around it', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  walk('KeyW', 140);
  assert.ok(campus.player.position.z > 64, 'the fountain should be solid');
  walk('KeyD', 60);walk('KeyW', 430);walk('KeyA', 60);walk('KeyW', 100);
  assert.ok(campus.player.position.z < 24, `should enter the main building, at ${campus.player.position.toArray()}`);
  assert.equal(campus.elements.loc.textContent, 'Main Building');
});

test('the main stairs follow the visible steps up to the first floor', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walk('KeyW', 77);walk('KeyD', 62);walk('KeyS', 30);
  const target = campus.player.position.clone().add(new three.Vector3(0, 1.22, 0));
  assert.ok(campus.camera.position.y > target.y + 2, 'camera should raise above the steps');
  assert.ok(campus.camera.position.distanceTo(target) > 2, 'camera should retain a third-person view');
  assert.equal(campus.player.visible, true, 'the avatar remains visible on the stairs');
  walk('KeyS', 30);
  assert.ok(campus.player.position.y > 3.5, `should reach the first floor, at ${campus.player.position.toArray()}`);
  assert.equal(campus.buttons.find(item => +item.dataset.f === 1).classList.contains('on'), true);
  walk('KeyW', 65);
  assert.ok(campus.player.position.y < 0.5, `should descend to ground, at ${campus.player.position.toArray()}`);
});

test('the second flight connects the first and second floors', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  campus.buttons.find(item => +item.dataset.f === 1).dispatch('click');
  walk('KeyW', 77);walk('KeyD', 62);walk('KeyS', 60);
  assert.ok(campus.player.position.y > 7.5, `should reach the second floor, at ${campus.player.position.toArray()}`);
  walk('KeyW', 65);
  assert.ok(Math.abs(campus.player.position.y - 4) < 0.5, `should descend to the first floor, at ${campus.player.position.toArray()}`);
});

test('the basement stairs work in both directions', () => {
  const campus = createCampus();campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walk('KeyW', 25);walk('KeyA', 75);walk('KeyS', 55);
  assert.ok(campus.player.position.y < -3.5, `should descend to the basement, at ${campus.player.position.toArray()}`);
  walk('KeyW', 55);
  assert.ok(campus.player.position.y > -0.5, `should return to ground, at ${campus.player.position.toArray()}`);
});

test('players can discover all three basement rooms', () => {
  const campus = createCampus();campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === -1).dispatch('click');campus.step();
  assert.equal(campus.elements.loc.textContent, 'Multipurpose Hall');
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  walk('KeyW', 87);walk('KeyA', 112);walk('KeyW', 113);walk('KeyA', 35);
  assert.equal(campus.elements.loc.textContent, 'Storage', `at ${campus.player.position.toArray()}`);
  closeTo(campus.player.position.y, -4);
  walk('KeyD', 35);walk('KeyS', 175);walk('KeyA', 35);
  assert.equal(campus.elements.loc.textContent, 'Server Room', `at ${campus.player.position.toArray()}`);
  closeTo(campus.player.position.y, -4);
  assert.equal(campus.elements.discovered.textContent, '3 / 41');
});

test('touch joystick, drag-to-look and jump work without pointer lock', () => {
  const campus = createCampus({ touch: true });campus.context.begin();
  assert.equal(campus.document.pointerLockElement, null);
  const stick = campus.elements.stick;
  stick.dispatch('pointerdown', { pointerId: 1, clientX: 60, clientY: 20 });
  for (let i = 0; i < 30; i++) campus.step();
  stick.dispatch('pointerup', { pointerId: 1 });
  assert.ok(campus.player.position.z < 68, 'virtual stick should move forward');
  const before = campus.camera.getWorldDirection(new three.Vector3());
  const canvas = campus.elements.cv.children[0];
  canvas.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 200 });
  canvas.dispatch('pointermove', { pointerId: 2, clientX: 280, clientY: 200 });
  canvas.dispatch('pointerup', { pointerId: 2 });
  waitFrames(campus, 30); // camera orbit eases into the new direction
  const after = campus.camera.getWorldDirection(new three.Vector3());
  assert.ok(after.x > before.x + 0.1, 'dragging should orbit the camera');
  campus.elements['touch-jump'].dispatch('pointerdown', {});campus.step();campus.step();
  assert.ok(campus.player.position.y > 0.1, 'touch jump should lift the player');
});

test('every interactive fixture has a reachable, collision-free approach', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const world = campus.world,counts = {};
  for (const item of world.interactables) {
    counts[item.kind] = (counts[item.kind] || 0) + 1;
    const centers = [{ x: item.anchorX, z: item.anchorZ }];
    if (item.kind === 'door') {
      const segment = world.doorSegment(item, item.angle);
      centers.push({ x: (segment.x1 + segment.x2) / 2, z: (segment.z1 + segment.z2) / 2 },
        { x: segment.x2, z: segment.z2 });
    }
    let reachable = false;
    for (const center of centers) {
      for (const radius of [.45, .6, .8, 1, 1.2, 1.45, 1.7, 2]) {
        for (let i = 0; i < 32; i++) {
          const angle = i * Math.PI / 16, x = center.x + Math.cos(angle) * radius, z = center.z + Math.sin(angle) * radius;
          if (world.collides(x, z, item.y, item.y + 1.7) || Math.abs(world.floorAt(x, z, item.y) - item.y) > .25) continue;
          world.pos.set(x, item.y + 1.7, z);
          if (world.findInteraction() !== item) continue;
          if (item.kind === 'seat' && (world.motionObstructed(world.seatBounds(item, .22), item, null) || !world.canReachSeat(item))) continue;
          reachable = true;break;
        }
        if (reachable) break;
      }
      if (reachable) break;
    }
    assert.ok(reachable, `${item.kind} ${item.name} needs a clear and usable approach`);
  }
  assert.deepEqual(counts, { seat: 22, drawer: 21, door: 51, switch: 41, lift: 4, npc: 3 });
});

test('all doors and drawers have a clear range of motion in the built campus', () => {
  const campus = createCampus({ inspect: true }),world = campus.world;
  for (const door of world.doors) for (let step = 0; step <= 32; step++)
    assert.equal(world.doorHitsSolid(door, door.openAngle * step / 32), false, `${door.name} should clear nearby furniture and walls`);
  for (const drawer of world.drawers) {
    const extension = .38, bounds = { minX: drawer.x - .56, maxX: drawer.x + .56, minZ: drawer.z - .16 + extension,
      maxZ: drawer.z + .28 + extension, minY: drawer.y + .435, maxY: drawer.y + .705 };
    assert.equal(world.motionObstructed(bounds, null, drawer), false, `${drawer.name} drawer should have room to open`);
  }
});

test('solid classroom furniture blocks movement rather than being walked through', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  campus.world.pos.set(-22.4, 1.7, 10.3);campus.step();
  walkFor(campus, 'KeyD', 70);
  assert.ok(campus.player.position.x < -21.5, 'the classroom desk should block the student');
  assert.equal(campus.player.userData.animation, 'idle', 'walking into an obstacle must not play a walking animation');
  press(campus, 'Space');campus.document.dispatch('keydown', { code: 'KeyD' });
  for (let i = 0; i < 70 && campus.player.position.x < -21; i++) campus.step();
  campus.document.dispatch('keyup', { code: 'KeyD' });waitFrames(campus, 100);
  assert.ok(campus.player.position.x > -21.2 && campus.player.position.x < -19.6);
  closeTo(campus.player.position.y, .82, .03); // land on the desk, not inside it
});

test('the main gate can be operated from its visible leaves on either side', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const place = (x, z) => { campus.world.pos.set(x, 1.7, z);campus.step(); };
  const left = campus.scene.getObjectByName('door-Main gate left');
  const right = campus.scene.getObjectByName('door-Main gate right');
  place(-7.2, 109.5);
  assert.match(campus.elements['interaction-text'].textContent, /Close Main gate left/);
  press(campus, 'KeyE');waitFrames(campus, 100);closeTo(left.rotation.y, 0, 0.01);
  place(7.2, 109.5);
  assert.match(campus.elements['interaction-text'].textContent, /Close Main gate right/);
  press(campus, 'KeyE');waitFrames(campus, 100);closeTo(right.rotation.y, 0, 0.01);
  place(0, 112.8);walkFor(campus, 'KeyS', 50);
  assert.ok(campus.player.position.z < 113.55, 'closed gate leaves must meet and stop the player');
  place(-7.2, 113.3);
  assert.match(campus.elements['interaction-text'].textContent, /Open Main gate left/);
  press(campus, 'KeyE');waitFrames(campus, 100);assert.ok(left.rotation.y > 1.4);
  place(-3, 112);walkFor(campus, 'KeyS', 55);
  assert.ok(campus.player.position.z > 115, 'the open gate must let the player through');
  place(-4.7, 115);
  assert.match(campus.elements['interaction-text'].textContent, /Close Main gate left/);
  press(campus, 'KeyE');waitFrames(campus, 100);closeTo(left.rotation.y, 0, 0.01);
});

test('doors do not sweep through the player or a solid obstacle', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const gate = campus.scene.getObjectByName('door-Main gate left').userData.interactive;
  gate.angle = gate.target = 0;gate.root.rotation.y = 0;
  // The player's position lies between the start and end of a 50 ms gate
  // animation step, although neither endpoint of that step overlaps them.
  campus.world.pos.set(-0.58, 1.7, 112.99);campus.step();
  assert.match(campus.elements['interaction-text'].textContent, /Open Main gate left/);
  press(campus, 'KeyE');campus.step(50);
  assert.ok(gate.angle < 0.10, 'the swept gate must stop before hitting the player');
  campus.world.pos.set(-7.2, 1.7, 109.5);waitFrames(campus, 100);
  assert.ok(gate.angle > 1.4, 'the gate should resume after the player moves away');

  const door = campus.scene.getObjectByName('door-KG-A').userData.interactive;
  door.angle = door.target = 0;door.root.rotation.y = 0;
  campus.world.pos.set(-8.5, 1.7, 11.5);campus.step();
  const obstacle = { minX: -10.85, maxX: -10.55, minZ: 11.25, maxZ: 11.55, minY: 0, maxY: 2 };
  campus.world.walls.push(obstacle);
  assert.match(campus.elements['interaction-text'].textContent, /Open KG-A/);
  press(campus, 'KeyE');waitFrames(campus, 100);
  assert.ok(door.angle > -1, 'the door must stop before swinging into an obstacle');
  campus.world.walls.splice(campus.world.walls.indexOf(obstacle), 1);waitFrames(campus, 100);
  assert.ok(door.angle < -1.4, 'the door should finish opening when the obstruction is removed');
});

test('classroom doors animate, block when closed and reopen without trapping the player', () => {
  for (const instancing of [false, true]) {
    const campus = createCampus({ instancing });campus.context.begin();
    campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
    walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 106);
    const door = campus.scene.getObjectByName('door-KG-A');
    assert.ok(door && campus.elements.interaction.classList.contains('show'));
    assert.match(campus.elements['interaction-text'].textContent, /Close KG-A/);
    press(campus, 'KeyE');campus.step();
    assert.ok(Math.abs(door.getObjectByName('door-handle').rotation.z) > 0.01, 'the handle should move when used');
    waitFrames(campus, 80);closeTo(door.rotation.y, 0, 0.01);
    walkFor(campus, 'KeyA', 80);
    assert.ok(campus.player.position.x > -9.8, 'a closed door must stop the player');
    assert.match(campus.elements['interaction-text'].textContent, /Open KG-A/);
    press(campus, 'KeyE');waitFrames(campus, 80);
    assert.ok(door.rotation.y < -1.4, 'the door should swing open');
    walkFor(campus, 'KeyA', 40);
    assert.equal(campus.elements.loc.textContent, 'KG-A', 'the reopened doorway must remain usable');
  }
});

test('chairs slide, the student sits and stands, and the original position remains safe', () => {
  const campus = createCampus();campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 245);
  const chair = campus.scene.getObjectByName('seat-KG-A chair');
  assert.match(campus.elements['interaction-text'].textContent, /Sit on KG-A chair/);
  const before = campus.player.position.clone(),chairStart = chair.position.z;
  press(campus, 'KeyE');waitFrames(campus, 90);
  assert.equal(campus.player.userData.animation, 'sit');
  assert.ok(chair.position.z > chairStart + 0.18, 'chair should slide as the player sits');
  assert.ok(campus.player.getObjectByName('left-leg').rotation.x > 0.9, 'hips bend into a seated pose');
  assert.ok(campus.player.getObjectByName('left-leg-knee').rotation.x < -0.9, 'knees bend while seated');
  assert.match(campus.elements['interaction-text'].textContent, /Stand up/);
  press(campus, 'KeyE');waitFrames(campus, 90);
  assert.equal(campus.player.userData.animation, 'idle');
  closeTo(campus.player.position.x, before.x, 0.03);closeTo(campus.player.position.z, before.z, 0.03);
  closeTo(chair.position.z, chairStart, 0.01);
});

test('a chair does not slide into a wall or carry the student through an obstacle', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 245);
  const chair = campus.scene.getObjectByName('seat-KG-A chair').userData.interactive;
  assert.match(campus.elements['interaction-text'].textContent, /Sit on KG-A chair/);
  const obstacle = { minX: chair.x - .3, maxX: chair.x - .1, minZ: chair.z + .47, maxZ: chair.z + .57, minY: 0, maxY: 2 };
  campus.world.walls.push(obstacle);press(campus, 'KeyE');waitFrames(campus, 30);
  assert.equal(campus.player.userData.animation, 'idle');closeTo(chair.slide, 0);
  assert.match(campus.elements.toast.textContent, /clear path|room to move/);
  campus.world.walls.splice(campus.world.walls.indexOf(obstacle), 1);
  press(campus, 'KeyE');waitFrames(campus, 60);
  assert.equal(campus.player.userData.animation, 'sit');assert.ok(chair.slide > .2);
});

test('standing waits until the path out of a chair is clear', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 245);
  const original = campus.player.position.clone();press(campus, 'KeyE');waitFrames(campus, 90);
  assert.equal(campus.player.userData.animation, 'sit');
  const obstacle = { minX: original.x - .1, maxX: original.x + .1, minZ: original.z - .1, maxZ: original.z + .1, minY: 0, maxY: 2 };
  campus.world.walls.push(obstacle);press(campus, 'KeyE');waitFrames(campus, 20);
  assert.equal(campus.player.userData.animation, 'sit');assert.match(campus.elements.toast.textContent, /blocked/);
  campus.world.walls.splice(campus.world.walls.indexOf(obstacle), 1);press(campus, 'KeyE');waitFrames(campus, 90);
  assert.equal(campus.player.userData.animation, 'idle');closeTo(campus.player.position.x, original.x, .03);closeTo(campus.player.position.z, original.z, .03);
});

test('classroom switches animate and control the actual room light', () => {
  const campus = createCampus();campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 150);walkFor(campus, 'KeyS', 14);walkFor(campus, 'KeyD', 15);
  assert.equal(campus.elements.loc.textContent, 'KG-A');
  assert.match(campus.elements['interaction-text'].textContent, /Turn off KG-A lights/);
  const toggle = campus.scene.getObjectByName('switch-KG-A');
  const light = campus.scene.children.find(item => item.isPointLight);
  assert.equal(light.visible, true);press(campus, 'KeyE');waitFrames(campus, 30);
  assert.equal(toggle.userData.interactive.lit, false);assert.equal(light.visible, false);
  assert.ok(toggle.getObjectByName('switch-lever').rotation.z > 0.1);
  assert.equal(toggle.userData.interactive.fixture.material.color.getHex(), 0x716e67);
  press(campus, 'KeyE');waitFrames(campus, 30);
  assert.equal(toggle.userData.interactive.lit, true);assert.equal(light.visible, true);
  assert.ok(toggle.getObjectByName('switch-lever').rotation.z < -0.1);
});

test('a classroom light switch cannot be used through a closed wall', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const door = campus.scene.getObjectByName('door-KG-A').userData.interactive;
  const toggle = campus.scene.getObjectByName('switch-KG-A').userData.interactive;
  door.angle = door.target = 0;door.root.rotation.y = 0;
  campus.world.pos.set(-9.5, 1.7, toggle.z);campus.step();
  assert.doesNotMatch(campus.elements['interaction-text'].textContent || '', /KG-A lights/);
  press(campus, 'KeyE');waitFrames(campus, 30);assert.equal(toggle.lit, true);
});

test('reception drawers slide open and closed when used', () => {
  const campus = createCampus();campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyS', 72);walkFor(campus, 'KeyD', 80);
  const drawer = campus.scene.getObjectByName('drawer-Reception');
  assert.match(campus.elements['interaction-text'].textContent, /Open Reception drawer/);
  press(campus, 'KeyE');waitFrames(campus, 70);
  assert.ok(drawer.getObjectByName('sliding-drawer').position.z > 0.35);
  press(campus, 'KeyE');waitFrames(campus, 70);
  assert.ok(drawer.getObjectByName('sliding-drawer').position.z < 0.01);
});

test('drawers stop at people and obstacles, then resume when clear', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const drawer = campus.scene.getObjectByName('drawer-Reception').userData.interactive;
  const place = z => { campus.world.pos.set(6.4, 1.7, z);campus.step(); };
  place(20.22);assert.match(campus.elements['interaction-text'].textContent, /Open Reception/);
  press(campus, 'KeyE');waitFrames(campus, 80);
  assert.ok(drawer.slide < .3, 'the open drawer should not push through the student');
  place(20.8);waitFrames(campus, 80);assert.ok(drawer.slide > .37);
  press(campus, 'KeyE');waitFrames(campus, 80);closeTo(drawer.slide, 0, .01);
  press(campus, 'KeyE');
  const obstacle = { minX: 5.9, maxX: 6.9, minZ: 19.86, maxZ: 20.1, minY: 0, maxY: .75 };
  campus.world.walls.push(obstacle);waitFrames(campus, 80);
  assert.ok(drawer.slide < .28, 'the drawer should not slide into solid furniture or a wall');
  campus.world.walls.splice(campus.world.walls.indexOf(obstacle), 1);waitFrames(campus, 80);
  assert.ok(drawer.slide > .37);
});

test('the elevator closes its doors and carries the player across floors', () => {
  const campus = createCampus();campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');
  walkFor(campus, 'KeyW', 232);walkFor(campus, 'KeyA', 45);walkFor(campus, 'KeyW', 35);
  assert.match(campus.elements['interaction-text'].textContent, /Ride to 1F/);
  const car = campus.scene.getObjectByName('elevator-car');
  const groundDoors = campus.scene.getObjectByName('elevator-doors-0');
  press(campus, 'KeyE');waitFrames(campus, 30);
  assert.ok(groundDoors.userData.open < 0.2, 'station doors close before travel');
  waitFrames(campus, 220);
  closeTo(car.position.y, 4, 0.01);closeTo(campus.player.position.y, 4, 0.03);
  assert.equal(car.userData.state, 'idle');assert.equal(car.userData.floor, 1);
  assert.equal(campus.buttons.find(item => +item.dataset.f === 1).classList.contains('on'), true);
  assert.ok(campus.scene.getObjectByName('elevator-doors-1').userData.open > 0.99);
  assert.match(campus.elements['interaction-text'].textContent, /Ride to 2F/);
  press(campus, 'KeyE');waitFrames(campus, 250);
  closeTo(car.position.y, 8, 0.01);closeTo(campus.player.position.y, 8, 0.03);
  press(campus, 'KeyE');waitFrames(campus, 440);
  closeTo(car.position.y, -4, 0.01);closeTo(campus.player.position.y, -4, 0.03);
  assert.equal(car.userData.state, 'idle');
  walkFor(campus, 'KeyS', 30);
  assert.ok(campus.player.position.z > -5, 'the passenger can leave on the selected floor');
});

test('an elevator can be called independently to every floor', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const car = campus.scene.getObjectByName('elevator-car');
  for (const floor of [-1, 1, 2, 0]) {
    campus.world.pos.set(-3.6, floor * 4 + 1.7, -3.8);campus.step();
    assert.match(campus.elements['interaction-text'].textContent, /Call elevator/);
    press(campus, 'KeyE');waitFrames(campus, 400);
    assert.equal(car.userData.state, 'idle');assert.equal(car.userData.floor, floor);
    closeTo(car.position.y, floor * 4, .01);closeTo(campus.player.position.y, floor * 4, .03);
    assert.ok(campus.scene.getObjectByName('elevator-doors-' + floor).userData.open > .99);
    for (const other of [-1, 0, 1, 2].filter(value => value !== floor))
      assert.ok(campus.scene.getObjectByName('elevator-doors-' + other).userData.open < .01);
  }
});

test('the elevator waits for an NPC to clear its doors', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const npc = campus.scene.getObjectByName('npc-Kabir').userData.npc;
  npc.root.position.set(-3.6, 0, -4.9);npc.wait = 30;
  campus.world.pos.set(-3.6, 5.7, -3.8);campus.step();
  assert.match(campus.elements['interaction-text'].textContent, /Call elevator/);
  press(campus, 'KeyE');waitFrames(campus, 60);
  const car = campus.scene.getObjectByName('elevator-car');
  assert.equal(car.userData.state, 'closing');closeTo(car.position.y, 0);
  assert.ok(campus.scene.getObjectByName('elevator-doors-0').userData.open > .99);
  npc.root.position.set(1, 0, 2);npc.wait = 30;waitFrames(campus, 260);
  assert.equal(car.userData.state, 'idle');closeTo(car.position.y, 4, .01);
});

test('NPCs walk, idle, sit and stand instead of remaining static', () => {
  const campus = createCampus();campus.context.begin();
  const npc = campus.scene.getObjectByName('npc-Aarav'),start = npc.position.clone(),states = new Set();
  let movedAfterSitting = false,sat = false;
  for (let i = 0; i < 950; i++) {
    campus.step();states.add(npc.userData.animation);
    if (npc.userData.animation === 'sit') sat = true;
    if (sat && npc.userData.animation === 'walk' && npc.position.distanceTo(new three.Vector3(-8, 0, 63)) > 1.5) movedAfterSitting = true;
  }
  assert.ok(npc.position.distanceTo(start) > 1);
  for (const state of ['walk', 'idle', 'sit', 'stand']) assert.ok(states.has(state), `NPC should ${state}`);
  assert.ok(movedAfterSitting, 'the NPC should leave the seat and resume its route');
});

test('nearby NPCs respond to the interaction control', () => {
  const campus = createCampus({ inspect: true });campus.context.begin();
  const npc = campus.scene.getObjectByName('npc-Kabir').userData.npc;
  campus.world.pos.set(npc.root.position.x + .9, 1.7, npc.root.position.z);campus.step();
  assert.match(campus.elements['interaction-text'].textContent, /Say hello/);
  press(campus, 'KeyE');campus.step();
  assert.ok(npc.rig.rightArm.rotation.z < -.5, 'the NPC should wave');
  assert.match(campus.elements.toast.textContent, /Kabir says hello/);
});

test('medium graphics is the default, graphics settings and discoveries persist', () => {
  const values = new Map(),storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const campus = createCampus({ storage });campus.context.begin();
  assert.equal(campus.elements.quality.value, 'medium');assert.equal(campus.renderer.shadowMap.enabled, true);
  campus.elements.quality.value = 'low';campus.elements.quality.dispatch('change');
  assert.equal(campus.renderer.shadowMap.enabled, false);assert.equal(campus.renderer.pixelRatio, 1);
  campus.elements.quality.value = 'high';campus.elements.quality.dispatch('change');
  assert.equal(campus.renderer.shadowMap.enabled, true);assert.equal(values.get('dps-campus-quality'), 'high');
  campus.buttons.find(item => +item.dataset.f === 0).dispatch('click');walkFor(campus, 'KeyW', 44);walkFor(campus, 'KeyA', 150);
  assert.equal(campus.elements.loc.textContent, 'KG-A');assert.match(values.get('dps-campus-discovered'), /KG-A/);
  const reloaded = createCampus({ storage });
  assert.equal(reloaded.elements.quality.value, 'high');assert.equal(reloaded.elements.discovered.textContent, '1 / 41');
});

test('medium shadow updates are throttled and low quality skips them', () => {
  const campus = createCampus();campus.context.begin();
  assert.equal(campus.renderer.shadowMap.autoUpdate, false);
  campus.renderer.shadowMap.needsUpdate = false;waitFrames(campus, 4);
  assert.equal(campus.renderer.shadowMap.needsUpdate, false, 'medium does not rebuild shadows every frame');
  campus.step();assert.equal(campus.renderer.shadowMap.needsUpdate, true, 'moving shadows are refreshed periodically');
  campus.elements.quality.value = 'low';campus.elements.quality.dispatch('change');
  campus.renderer.shadowMap.needsUpdate = false;waitFrames(campus, 20);
  assert.equal(campus.renderer.shadowMap.needsUpdate, false);
});

test('blocked or malformed browser storage does not prevent the game starting', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const campus = createCampus({ storage: blocked });campus.context.begin();waitFrames(campus, 5);
  assert.equal(campus.elements.err.style.display, 'none');assert.equal(campus.elements.quality.value, 'medium');
  const corrupt = { getItem: key => key === 'dps-campus-discovered' ? 'not-json' : 'unknown', setItem() {} };
  const other = createCampus({ storage: corrupt });assert.equal(other.elements.discovered.textContent, '0 / 41');assert.equal(other.elements.quality.value, 'medium');
});

test('a failed local library load can start from the CDN', () => {
  const campus = createCampus({ loadThree: false });
  campus.scripts[0].onerror();
  campus.scripts[1].onload();
  assert.ok(campus.renderCount > 0);
  assert.equal(campus.elements.err.style.display, 'none');
  assert.ok(campus.labels.includes('Storage'));
});

test('a failed local library load tries the CDN and reports a failure if both fail', () => {
  const campus = createCampus({ loadThree: false });
  assert.equal(campus.scripts[0].src, 'vendor/three.min.js');
  campus.scripts[0].onerror();
  assert.match(campus.scripts[1].src, /^https:\/\/unpkg\.com\/three@0\.128\.0\//);
  campus.scripts[1].onerror();
  assert.equal(campus.elements.err.style.display, 'block');
  assert.match(campus.elements.err.textContent, /Failed to load Three\.js/);
  assert.equal(campus.elements.load.style.display, 'none');
});
