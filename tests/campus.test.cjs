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
function createCampus({ loadThree = true } = {}) {
  const labels = [];
  const scripts = [];
  let frame;
  let now = 0;
  let scene;
  let camera;
  let renderCount = 0;
  let document;

  class Element {
    constructor() {
      this.style = {};
      this.dataset = {};
      this.children = [];
      this.listeners = {};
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
    ['err', 'load', 'go', 'cv', 'loc', 'rn', 'rd', 'ri', 'mmc'].map(id => [id, new Element()])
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
    constructor() { this.domElement = new Element(); this.shadowMap = {}; }
    setPixelRatio() {}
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
    addEventListener() {},
    requestAnimationFrame: callback => { frame = callback; },
    setTimeout: () => 1,
    clearTimeout() {},
  });
  context.window = context;
  vm.runInContext(script, context, { filename: 'index.html' });
  if (loadThree) scripts[0].onload();

  return {
    context, document, elements, buttons, labels, scripts,
    get scene() { return scene; },
    get camera() { return camera; },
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

test('the entire campus builds, including correctly placed room ceilings', () => {
  const campus = createCampus();
  assert.equal(campus.elements.err.style.display, 'none', campus.elements.err.textContent);
  assert.equal(campus.elements.cv.children.length, 1);
  assert.ok(campus.renderCount > 0, 'the scene should reach its first render');
  for (const label of ['Storage', 'Nursery-A', 'Library', 'Cafeteria']) {
    assert.ok(campus.labels.includes(label), `${label} should be built`);
  }

  const planeAt = (x, y, z) => campus.scene.children.find(object =>
    object.geometry?.type === 'PlaneGeometry' &&
    Math.abs(object.position.x - x) < 1e-6 &&
    Math.abs(object.position.y - y) < 1e-6 &&
    Math.abs(object.position.z - z) < 1e-6
  );
  for (const [x, y, z] of [[-19, -0.03, -1], [-19, 3.97, -3.5], [-19, 7.97, -3.5]]) {
    const ceiling = planeAt(x, y, z);
    assert.ok(ceiling, `room ceiling should be at ${x}, ${y}, ${z}`);
    closeTo(ceiling.rotation.x, Math.PI / 2);
  }
  const plaza = campus.scene.children.find(object => object.geometry?.type === 'CircleGeometry' && object.position.z === 60);
  assert.ok(plaza, 'fountain plaza should exist');
  closeTo(plaza.rotation.x, -Math.PI / 2);
});

test('starting locks the pointer and movement follows the camera', () => {
  const campus = createCampus();
  campus.context.begin();
  assert.equal(campus.elements.go.style.display, 'none');
  assert.equal(campus.document.pointerLockElement, campus.elements.cv.children[0]);

  // Some browsers emit a large cursor-warp event before pointerlockchange.
  campus.document.dispatch('mousemove', { movementX: -500, movementY: -350 });
  campus.step();
  closeTo(campus.camera.rotation.x, 0);
  closeTo(campus.camera.rotation.y, 0);
  campus.document.dispatch('pointerlockchange');
  campus.document.dispatch('mousemove', { movementX: 200, movementY: 0 });
  campus.step();
  const forward = campus.camera.getWorldDirection(new three.Vector3());
  const beforeForward = campus.camera.position.clone();
  campus.document.dispatch('keydown', { code: 'KeyW' });
  for (let i = 0; i < 30; i++) campus.step();
  campus.document.dispatch('keyup', { code: 'KeyW' });
  const deltaForward = campus.camera.position.clone().sub(beforeForward);
  assert.ok(deltaForward.x * forward.x + deltaForward.z * forward.z > 2, 'W should move in the viewing direction');
  closeTo(deltaForward.x * -forward.z + deltaForward.z * forward.x, 0);

  const beforeRight = campus.camera.position.clone();
  campus.document.dispatch('keydown', { code: 'KeyD' });
  for (let i = 0; i < 30; i++) campus.step();
  campus.document.dispatch('keyup', { code: 'KeyD' });
  const deltaRight = campus.camera.position.clone().sub(beforeRight);
  assert.ok(deltaRight.x * -forward.z + deltaRight.z * forward.x > 2, 'D should move to the camera\'s right');
  closeTo(deltaRight.x * forward.x + deltaRight.z * forward.z, 0);

  const groundHeight = campus.camera.position.y;
  campus.document.dispatch('keydown', { code: 'Space' });
  campus.step();
  campus.step();
  campus.document.dispatch('keyup', { code: 'Space' });
  assert.ok(campus.camera.position.y > groundHeight + 0.1, 'Space should jump');

  campus.document.pointerLockElement = null;
  campus.document.dispatch('pointerlockchange');
  campus.elements.cv.children[0].dispatch('click');
  assert.equal(campus.document.pointerLockElement, campus.elements.cv.children[0], 'clicking the canvas should reacquire pointer lock');
});

test('each floor selector keeps the player on the selected floor', () => {
  const campus = createCampus();
  campus.context.begin();
  for (const floor of [-1, 0, 1, 2, -1]) {
    const button = campus.buttons.find(item => +item.dataset.f === floor);
    button.dispatch('click');
    campus.step();
    campus.step();
    closeTo(campus.camera.position.y, floor * 4 + 1.7);
    assert.deepEqual(campus.buttons.filter(item => item.classList.contains('on')).map(item => +item.dataset.f), [floor]);
  }
});

test('players can walk into rooms on each above-ground floor', () => {
  const campus = createCampus();
  campus.context.begin();
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  for (const [floor, room] of [[0, 'KG-A'], [1, 'Class V-A'], [2, 'Class XI-Sci']]) {
    campus.buttons.find(item => +item.dataset.f === floor).dispatch('click');
    campus.step();
    walk('KeyW', 44);
    walk('KeyA', 150);
    assert.equal(campus.elements.loc.textContent, room, `floor ${floor} at ${campus.camera.position.toArray()}`);
    assert.equal(campus.elements.rn.textContent, room);
    assert.equal(campus.elements.ri.style.display, 'block');
    closeTo(campus.camera.position.y, floor * 4 + 1.7);
  }
});

test('players can enter the basement storage room', () => {
  const campus = createCampus();
  campus.context.begin();
  campus.buttons.find(item => +item.dataset.f === -1).dispatch('click');
  campus.step();
  assert.equal(campus.elements.loc.textContent, 'Multipurpose Hall');
  const walk = (key, frames) => {
    campus.document.dispatch('keydown', { code: key });
    for (let i = 0; i < frames; i++) campus.step();
    campus.document.dispatch('keyup', { code: key });
  };
  walk('KeyW', 87);
  walk('KeyA', 112);
  walk('KeyW', 113);
  walk('KeyA', 35);
  assert.equal(campus.elements.loc.textContent, 'Storage', `at ${campus.camera.position.toArray()}`);
  closeTo(campus.camera.position.y, -4 + 1.7);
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
