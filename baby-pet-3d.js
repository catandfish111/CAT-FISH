/* ============================================================
   小布布 & 小一二 · 3D 交互桌面宠物渲染引擎
   ------------------------------------------------------------
   · 单次 fetch ArrayBuffer 缓存 + 独立 GLTFLoader.parse(buf.slice(0))
     （绝不对 SkinnedMesh 使用 .clone(true)，避免骨骼绑定串位）
   · 支持三套离线 glTF 2.0 资产：
     - bubu : assets/pet/bubu-3d.glb      (7 套骨骼与表情动画)
     - yier : assets/pet/yier-3d.glb      (8 套一二专属骨骼与表情动画)
     - duo  : assets/pet/duo-bears-3d.glb (5 套双熊同步互动动画)
   · 升级原生 <dialog id="pet3dShowcase" closedby="any">「3D赏玩」展示台：
     三角色 Tab 切换（小布布 / 小一二 / 双熊联动）+ 360° 拖动旋转 + 动作表情实时切换
   ============================================================ */
import * as THREE from './assets/vendor/three.module.min.js';
import { GLTFLoader } from './assets/vendor/GLTFLoader.js';

export const PET_MODELS = {
  bubu: {
    id: 'bubu',
    tabLabel: '小布布',
    url: 'assets/pet/bubu-3d.glb',
    title: '小布布 · 3D 盲盒手办',
    subtitle: '7 套骨骼与表情动画 · 手指/鼠标拖动 360° 观赏',
    defaultClip: 'Wave',
    primaryLabel: '摸摸跳一下',
    primaryClip: 'Jump',
    isDuo: false,
    actions: [
      { clip: 'Idle',  label: '待机' },
      { clip: 'Walk',  label: '走路' },
      { clip: 'Wave',  label: '招手' },
      { clip: 'Jump',  label: '跳跃' },
      { clip: 'Dance', label: '跳舞' },
      { clip: 'Think', label: '思考' },
      { clip: 'Sleep', label: '睡觉' }
    ]
  },
  yier: {
    id: 'yier',
    tabLabel: '小一二',
    url: 'assets/pet/yier-3d.glb',
    title: '小一二 · 3D 盲盒手办',
    subtitle: '8 套专属骨骼与表情动画 · 手指/鼠标拖动 360° 观赏',
    defaultClip: 'Twirl',
    primaryLabel: '转个开心圈',
    primaryClip: 'Twirl',
    isDuo: false,
    actions: [
      { clip: 'Idle',   label: '待机' },
      { clip: 'Walk',   label: '元气走' },
      { clip: 'Twirl',  label: '转圈圈' },
      { clip: 'Hula',   label: '草裙舞' },
      { clip: 'Pout',   label: '傲娇跺脚' },
      { clip: 'Bounce', label: '蹦蹦跳' },
      { clip: 'Shy',    label: '害羞歪头' },
      { clip: 'Sleep',  label: '安睡' }
    ]
  },
  duo: {
    id: 'duo',
    tabLabel: '双熊联动',
    url: 'assets/pet/duo-bears-3d.glb',
    title: '布布 & 一二 · 双熊联动',
    subtitle: '5 套双熊同步互动动画 · 手指/鼠标拖动 360° 观赏',
    defaultClip: 'Duo_Nuzzle',
    primaryLabel: '换个贴贴动作',
    primaryClip: null,
    isDuo: true,
    actions: [
      { clip: 'Duo_Nuzzle',   label: '贴贴蹭脸' },
      { clip: 'Duo_Hug',      label: '暖暖拥抱' },
      { clip: 'Duo_HeadPat',  label: '摸摸头' },
      { clip: 'Duo_HandHold', label: '牵手晃晃' },
      { clip: 'Duo_Dance',    label: '双熊同步舞' }
    ]
  }
};

const TAB_ORDER = ['bubu', 'yier', 'duo'];
const bufferCache = new Map();

function getAssetVersion() {
  const meta = document.querySelector('meta[name="app-version"]');
  return (meta && meta.content) ? meta.content.trim() : 'v42';
}

function getModelConfig(petId) {
  return PET_MODELS[petId] || PET_MODELS.bubu;
}

function loadModelBuffer(petId) {
  const cfg = getModelConfig(petId);
  const key = cfg.url;
  if (!bufferCache.has(key)) {
    const url = `${cfg.url}?v=${encodeURIComponent(getAssetVersion())}`;
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${cfg.url}`);
        return res.arrayBuffer();
      })
      .catch((err) => {
        bufferCache.delete(key);
        throw err;
      });
    bufferCache.set(key, promise);
  }
  return bufferCache.get(key);
}

export function preloadPetModel(petId) {
  return loadModelBuffer(petId).catch(() => null);
}

async function createParsedGltf(petId) {
  const buf = await loadModelBuffer(petId);
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buf.slice(0), '', (gltf) => resolve(gltf), (err) => reject(err));
  });
}

function buildRig(gltf, cfg) {
  const pivot = new THREE.Group();
  const model = gltf.scene;

  /* 保留 Blender 烘焙的 COLOR_0 缝隙 AO 与自定义法线，还原温润哑光盲盒粘土质感 */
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

  /* 静止态包围盒归一化：单熊保留腾空余量，双熊兼顾横向与纵向比例避免裁切 */
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale;
  let yAnchorRatio;
  if (cfg.isDuo) {
    const scaleByHeight = 1.32 / (size.y || 1);
    const scaleByWidth = 2.28 / (size.x || 1);
    scale = Math.min(scaleByHeight, scaleByWidth);
    yAnchorRatio = 0.50;
  } else {
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    scale = 1.40 / maxDim;
    yAnchorRatio = 0.54;
  }

  model.scale.setScalar(scale);
  model.position.set(
    -center.x * scale,
    -box.min.y * scale - (size.y * scale) * yAnchorRatio,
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
    const o = opts || {};
    const fade = typeof o.fade === 'number' ? o.fade : 0.24;
    const speed = typeof o.speed === 'number' ? o.speed : 1.0;
    const restart = !!o.restart;
    const fallbackName = actions[cfg.defaultClip]
      ? cfg.defaultClip
      : (actions.Idle ? 'Idle' : Object.keys(actions)[0]);
    const resolvedName = actions[name] ? name : fallbackName;
    const next = resolvedName ? actions[resolvedName] : null;
    if (!next) return;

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

  const initialClip = cfg.isDuo ? cfg.defaultClip : 'Idle';
  playClip(initialClip, { fade: 0 });

  return {
    pivot,
    orient,
    model,
    mixer,
    actions,
    clipNames: Object.keys(actions),
    playClip,
    getCurrentClip: () => currentName
  };
}

function setupLights(scene) {
  /* 柔和纯白盲盒影棚三点布光：兼顾布布暖橘棕与一二奶油白毛色层次 */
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

function resolvePetClip(petId, st) {
  if (petId === 'duo') {
    const clip = st.duoClip || st.clip || 'Duo_Nuzzle';
    return { clip, speed: 1.0 };
  }

  if (st.sleeping) return { clip: 'Sleep', speed: 1.0 };

  if (petId === 'yier') {
    if (st.dragging) return { clip: 'Bounce', speed: 1.12 };
    const anim = st.anim || 'idle';
    if (anim === 'run') return { clip: 'Walk', speed: 1.42 };
    if (anim === 'walk') return { clip: 'Walk', speed: 1.05 };
    if (anim === 'twirl') return { clip: 'Twirl', speed: 1.0 };
    if (anim === 'hula') return { clip: 'Hula', speed: 1.0 };
    if (anim === 'pout') return { clip: 'Pout', speed: 1.0 };
    if (anim === 'bounce') return { clip: 'Bounce', speed: 1.0 };
    if (anim === 'shy') return { clip: 'Shy', speed: 1.0 };
    return { clip: 'Idle', speed: 1.0 };
  }

  /* Bubu (brown bear) */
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

export async function mountPet3D(container, getPetState, options) {
  const opts = options || {};
  const cfg = getModelConfig(opts.petId || 'bubu');
  const petId = cfg.id;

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
  if (cfg.isDuo) {
    camera.position.set(0, 0.12, 4.35);
    camera.lookAt(0, 0.02, 0);
  } else {
    camera.position.set(0, 0.10, 4.10);
    camera.lookAt(0, 0.02, 0);
  }

  const lights = setupLights(scene);
  const gltf = await createParsedGltf(petId);
  const rig = buildRig(gltf, cfg);
  const initState = getPetState ? (getPetState() || {}) : {};
  const initResolved = resolvePetClip(petId, initState);
  rig.playClip(initResolved.clip, { fade: 0, speed: initResolved.speed });
  scene.add(rig.pivot);

  container.appendChild(canvas);

  let w = 0;
  let h = 0;
  function syncSize() {
    const rect = container.getBoundingClientRect();
    const fallbackW = cfg.isDuo ? 176 : 96;
    const fallbackH = cfg.isDuo ? 114 : 106;
    const nw = Math.max(72, Math.round(rect.width || fallbackW));
    const nh = Math.max(80, Math.round(rect.height || fallbackH));
    if (nw !== w || nh !== h) {
      w = nw;
      h = nh;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  syncSize();

  /* 轻柔目光跟随指针 */
  let lookX = 0;
  let lookY = 0;
  const onPointerMove = (e) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    lookX = Math.max(-1, Math.min(1, (e.clientX - cx) / 260));
    lookY = Math.max(-1, Math.min(1, (e.clientY - cy) / 260));
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  let clock = 0;
  let curYaw = 0;
  let curPitch = 0;
  let curRoll = 0;
  let curY = 0;
  let curSx = 1;
  let curSy = 1;
  let spinAccum = 0;
  let lastActionTag = '';
  let tapPulse = 0;

  return {
    pulse() { tapPulse = 1; },
    getInfo() {
      return {
        petId,
        currentClip: rig.getCurrentClip(),
        clips: rig.clipNames.slice()
      };
    },
    render(dt) {
      syncSize();
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      clock += safeDt;
      const st = getPetState() || {};
      const anim = st.anim || 'idle';
      const actTag = String(st.actionSeq || '');
      const isNewStep = actTag !== lastActionTag;
      if (isNewStep) {
        lastActionTag = actTag;
        if (petId === 'bubu' && (anim === 'spin' || st.actionName === 'spin' || st.actionName === 'dance' || st.actionName === 'peekaboo')) {
          spinAccum = 0;
        }
      }

      /* 切换骨骼 + 面部表情动画（平滑 crossFadeTo 过渡） */
      const resolved = resolvePetClip(petId, st);
      const shouldRestart = isNewStep && (
        cfg.isDuo ||
        resolved.clip === 'Jump' ||
        resolved.clip === 'Wave' ||
        resolved.clip === 'Twirl' ||
        resolved.clip === 'Pout' ||
        resolved.clip === 'Bounce'
      );
      rig.playClip(resolved.clip, {
        fade: st.dragging ? 0.14 : (cfg.isDuo ? 0.28 : 0.24),
        speed: resolved.speed,
        restart: shouldRestart
      });
      rig.mixer.update(reducedMotion && reducedMotion.matches ? safeDt * 0.25 : safeDt);

      /* 夜间睡眠灯光柔和调暗 */
      const targetKey = (!cfg.isDuo && st.sleeping) ? 0.68 : 1.18;
      const targetHemi = (!cfg.isDuo && st.sleeping) ? 0.36 : 0.58;
      lights.key.intensity = lerp(lights.key.intensity, targetKey, Math.min(1, safeDt * 4));
      lights.hemi.intensity = lerp(lights.hemi.intensity, targetHemi, Math.min(1, safeDt * 4));

      /* 外层只保留整体朝向、拖拽倾斜与布布 360° 转圈（一二 Twirl 已在 GLB 骨骼内含完整 360° 旋转） */
      let ty = 0;
      let yaw = lookX * (cfg.isDuo ? 0.12 : 0.24);
      let pitch = lookY * (cfg.isDuo ? 0.05 : 0.08);
      let roll = 0;
      let sx = 1;
      let sy = 1;

      if (cfg.isDuo) {
        if (st.nearEdgeTilt) roll = st.nearEdgeTilt;
      } else if (st.dragging) {
        ty = 0.05;
        roll = -(st.dragTilt || 0) * 0.032;
        pitch = -0.10;
        yaw = Math.sin(clock * 5.2) * 0.18;
      } else if (st.sleeping) {
        ty = -0.02;
        yaw = petId === 'yier' ? 0.22 : -0.22;
        pitch = 0.04;
      } else if (petId === 'bubu' && anim === 'spin') {
        spinAccum += safeDt * 5.2;
        yaw = spinAccum;
      } else if (anim === 'walk' || anim === 'run') {
        yaw = st.walkDir < 0 ? -0.68 : 0.68;
      } else if (anim === 'peek') {
        yaw = Math.sin(clock * 3.6) * 0.65;
      } else if (anim === 'wave' || anim === 'shy') {
        yaw = (petId === 'yier' ? -0.10 : 0.12) + lookX * 0.12;
      } else if (anim === 'pout') {
        yaw = -0.14 + lookX * 0.08;
      } else if (anim === 'think' || anim === 'read' || anim === 'work') {
        yaw = 0.14 + lookX * 0.10;
      } else if (anim === 'twirl') {
        yaw = 0;
      } else if (anim === 'jump' || anim === 'clap' || anim === 'dance' || anim === 'hula' || anim === 'bounce') {
        yaw = lookX * 0.16;
      }

      if (tapPulse > 0.005) {
        tapPulse *= Math.pow(0.05, safeDt);
        const pw = Math.sin(tapPulse * 14) * tapPulse;
        sy += pw * (cfg.isDuo ? 0.045 : 0.06);
        sx -= pw * (cfg.isDuo ? 0.03 : 0.04);
        ty += Math.max(0, pw) * 0.045;
      } else {
        tapPulse = 0;
      }

      const k = 1 - Math.exp(-11 * safeDt);
      if (petId === 'bubu' && anim === 'spin') {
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
    },
    dispose() {
      window.removeEventListener('pointermove', onPointerMove);
      try { renderer.dispose(); } catch (e) { /* 忽略 */ }
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    }
  };
}

/* ---------------- 360° 盲盒手办赏玩展示台（原生 <dialog> + 三角色 Tab 切换） ---------------- */
let showcaseState = null;

function syncShowcaseTabs(dialog, activeTab) {
  const tabs = dialog.querySelectorAll('[data-pet3d-tab]');
  tabs.forEach((tab) => {
    const isOn = tab.getAttribute('data-pet3d-tab') === activeTab;
    tab.setAttribute('aria-selected', isOn ? 'true' : 'false');
    tab.setAttribute('tabindex', isOn ? '0' : '-1');
    tab.toggleAttribute('focusgroupstart', isOn);
  });
  const panel = dialog.querySelector('#pet3dPanel');
  if (panel) panel.setAttribute('aria-labelledby', `pet3dTab-${activeTab}`);
}

function renderShowcaseClipButtons(dialog, cfg, activeClip) {
  const host = dialog.querySelector('#pet3dClips');
  if (!host) return;
  host.innerHTML = cfg.actions.map((item) => {
    const isOn = item.clip === activeClip;
    return `<button type="button" class="pet3d-pill${isOn ? ' is-active' : ''}" data-pet3d-clip="${item.clip}" aria-pressed="${isOn ? 'true' : 'false'}">${item.label}</button>`;
  }).join('');
}

function syncShowcaseClipButtons(dialog, activeClip) {
  dialog.querySelectorAll('[data-pet3d-clip]').forEach((btn) => {
    const isOn = btn.getAttribute('data-pet3d-clip') === activeClip;
    btn.classList.toggle('is-active', isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  });
}

function setShowcaseLoading(dialog, message) {
  const el = dialog.querySelector('#pet3dLoading');
  if (!el) return;
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function shortestFrontYaw(cur) {
  const twoPi = Math.PI * 2;
  return Math.round(cur / twoPi) * twoPi;
}

async function selectShowcaseTab(dialog, tabId, preferredClip) {
  if (!showcaseState) return;
  const cfg = getModelConfig(tabId);
  const clipToPlay = (preferredClip && cfg.actions.some((a) => a.clip === preferredClip))
    ? preferredClip
    : cfg.defaultClip;

  showcaseState.activeTab = cfg.id;
  showcaseState.activeClip = clipToPlay;
  const token = ++showcaseState.loadToken;

  syncShowcaseTabs(dialog, cfg.id);

  const titleEl = dialog.querySelector('#pet3dTitle');
  const subEl = dialog.querySelector('#pet3dSubtitle');
  const primaryBtn = dialog.querySelector('[data-pet3d-primary]');
  if (titleEl) titleEl.textContent = cfg.title;
  if (subEl) subEl.textContent = cfg.subtitle;
  if (primaryBtn) primaryBtn.textContent = cfg.primaryLabel;

  renderShowcaseClipButtons(dialog, cfg, clipToPlay);

  /* 隐藏其余角色模型，调整视角距离 */
  Object.keys(showcaseState.rigs).forEach((id) => {
    const r = showcaseState.rigs[id];
    if (r && r.pivot) r.pivot.visible = false;
  });

  showcaseState.camera.position.set(0, 0.14, cfg.isDuo ? 4.45 : 3.85);
  showcaseState.camera.lookAt(0, 0.02, 0);
  showcaseState.targetYaw = cfg.isDuo ? 0.06 : 0.16;
  showcaseState.targetPitch = 0.06;

  let rig = showcaseState.rigs[cfg.id];
  if (!rig) {
    setShowcaseLoading(dialog, `正在召唤${cfg.tabLabel}…`);
    try {
      const gltf = await createParsedGltf(cfg.id);
      if (!showcaseState || token !== showcaseState.loadToken) return;
      rig = buildRig(gltf, cfg);
      showcaseState.rigs[cfg.id] = rig;
      showcaseState.scene.add(rig.pivot);
    } catch (err) {
      if (token === showcaseState.loadToken) {
        setShowcaseLoading(dialog, `${cfg.tabLabel}模型加载中，稍后再试呀～`);
      }
      return;
    }
  }

  if (!showcaseState || token !== showcaseState.loadToken) return;
  setShowcaseLoading(dialog, '');
  Object.keys(showcaseState.rigs).forEach((id) => {
    const r = showcaseState.rigs[id];
    if (r && r.pivot) r.pivot.visible = (id === cfg.id);
  });
  showcaseState.rig = rig;
  rig.playClip(clipToPlay, { fade: 0.2, speed: 1.0, restart: true });
  syncShowcaseClipButtons(dialog, clipToPlay);
}

function buildShowcaseDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'pet3dShowcase';
  dialog.className = 'pet3d-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'pet3dTitle');

  const tabsHtml = TAB_ORDER.map((id, idx) => {
    const cfg = PET_MODELS[id];
    const selected = idx === 0;
    return `<button type="button" class="pet3d-tab" id="pet3dTab-${id}" role="tab" data-pet3d-tab="${id}" aria-selected="${selected ? 'true' : 'false'}" tabindex="${selected ? '0' : '-1'}"${selected ? ' focusgroupstart' : ''}>${cfg.tabLabel}</button>`;
  }).join('');

  dialog.innerHTML = [
    '<div class="pet3d-card">',
    '  <header class="pet3d-head">',
    '    <div><h1 id="pet3dTitle">小布布 · 3D 盲盒手办</h1><small id="pet3dSubtitle">7 套骨骼与表情动画 · 手指/鼠标拖动 360° 观赏</small></div>',
    '    <form method="dialog"><button type="submit" class="drawer-close" aria-label="关闭">×</button></form>',
    '  </header>',
    `  <div class="pet3d-tabs" role="tablist" focusgroup="tablist nomemory" aria-label="切换展示角色">${tabsHtml}</div>`,
    '  <div class="pet3d-panel" id="pet3dPanel" role="tabpanel" aria-labelledby="pet3dTab-bubu">',
    '    <div class="pet3d-stage" id="pet3dStage">',
    '      <canvas id="pet3dBigCanvas"></canvas>',
    '      <div class="pet3d-loading" id="pet3dLoading" hidden role="status" aria-live="polite"></div>',
    '    </div>',
    '    <div class="pet3d-clips" id="pet3dClips" role="group" aria-label="切换动作与表情"></div>',
    '    <div class="pet3d-actions">',
    '      <button type="button" class="bubu-primary" data-pet3d-primary autofocus>摸摸跳一下</button>',
    '      <button type="button" data-pet3d-auto>开启自转</button>',
    '      <button type="button" data-pet3d-reset>回正视角</button>',
    '    </div>',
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

  /* Tablist 键盘方向键支持（原生 focusgroup 尚未全平台普及时的无依赖兜底） */
  const tablist = dialog.querySelector('.pet3d-tabs');
  if (tablist) {
    tablist.addEventListener('keydown', (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx !== -1) {
        e.preventDefault();
        tabs[nextIdx].focus();
      }
    });
  }

  dialog.addEventListener('click', (e) => {
    if (!showcaseState) return;
    const tabBtn = e.target.closest('[data-pet3d-tab]');
    if (tabBtn) {
      const nextTab = tabBtn.getAttribute('data-pet3d-tab');
      if (nextTab && nextTab !== showcaseState.activeTab) {
        selectShowcaseTab(dialog, nextTab);
      }
      return;
    }
    const clipBtn = e.target.closest('[data-pet3d-clip]');
    if (clipBtn) {
      const clip = clipBtn.getAttribute('data-pet3d-clip');
      if (!clip || !showcaseState.rig) return;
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
    if (e.target.closest('[data-pet3d-primary]')) {
      if (!showcaseState.rig) return;
      const cfg = getModelConfig(showcaseState.activeTab);
      let nextClip = cfg.primaryClip;
      if (!nextClip && cfg.actions.length) {
        const curIdx = cfg.actions.findIndex((a) => a.clip === showcaseState.activeClip);
        nextClip = cfg.actions[(curIdx + 1) % cfg.actions.length].clip;
      }
      if (nextClip) {
        showcaseState.activeClip = nextClip;
        showcaseState.rig.playClip(nextClip, { fade: 0.18, speed: 1.0, restart: true });
        syncShowcaseClipButtons(dialog, nextClip);
      }
    } else if (e.target.closest('[data-pet3d-reset]')) {
      showcaseState.targetYaw = shortestFrontYaw(showcaseState.targetYaw);
      showcaseState.targetPitch = 0.06;
    } else if (e.target.closest('[data-pet3d-auto]')) {
      showcaseState.autoSpin = !showcaseState.autoSpin;
      const btn = dialog.querySelector('[data-pet3d-auto]');
      if (btn) btn.textContent = showcaseState.autoSpin ? '暂停自转' : '开启自转';
    }
  });

  return dialog;
}

export async function openPet3DShowcase(initialTab, initialClip) {
  let dialog = document.getElementById('pet3dShowcase');
  if (!dialog) dialog = buildShowcaseDialog();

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

    showcaseState = {
      renderer,
      scene,
      camera,
      stage,
      rigs: {},
      rig: null,
      activeTab: 'bubu',
      activeClip: 'Wave',
      loadToken: 0,
      yaw: 0.16,
      pitch: 0.06,
      targetYaw: 0.16,
      targetPitch: 0.06,
      autoSpin: false,
      drag: null,
      rafId: 0,
      lastAt: 0,
      w: 0,
      h: 0
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      showcaseState.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      const d = showcaseState.drag;
      if (!d || d.id !== e.pointerId) return;
      showcaseState.targetYaw += (e.clientX - d.x) * 0.012;
      showcaseState.targetPitch = Math.max(-0.85, Math.min(0.85, showcaseState.targetPitch + (e.clientY - d.y) * 0.009));
      d.x = e.clientX;
      d.y = e.clientY;
    });
    const endDrag = () => { if (showcaseState) showcaseState.drag = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);
  }

  const targetTab = (initialTab && PET_MODELS[initialTab]) ? initialTab : 'bubu';
  await selectShowcaseTab(dialog, targetTab, initialClip);

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  function tick(now) {
    if (!dialog || !dialog.open || !showcaseState) return;
    showcaseState.rafId = requestAnimationFrame(tick);
    const dt = showcaseState.lastAt ? Math.min(0.05, (now - showcaseState.lastAt) / 1000) : 1 / 60;
    showcaseState.lastAt = now;

    const rect = showcaseState.stage.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || 300));
    const h = Math.max(200, Math.round(rect.height || 300));
    if (w !== showcaseState.w || h !== showcaseState.h) {
      showcaseState.w = w;
      showcaseState.h = h;
      showcaseState.renderer.setSize(w, h, false);
      showcaseState.camera.aspect = w / h;
      showcaseState.camera.updateProjectionMatrix();
    }

    if (showcaseState.rig) {
      showcaseState.rig.mixer.update(reducedMotion && reducedMotion.matches ? dt * 0.25 : dt);
      if (showcaseState.autoSpin && !showcaseState.drag) showcaseState.targetYaw += dt * 0.42;
      showcaseState.yaw = lerp(showcaseState.yaw, showcaseState.targetYaw, 1 - Math.exp(-10 * dt));
      showcaseState.pitch = lerp(showcaseState.pitch, showcaseState.targetPitch, 1 - Math.exp(-10 * dt));

      showcaseState.rig.pivot.position.y = 0;
      showcaseState.rig.pivot.rotation.set(showcaseState.pitch, showcaseState.yaw, 0);
      showcaseState.rig.pivot.scale.set(1, 1, 1);
    }
    showcaseState.renderer.render(showcaseState.scene, showcaseState.camera);
  }

  if (showcaseState.rafId) cancelAnimationFrame(showcaseState.rafId);
  showcaseState.lastAt = performance.now();
  showcaseState.rafId = requestAnimationFrame(tick);
}

export function getShowcaseDebug() {
  const dialog = document.getElementById('pet3dShowcase');
  return {
    open: !!(dialog && dialog.open),
    activeTab: showcaseState ? showcaseState.activeTab : null,
    activeClip: showcaseState ? showcaseState.activeClip : null,
    loadedTabs: showcaseState ? Object.keys(showcaseState.rigs) : []
  };
}
