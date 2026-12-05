/* ============================================================
   小布布 · 3D 交互桌面宠物渲染引擎（Blender 骨骼 + 表情 Morph + Three.js）
   ------------------------------------------------------------
   · 离线加载 assets/pet/bubu-3d.glb（8 骨骼 + 19 项面部表情 Morph Target）
   · 驱动全部 7 套循环骨骼与同步表情动画：
     Idle(待机眨眼) / Walk(元气散步) / Wave(笑眼招手) / Jump(蓄力腾空大笑) /
     Dance(交替 Wink 跳舞) / Think(斜看思考) / Sleep(安睡呼噜)
   · 升级原生 <dialog>「3D赏玩」展示台：360° 拖动旋转 + 7 套动作表情实时切换
   ============================================================ */
import * as THREE from './assets/vendor/three.module.min.js';
import { GLTFLoader } from './assets/vendor/GLTFLoader.js';

const MODEL_URL = 'assets/pet/bubu-3d.glb';
const SHOWCASE_ACTIONS = [
  { clip: 'Idle',  label: '待机' },
  { clip: 'Walk',  label: '走路' },
  { clip: 'Wave',  label: '招手' },
  { clip: 'Jump',  label: '跳跃' },
  { clip: 'Dance', label: '跳舞' },
  { clip: 'Think', label: '思考' },
  { clip: 'Sleep', label: '睡觉' }
];

let sharedBufferPromise = null;

function getAssetVersion() {
  const meta = document.querySelector('meta[name="app-version"]');
  return (meta && meta.content) ? meta.content.trim() : 'v41';
}

function loadModelBuffer() {
  if (!sharedBufferPromise) {
    const url = `${MODEL_URL}?v=${encodeURIComponent(getAssetVersion())}`;
    sharedBufferPromise = fetch(url).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    });
  }
  return sharedBufferPromise;
}

async function createParsedGltf() {
  const buf = await loadModelBuffer();
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buf.slice(0), '', (gltf) => resolve(gltf), (err) => reject(err));
  });
}

function buildRig(gltf) {
  const pivot = new THREE.Group();
  const model = gltf.scene;

  /* 保留 Blender 烘焙的 COLOR_0 暖色缝隙 AO 与肩部自定义法线，还原温润哑光盲盒粘土质感 */
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.frustumCulled = false;
    if (node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m) => {
        m.metalness = 0.0;
        m.metalnessMap = null;
        m.roughnessMap = null;
        m.roughness = Math.max(typeof m.roughness === 'number' ? m.roughness : 0.65, 0.64);
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      });
    }
  });

  /* 静止态按高度归一化，并为 Jump 腾空留足上方空间避免裁切耳朵 */
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = 1.40 / maxDim;
  model.scale.setScalar(scale);
  model.position.set(
    -center.x * scale,
    -box.min.y * scale - (size.y * scale) * 0.54,
    -center.z * scale
  );

  const orient = new THREE.Group();
  orient.add(model);
  pivot.add(orient);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  (gltf.animations || []).forEach((clip) => {
    const act = mixer.clipAction(clip);
    act.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name] = act;
  });

  let currentName = '';
  let currentAction = null;

  function playClip(name, opts) {
    const cfg = opts || {};
    const fade = typeof cfg.fade === 'number' ? cfg.fade : 0.24;
    const speed = typeof cfg.speed === 'number' ? cfg.speed : 1.0;
    const restart = !!cfg.restart;
    const next = actions[name] || actions.Idle || Object.values(actions)[0];
    if (!next) return;

    const resolvedName = actions[name] ? name : (actions.Idle ? 'Idle' : Object.keys(actions)[0]);
    if (currentAction === next && !restart) {
      next.setEffectiveTimeScale(speed);
      return;
    }

    next.enabled = true;
    next.setEffectiveTimeScale(speed);
    next.setEffectiveWeight(1);
    next.reset();
    next.play();

    if (currentAction && currentAction !== next) {
      currentAction.crossFadeTo(next, fade, false);
    } else if (fade > 0) {
      next.fadeIn(fade);
    }
    currentAction = next;
    currentName = resolvedName;
  }

  playClip('Idle', { fade: 0 });

  return {
    pivot,
    orient,
    model,
    mixer,
    actions,
    playClip,
    getCurrentClip: () => currentName
  };
}

function setupLights(scene) {
  /* 柔和纯白盲盒影棚三点布光：精准还原 #de7f58 暖橘棕毛色、#f89f2c 蜂蜜黄腮红与 #f0766e 珊瑚粉小舌头 */
  const amb = new THREE.AmbientLight(0xfffaf6, 1.06);
  scene.add(amb);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xf7ebe4, 0.58);
  hemi.position.set(0, 3, 0);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 1.18);
  key.position.set(1.5, 2.5, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xfff6f0, 0.52);
  fill.position.set(-2.4, 1.2, 2.6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.36);
  rim.position.set(-0.5, 2.2, -2.8);
  scene.add(rim);
  return { amb, hemi, key, fill, rim };
}

function lerp(a, b, k) { return a + (b - a) * k; }

function resolvePetClip(st) {
  if (st.sleeping) return { clip: 'Sleep', speed: 1.0 };
  if (st.dragging) return { clip: 'Jump', speed: 1.15 };
  const anim = st.anim || 'idle';
  if (anim === 'run') return { clip: 'Walk', speed: 1.55 };
  if (anim === 'walk') return { clip: 'Walk', speed: 1.05 };
  if (anim === 'wave') return { clip: 'Wave', speed: 1.0 };
  if (anim === 'jump') return { clip: 'Jump', speed: 1.0 };
  if (anim === 'clap' || anim === 'dance' || anim === 'spin' || anim === 'peek') {
    return { clip: 'Dance', speed: 1.05 };
  }
  if (anim === 'think' || anim === 'read' || anim === 'work') {
    return { clip: 'Think', speed: 1.0 };
  }
  return { clip: 'Idle', speed: 1.0 };
}

export async function mountPet3D(container, getPetState) {
  const canvas = document.createElement('canvas');
  canvas.className = 'bp-3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  camera.position.set(0, 0.10, 4.10);
  camera.lookAt(0, 0.02, 0);

  const lights = setupLights(scene);
  const gltf = await createParsedGltf();
  const rig = buildRig(gltf);
  scene.add(rig.pivot);

  container.appendChild(canvas);

  let w = 0, h = 0;
  function syncSize() {
    const rect = container.getBoundingClientRect();
    const nw = Math.max(72, Math.round(rect.width || 96));
    const nh = Math.max(80, Math.round(rect.height || 106));
    if (nw !== w || nh !== h) {
      w = nw; h = nh;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  syncSize();

  /* 轻柔目光跟随指针 */
  let lookX = 0, lookY = 0;
  window.addEventListener('pointermove', (e) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    lookX = Math.max(-1, Math.min(1, (e.clientX - cx) / 260));
    lookY = Math.max(-1, Math.min(1, (e.clientY - cy) / 260));
  }, { passive: true });

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  let clock = 0;
  let curYaw = 0, curPitch = 0, curRoll = 0, curY = 0, curSx = 1, curSy = 1, spinAccum = 0;
  let lastActionTag = '';
  let tapPulse = 0;

  return {
    pulse() { tapPulse = 1; },
    render(dt) {
      syncSize();
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      clock += safeDt;
      const st = getPetState();
      const anim = st.anim || 'idle';
      const actTag = st.actionSeq || '';
      const isNewStep = actTag !== lastActionTag;
      if (isNewStep) {
        lastActionTag = actTag;
        if (anim === 'spin' || st.actionName === 'spin' || st.actionName === 'dance' || st.actionName === 'peekaboo') {
          spinAccum = 0;
        }
      }

      /* 切换骨骼 + 面部表情动画（平滑 crossFadeTo 过渡） */
      const resolved = resolvePetClip(st);
      rig.playClip(resolved.clip, {
        fade: st.dragging ? 0.14 : 0.24,
        speed: resolved.speed,
        restart: isNewStep && (resolved.clip === 'Jump' || resolved.clip === 'Wave')
      });
      rig.mixer.update(reducedMotion && reducedMotion.matches ? safeDt * 0.25 : safeDt);

      /* 夜间睡眠灯光柔和调暗 */
      const targetKey = st.sleeping ? 0.68 : 1.18;
      const targetHemi = st.sleeping ? 0.36 : 0.58;
      lights.key.intensity = lerp(lights.key.intensity, targetKey, Math.min(1, safeDt * 4));
      lights.hemi.intensity = lerp(lights.hemi.intensity, targetHemi, Math.min(1, safeDt * 4));

      /* 外层只保留整体朝向、拖拽倾斜与 360° 转圈，避免叠加二次挤压破坏真实骨骼动作 */
      let ty = 0, yaw = lookX * 0.24, pitch = lookY * 0.08, roll = 0, sx = 1, sy = 1;

      if (st.dragging) {
        ty = 0.05;
        roll = -(st.dragTilt || 0) * 0.032;
        pitch = -0.10;
        yaw = Math.sin(clock * 5.2) * 0.18;
      } else if (st.sleeping) {
        ty = -0.02;
        yaw = -0.22;
        pitch = 0.04;
      } else if (anim === 'spin') {
        spinAccum += safeDt * 5.2;
        yaw = spinAccum;
      } else if (anim === 'walk' || anim === 'run') {
        yaw = st.walkDir < 0 ? -0.68 : 0.68;
      } else if (anim === 'peek') {
        yaw = Math.sin(clock * 3.6) * 0.65;
      } else if (anim === 'wave') {
        yaw = 0.12 + lookX * 0.12;
      } else if (anim === 'think' || anim === 'read' || anim === 'work') {
        yaw = 0.14 + lookX * 0.10;
      } else if (anim === 'jump' || anim === 'clap' || anim === 'dance') {
        yaw = lookX * 0.16;
      }

      if (tapPulse > 0.005) {
        tapPulse *= Math.pow(0.05, safeDt);
        const pw = Math.sin(tapPulse * 14) * tapPulse;
        sy += pw * 0.06;
        sx -= pw * 0.04;
        ty += Math.max(0, pw) * 0.05;
      } else {
        tapPulse = 0;
      }

      const k = 1 - Math.exp(-11 * safeDt);
      if (anim === 'spin') {
        curYaw = yaw;
      } else {
        curYaw = curYaw % (Math.PI * 2);
        if (curYaw > Math.PI) curYaw -= Math.PI * 2;
        if (curYaw < -Math.PI) curYaw += Math.PI * 2;
        curYaw = lerp(curYaw, yaw, k);
      }
      curPitch = lerp(curPitch, pitch, k);
      curRoll = lerp(curRoll, roll, k);
      curY = lerp(curY, ty, k);
      curSx = lerp(curSx, sx, k);
      curSy = lerp(curSy, sy, k);

      rig.pivot.position.y = curY;
      rig.pivot.rotation.set(curPitch, curYaw, curRoll);
      rig.pivot.scale.set(curSx, curSy, curSx);

      renderer.render(scene, camera);
    }
  };
}

/* ---------------- 360° 盲盒手办赏玩展示台（原生 <dialog> + 7 套动作表情切换） ---------------- */
let showcaseState = null;

function syncShowcaseClipButtons(dialog, activeClip) {
  dialog.querySelectorAll('[data-pet3d-clip]').forEach((btn) => {
    const isOn = btn.getAttribute('data-pet3d-clip') === activeClip;
    btn.classList.toggle('is-active', isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  });
}

function shortestFrontYaw(cur) {
  const twoPi = Math.PI * 2;
  return Math.round(cur / twoPi) * twoPi;
}

export async function openPet3DShowcase() {
  let dialog = document.getElementById('pet3dShowcase');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'pet3dShowcase';
    dialog.className = 'pet3d-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'pet3dTitle');

    const clipPills = SHOWCASE_ACTIONS.map((item) => (
      `<button type="button" class="pet3d-pill" data-pet3d-clip="${item.clip}" aria-pressed="false">${item.label}</button>`
    )).join('');

    dialog.innerHTML = [
      '<div class="pet3d-card">',
      '  <header class="pet3d-head">',
      '    <div><h1 id="pet3dTitle">小布布 · 3D 盲盒手办</h1><small>7 套骨骼与表情动画 · 手指/鼠标拖动 360° 观赏</small></div>',
      '    <form method="dialog"><button type="submit" class="drawer-close" aria-label="关闭">×</button></form>',
      '  </header>',
      '  <div class="pet3d-stage" id="pet3dStage"><canvas id="pet3dBigCanvas"></canvas></div>',
      `  <div class="pet3d-clips" role="group" aria-label="切换动作与表情">${clipPills}</div>`,
      '  <div class="pet3d-actions">',
      '    <button type="button" class="bubu-primary" data-pet3d-hop autofocus>摸摸跳一下</button>',
      '    <button type="button" data-pet3d-auto>开启自转</button>',
      '    <button type="button" data-pet3d-reset>回正视角</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(dialog);

    /* Safari 等不支持 closedby="any" 的浏览器兜底：按下与抬起都在卡片外才关闭，避免拖动旋转误关 */
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const card = dialog.querySelector('.pet3d-card');
        if (!card) return false;
        const r = card.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e)) dialog.close();
        pressedOutside = false;
      });
    }

    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
      if (showcaseState && showcaseState.rafId) {
        cancelAnimationFrame(showcaseState.rafId);
        showcaseState.rafId = 0;
      }
    });

    dialog.addEventListener('click', (e) => {
      if (!showcaseState) return;
      const clipBtn = e.target.closest('[data-pet3d-clip]');
      if (clipBtn) {
        const clip = clipBtn.getAttribute('data-pet3d-clip');
        showcaseState.activeClip = clip;
        showcaseState.rig.playClip(clip, { fade: 0.26, speed: 1.0, restart: true });
        syncShowcaseClipButtons(dialog, clip);
        /* 若当前背对屏幕，切表情时自动回正到正面方便欣赏面部表情 */
        const normYaw = ((showcaseState.targetYaw % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
        if (Math.abs(normYaw) > 1.1) {
          showcaseState.targetYaw = shortestFrontYaw(showcaseState.targetYaw);
        }
        return;
      }
      if (e.target.closest('[data-pet3d-hop]')) {
        showcaseState.activeClip = 'Jump';
        showcaseState.rig.playClip('Jump', { fade: 0.16, speed: 1.0, restart: true });
        syncShowcaseClipButtons(dialog, 'Jump');
      } else if (e.target.closest('[data-pet3d-reset]')) {
        showcaseState.targetYaw = shortestFrontYaw(showcaseState.targetYaw);
        showcaseState.targetPitch = 0.06;
      } else if (e.target.closest('[data-pet3d-auto]')) {
        showcaseState.autoSpin = !showcaseState.autoSpin;
        const btn = dialog.querySelector('[data-pet3d-auto]');
        if (btn) btn.textContent = showcaseState.autoSpin ? '暂停自转' : '开启自转';
      }
    });
  }

  if (!dialog.open) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  if (!showcaseState) {
    const canvas = document.getElementById('pet3dBigCanvas');
    const stage = document.getElementById('pet3dStage');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    camera.position.set(0, 0.14, 3.85);
    camera.lookAt(0, 0.02, 0);
    setupLights(scene);

    const gltf = await createParsedGltf();
    const rig = buildRig(gltf);
    scene.add(rig.pivot);

    showcaseState = {
      renderer, scene, camera, rig, stage,
      yaw: 0.16, pitch: 0.06, targetYaw: 0.16, targetPitch: 0.06,
      activeClip: 'Wave',
      autoSpin: false, drag: null, rafId: 0, lastAt: 0
    };

    canvas.addEventListener('pointerdown', (e) => {
      showcaseState.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      const d = showcaseState.drag;
      if (!d || d.id !== e.pointerId) return;
      showcaseState.targetYaw += (e.clientX - d.x) * 0.012;
      showcaseState.targetPitch = Math.max(-0.85, Math.min(0.85, showcaseState.targetPitch + (e.clientY - d.y) * 0.009));
      d.x = e.clientX; d.y = e.clientY;
    });
    const endDrag = () => { if (showcaseState) showcaseState.drag = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  /* 每次打开展示台都热情招手打招呼 */
  showcaseState.activeClip = 'Wave';
  showcaseState.rig.playClip('Wave', { fade: 0.2, speed: 1.0, restart: true });
  syncShowcaseClipButtons(dialog, 'Wave');

  function tick(now) {
    if (!dialog || !dialog.open || !showcaseState) return;
    showcaseState.rafId = requestAnimationFrame(tick);
    const dt = showcaseState.lastAt ? Math.min(0.05, (now - showcaseState.lastAt) / 1000) : 1 / 60;
    showcaseState.lastAt = now;

    const rect = showcaseState.stage.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || 300));
    const h = Math.max(200, Math.round(rect.height || 300));
    showcaseState.renderer.setSize(w, h, false);
    showcaseState.camera.aspect = w / h;
    showcaseState.camera.updateProjectionMatrix();

    showcaseState.rig.mixer.update(dt);

    if (showcaseState.autoSpin && !showcaseState.drag) showcaseState.targetYaw += dt * 0.42;
    showcaseState.yaw = lerp(showcaseState.yaw, showcaseState.targetYaw, 1 - Math.exp(-10 * dt));
    showcaseState.pitch = lerp(showcaseState.pitch, showcaseState.targetPitch, 1 - Math.exp(-10 * dt));

    showcaseState.rig.pivot.position.y = 0;
    showcaseState.rig.pivot.rotation.set(showcaseState.pitch, showcaseState.yaw, 0);
    showcaseState.rig.pivot.scale.set(1, 1, 1);
    showcaseState.renderer.render(showcaseState.scene, showcaseState.camera);
  }

  if (showcaseState.rafId) cancelAnimationFrame(showcaseState.rafId);
  showcaseState.lastAt = performance.now();
  showcaseState.rafId = requestAnimationFrame(tick);
}
