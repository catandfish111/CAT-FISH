/* ============================================================
   小布布 · 3D 交互桌面宠物渲染引擎（Microsoft TRELLIS .glb + Three.js）
   ------------------------------------------------------------
   · 离线加载 assets/pet/bubu-3d.glb，三点柔和盲盒手办布光
   · 60fps 真实 3D 动作：呼吸、360°转圈、跳跃挤压、跳舞、散步真实转向、目光跟随
   · 支持「3D赏玩」大图展示台，手指/鼠标自由 360° 旋转观赏
   ============================================================ */
import * as THREE from './assets/vendor/three.module.min.js';
import { GLTFLoader } from './assets/vendor/GLTFLoader.js';

const MODEL_URL = 'assets/pet/bubu-3d.glb';
let sharedGltfPromise = null;

function loadSharedModel() {
  if (!sharedGltfPromise) {
    sharedGltfPromise = new Promise((resolve, reject) => {
      const loader = new GLTFLoader();
      loader.load(MODEL_URL, (gltf) => resolve(gltf), undefined, (err) => reject(err));
    });
  }
  return sharedGltfPromise;
}

function buildRig(gltfScene) {
  const pivot = new THREE.Group();
  const model = gltfScene.clone(true);

  /* 去掉 metallicRoughnessMap 避免无 IBL 时发黑，还原柔和温润的哑光盲盒手办质感 */
  model.traverse((node) => {
    if (node.isMesh && node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m) => {
        m.metalness = 0.0;
        m.metalnessMap = null;
        m.roughnessMap = null;
        m.roughness = 0.78;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      });
    }
  });

  /* 居中并按高度归一化到 1.45 单位 */
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = 1.48 / maxDim;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale - (size.y * scale) * 0.5, -center.z * scale);

  /* TRELLIS 导出朝向通常偏 15° 左右，微调让正面自然面向屏幕 */
  const orient = new THREE.Group();
  orient.add(model);
  pivot.add(orient);
  return { pivot, orient, model };
}

function setupLights(scene) {
  /* 纯白柔和盲盒布光：在 NeutralToneMapping 下严格还原 2D 原画的暖橘棕 #e68b67 与蜂蜜黄腮红 #fdb846 */
  const amb = new THREE.AmbientLight(0xffffff, 1.38);
  scene.add(amb);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xf7f0ec, 0.72);
  hemi.position.set(0, 3, 0);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(1.6, 2.4, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xffffff, 0.56);
  fill.position.set(-2.4, 1.2, 2.6);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.42);
  rim.position.set(-0.6, 2.2, -2.8);
  scene.add(rim);
  return { amb, hemi, key, fill, rim };
}

function lerp(a, b, k) { return a + (b - a) * k; }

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
  camera.position.set(0, 0.12, 3.85);
  camera.lookAt(0, -0.02, 0);

  const lights = setupLights(scene);
  const gltf = await loadSharedModel();
  const rig = buildRig(gltf.scene);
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

  let clock = 0;
  let curYaw = 0, curPitch = 0, curRoll = 0, curY = 0, curSx = 1, curSy = 1, spinAccum = 0;
  let lastActionTag = '';
  let tapPulse = 0;

  return {
    pulse() { tapPulse = 1; },
    render(dt) {
      syncSize();
      clock += dt;
      const st = getPetState();
      const anim = st.anim || 'idle';
      const actTag = st.actionSeq || '';
      if (actTag !== lastActionTag) {
        lastActionTag = actTag;
        if (anim === 'spin' || st.actionName === 'spin' || st.actionName === 'dance' || st.actionName === 'peekaboo') {
          spinAccum = 0;
        }
      }

      /* 夜间睡眠灯光柔和调暗 */
      const targetKey = st.sleeping ? 0.62 : 1.35;
      const targetHemi = st.sleeping ? 0.36 : 0.72;
      lights.key.intensity = lerp(lights.key.intensity, targetKey, Math.min(1, dt * 4));
      lights.hemi.intensity = lerp(lights.hemi.intensity, targetHemi, Math.min(1, dt * 4));

      let ty = 0, yaw = lookX * 0.28, pitch = lookY * 0.12, roll = 0, sx = 1, sy = 1;

      if (st.dragging) {
        ty = 0.08 + Math.sin(clock * 8) * 0.03;
        roll = -(st.dragTilt || 0) * 0.035;
        pitch = -0.14;
        yaw = Math.sin(clock * 6) * 0.22;
        sy = 1.06; sx = 0.95;
      } else if (st.sleeping) {
        const br = Math.sin(clock * 1.5);
        ty = -0.06 + br * 0.015;
        pitch = 0.28 + br * 0.03;
        yaw = Math.sin(clock * 0.6) * 0.08;
        roll = 0.14;
        sy = 1 + br * 0.035;
        sx = 1 - br * 0.022;
      } else if (anim === 'jump') {
        const hop = Math.sin(clock * 6.4);
        const lift = Math.max(0, hop);
        ty = lift * 0.34 - (hop < 0 ? 0.04 : 0);
        sy = 1 + (hop > 0 ? lift * 0.12 : hop * 0.09);
        sx = 1 / Math.sqrt(sy);
        yaw = Math.sin(clock * 3.2) * 0.35;
        roll = Math.cos(clock * 3.2) * 0.1;
      } else if (anim === 'spin') {
        spinAccum += dt * 5.2;
        yaw = spinAccum;
        ty = 0.1 + Math.abs(Math.sin(clock * 5.2)) * 0.12;
        roll = Math.sin(clock * 5.2) * 0.12;
      } else if (anim === 'walk' || anim === 'run') {
        const freq = anim === 'run' ? 11.5 : 7.5;
        const step = Math.sin(clock * freq);
        yaw = (st.walkDir < 0 ? -0.78 : 0.78) + step * 0.1;
        ty = Math.abs(step) * (anim === 'run' ? 0.16 : 0.09);
        roll = step * (anim === 'run' ? 0.14 : 0.09);
        pitch = anim === 'run' ? 0.14 : 0.06;
      } else if (anim === 'wave' || anim === 'clap') {
        const sw = Math.sin(clock * 6.0);
        yaw = sw * 0.34;
        roll = sw * 0.16;
        ty = Math.abs(sw) * 0.11;
        sy = 1 + Math.abs(sw) * 0.05;
        sx = 1 - Math.abs(sw) * 0.03;
      } else if (anim === 'peek') {
        const pk = Math.sin(clock * 3.6);
        yaw = pk * 0.85;
        roll = pk * 0.18;
        ty = Math.abs(pk) * 0.06;
      } else if (anim === 'think' || anim === 'read' || anim === 'work') {
        const th = Math.sin(clock * 2.8);
        pitch = 0.16 + th * 0.07;
        roll = 0.16 + Math.cos(clock * 1.9) * 0.06;
        yaw = Math.sin(clock * 1.5) * 0.25;
      } else {
        /* 待机：温润呼吸 + 轻微好奇左顾右盼 */
        const b = Math.sin(clock * 2.3);
        ty = b * 0.032;
        sy = 1 + b * 0.028;
        sx = 1 - b * 0.018;
        yaw = lookX * 0.32 + Math.sin(clock * 0.85) * 0.18;
        pitch = lookY * 0.12 + Math.sin(clock * 1.15) * 0.04;
        roll = Math.sin(clock * 0.9) * 0.04;
      }

      if (tapPulse > 0.005) {
        tapPulse *= Math.pow(0.05, dt);
        const pw = Math.sin(tapPulse * 14) * tapPulse;
        sy += pw * 0.14;
        sx -= pw * 0.09;
        ty += Math.max(0, pw) * 0.14;
      } else {
        tapPulse = 0;
      }

      const k = 1 - Math.exp(-11 * dt);
      if (anim === 'spin') {
        curYaw = yaw;
      } else {
        /* 角度归一化避免转圈后回卷多圈 */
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

/* ---------------- 360° 盲盒手办赏玩展示台 ---------------- */
let showcaseState = null;

export async function openPet3DShowcase() {
  let modal = document.getElementById('pet3dShowcase');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pet3dShowcase';
    modal.className = 'pet3d-modal';
    modal.innerHTML = [
      '<div class="pet3d-backdrop" data-pet3d-close></div>',
      '<div class="pet3d-card" role="dialog" aria-modal="true" aria-label="3D 桌宠赏玩台">',
      '  <header class="pet3d-head">',
      '    <div><b>小布布 · 3D 盲盒手办</b><small>基于原版小熊与 Canva 视图建模 · 手指拖动 360° 旋转</small></div>',
      '    <button type="button" class="drawer-close" data-pet3d-close aria-label="关闭">×</button>',
      '  </header>',
      '  <div class="pet3d-stage" id="pet3dStage"><canvas id="pet3dBigCanvas"></canvas></div>',
      '  <div class="pet3d-actions">',
      '    <button type="button" class="bubu-primary" data-pet3d-hop>摸摸跳一下</button>',
      '    <button type="button" data-pet3d-auto>暂停自转</button>',
      '    <button type="button" data-pet3d-reset>回正视角</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target.closest('[data-pet3d-close]')) {
        closeShowcase();
      } else if (e.target.closest('[data-pet3d-hop]') && showcaseState) {
        showcaseState.hop = 1;
      } else if (e.target.closest('[data-pet3d-reset]') && showcaseState) {
        showcaseState.targetYaw = 0;
        showcaseState.targetPitch = 0.08;
      } else if (e.target.closest('[data-pet3d-auto]') && showcaseState) {
        showcaseState.autoSpin = !showcaseState.autoSpin;
        const btn = modal.querySelector('[data-pet3d-auto]');
        if (btn) btn.textContent = showcaseState.autoSpin ? '暂停自转' : '开启自转';
      }
    });
  }
  modal.hidden = false;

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
    camera.position.set(0, 0.15, 3.6);
    camera.lookAt(0, 0, 0);
    setupLights(scene);

    const gltf = await loadSharedModel();
    const rig = buildRig(gltf.scene);
    scene.add(rig.pivot);

    showcaseState = {
      renderer, scene, camera, rig, stage,
      yaw: 0, pitch: 0.08, targetYaw: 0, targetPitch: 0.08,
      autoSpin: true, hop: 0, drag: null, rafId: 0, lastAt: 0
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

  function closeShowcase() {
    if (modal) modal.hidden = true;
    if (showcaseState && showcaseState.rafId) {
      cancelAnimationFrame(showcaseState.rafId);
      showcaseState.rafId = 0;
    }
  }

  function tick(now) {
    if (!modal || modal.hidden || !showcaseState) return;
    showcaseState.rafId = requestAnimationFrame(tick);
    const dt = showcaseState.lastAt ? Math.min(0.05, (now - showcaseState.lastAt) / 1000) : 1 / 60;
    showcaseState.lastAt = now;
    const rect = showcaseState.stage.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || 300));
    const h = Math.max(200, Math.round(rect.height || 300));
    showcaseState.renderer.setSize(w, h, false);
    showcaseState.camera.aspect = w / h;
    showcaseState.camera.updateProjectionMatrix();

    if (showcaseState.autoSpin && !showcaseState.drag) showcaseState.targetYaw += dt * 0.65;
    showcaseState.yaw = lerp(showcaseState.yaw, showcaseState.targetYaw, 1 - Math.exp(-10 * dt));
    showcaseState.pitch = lerp(showcaseState.pitch, showcaseState.targetPitch, 1 - Math.exp(-10 * dt));

    let hopY = Math.sin(now * 0.0024) * 0.04;
    let sy = 1, sx = 1;
    if (showcaseState.hop > 0.01) {
      showcaseState.hop *= Math.pow(0.05, dt);
      const wave = Math.sin(showcaseState.hop * Math.PI * 2);
      hopY += Math.max(0, wave) * 0.35;
      sy = 1 + wave * 0.1;
      sx = 1 - wave * 0.06;
    }

    showcaseState.rig.pivot.position.y = hopY;
    showcaseState.rig.pivot.rotation.set(showcaseState.pitch, showcaseState.yaw, 0);
    showcaseState.rig.pivot.scale.set(sx, sy, sx);
    showcaseState.renderer.render(showcaseState.scene, showcaseState.camera);
  }

  showcaseState.lastAt = performance.now();
  showcaseState.rafId = requestAnimationFrame(tick);
}
