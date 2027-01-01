// ============================================================
//  nodes/galaxy.js — 项目节点星系盘（linkedProjectId 专属 3D 形态）
//  四条对数旋臂（每条独立发光材质，颜色各异且缓慢流转）+ 核球 + 晕粒子，
//  旋臂内段到末梢各有一条低亮度泛光带（跟随悬臂颜色变化），绕核旋转；
//  越靠近中心越亮（粒子径向亮度梯度 + 核球泛光贴片/光晕），
//  核球整体在暖金 ↔ 冷蓝间缓慢呼吸。作为球体子对象存在，
//  跟随位置/缩放/入场动画；自管 LOD 渐隐与选中聚焦变暗。
// ============================================================
import * as THREE from 'three';
import { appState } from '../../module0_AppState.js';
import { _getSharedGlowSphereTex } from './textures.js';
import { getSelFocusNodeDim3D } from '../../SelectionFocus.js';

// ── 盘面参数（世界单位；球体半径 0.22，sizeScale 缩放由父级 mesh 承担） ──
const ARM_COUNT = 4;
const ARM_PARTICLES = 3600;
const BULGE_PARTICLES = 600;
const HALO_PARTICLES = 160;
const DISC_R_IN = 0.09;
const DISC_R_OUT = 0.56;
const SPIRAL_B = 0.30;       // 对数螺旋紧致度
const BASE_OPACITY = 0.95;
const POINT_SIZE = 0.05;
const GALAXY_SIZE_SCALE = 2;   // 星系盘整体视觉缩放（节点 sizeScale 滑块在此基础上再乘）

// 悬臂泛光带：沿对数螺旋从星群中段延伸到旋臂末梢，低亮度、跟随悬臂颜色流转
const ARM_GLOW_OPACITY = 0.22;   // 基础不透明度（低亮度）
const ARM_GLOW_R_MID = 0.14;     // 起始半径（贴近星系核，覆盖核→旋臂内段）
const ARM_GLOW_R_END = 0.63;     // 终止半径（末梢外侧）
const ARM_GLOW_WIDTH = 0.16;     // 泛光带宽度（更粗）
const ARM_GLOW_SEGMENTS = 28;    // 沿螺旋分段数
const MINOR_ARM_COUNT = 6;       // 零碎小旋臂数量
const MINOR_ARM_PARTICLES = 110; // 每条小旋臂粒子数
const LOD_DETAIL_DIST = 35;      // 超过该相机距离隐藏高 overdraw 细节（泛光带/盘面辉光/小旋臂）

// 每条悬臂的初始色相（金 / 青 / 紫 / 玫红），运行时各自流转
const ARM_BASE_HUES = [0.08, 0.48, 0.72, 0.92];
const ARM_HUE_SPEED = 0.035;   // 色相流转速度（圈/秒）
const ARM_GLOW_GAIN = 1.2;     // 悬臂发光增益（>1 触发泛光）
const CORE_GLOW_MIN_BRIGHT = 0.85; // 泛光脉动亮度下限（相对基础值）

// 核球色带：暖白 → 暖金
const _C_BULGE_A = new THREE.Color(0xfffaf0);
const _C_BULGE_B = new THREE.Color(0xffd27f);
const _tmpC = new THREE.Color();

function _gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// 确定性伪随机 [0,1)：用于按节点 id 派生的稳定朝向等参数
function _hash01(x) {
  const v = Math.sin(x) * 43758.5453;
  return v - Math.floor(v);
}

// 字符串哈希（FNV-1a）→ [0,1)：把节点 id 均匀分散到色环上
function _hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

// 归一化半径 rn(0中心~1边缘) → 径向亮度（越靠近中心越亮，中心白热）
function _radialBright(rn, rnd) {
  const bright = 0.28 + 1.0 * Math.pow(1 - rn, 1.8);
  const whiteHot = 1 + Math.pow(1 - rn, 3) * 0.5;
  return bright * rnd * whiteHot;
}

// 悬臂泛光带纹理（模块级缓存）：横向中间亮两侧渐隐，纵向两端淡出
let _armGlowTex = null;
function _getArmGlowTex() {
  if (_armGlowTex) return _armGlowTex;
  const w = 64, h = 128;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const gh = ctx.createLinearGradient(0, 0, w, 0);
  gh.addColorStop(0, 'rgba(255,255,255,0)');
  gh.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gh.addColorStop(0.5, 'rgba(255,255,255,1)');
  gh.addColorStop(0.65, 'rgba(255,255,255,0.55)');
  gh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gh;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  const gv = ctx.createLinearGradient(0, 0, 0, h);
  gv.addColorStop(0, 'rgba(255,255,255,0)');
  gv.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  gv.addColorStop(0.8, 'rgba(255,255,255,1)');
  gv.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gv;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  _armGlowTex = tex;
  return tex;
}

// 沿第 arm 条对数螺旋构建贴合盘面的泛光带几何（XZ 平面，宽 ARM_GLOW_WIDTH）
function _buildArmGlowGeometry(arm) {
  const seg = ARM_GLOW_SEGMENTS;
  const pos = new Float32Array((seg + 1) * 2 * 3);
  const uv = new Float32Array((seg + 1) * 2 * 2);
  const idx = [];
  const armOffset = arm * (Math.PI * 2 / ARM_COUNT);
  const hw = ARM_GLOW_WIDTH * 0.5;
  let p = 0, u = 0;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const r = ARM_GLOW_R_MID + (ARM_GLOW_R_END - ARM_GLOW_R_MID) * t;
    const theta = Math.log(r / DISC_R_IN) / SPIRAL_B + armOffset;
    const cx = Math.cos(theta) * r;
    const cz = Math.sin(theta) * r;
    // 曲线切向 → XZ 平面法向
    const tx = Math.cos(theta) - Math.sin(theta) / SPIRAL_B;
    const tz = Math.sin(theta) + Math.cos(theta) / SPIRAL_B;
    const tl = Math.sqrt(tx * tx + tz * tz) || 1;
    const nx = -tz / tl, nz = tx / tl;
    // 从末尾到星系核逐渐变粗：t=0（内段）最宽，t=1（末梢）最细
    const taper = 0.65 + 1.15 * Math.pow(1 - t, 1.2);
    const w = hw * taper;
    pos[p++] = cx + nx * w; pos[p++] = 0; pos[p++] = cz + nz * w;
    pos[p++] = cx - nx * w; pos[p++] = 0; pos[p++] = cz - nz * w;
    uv[u++] = 0; uv[u++] = t;
    uv[u++] = 1; uv[u++] = t;
    if (i < seg) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * 创建星系盘组结构 { tilt, spin, arms, points, mat, 泛光层..., seed, baseOpacity }
 * 调用方将 tilt 挂到节点球体（sphere.add），旋转/呼吸由 updateGalaxyAnim 驱动
 */
export function createGalaxyForNode(nodeId) {
  const seed = (nodeId.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 1000) / 1000;
  // 该星系核泛光的独立基色色相（按节点 id 哈希均匀分散到色环）
  const coreHue = _hashStr(nodeId);
  const glowTex = _getSharedGlowSphereTex();

  // ── 悬臂：每条臂独立 Points + 独立发光材质（颜色各异、各自流转） ──
  const perArm = Math.floor(ARM_PARTICLES / ARM_COUNT);
  const arms = [];
  for (let arm = 0; arm < ARM_COUNT; arm++) {
    const positions = new Float32Array(perArm * 3);
    const colors = new Float32Array(perArm * 3);
    let p = 0, c = 0;
    for (let i = 0; i < perArm; i++) {
      // 分布：约 32% 集中在旋臂末梢，30% 加密星系核→旋臂内段，其余均匀铺开
      const u = Math.random();
      let t;
      if (u < 0.32) t = 0.68 + Math.random() * 0.32;
      else if (u < 0.62) t = Math.pow(Math.random(), 1.4) * 0.42;
      else t = Math.pow(Math.random(), 0.95);
      let r = DISC_R_IN + (DISC_R_OUT - DISC_R_IN) * t;
      r *= 1 + _gauss() * 0.11;
      const rn = Math.min(1, Math.max(0, (r - DISC_R_IN) / (DISC_R_OUT - DISC_R_IN)));
      // 旋臂角向散射：从末尾到星系核逐渐变粗（内段散射大、末梢收窄）
      const theta = Math.log(Math.max(r, 0.02) / DISC_R_IN) / SPIRAL_B
        + arm * (Math.PI * 2 / ARM_COUNT)
        + _gauss() * (0.18 + 0.95 * Math.pow(1 - rn, 1.5));
      const y = _gauss() * 0.02 * (0.5 + rn);
      positions[p++] = Math.cos(theta) * r;
      positions[p++] = y;
      positions[p++] = Math.sin(theta) * r;
      // 顶点色只存亮度（近中心更亮更白热），色相由各臂材质颜色给出
      const b = _radialBright(rn, 0.82 + Math.random() * 0.32);
      colors[c++] = b; colors[c++] = b; colors[c++] = b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: glowTex,
      vertexColors: true,
      size: POINT_SIZE,
      sizeAttenuation: true,
      transparent: true,
      opacity: BASE_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const baseHue = ARM_BASE_HUES[arm % ARM_BASE_HUES.length];
    mat.color.setHSL(baseHue, 0.8, 0.6).multiplyScalar(ARM_GLOW_GAIN);

    const points = new THREE.Points(geo, mat);

    // 悬臂泛光带（中段→末梢）：低亮度 Additive，颜色每帧跟随悬臂材质
    const glowGeo = _buildArmGlowGeometry(arm);
    const glowMat = new THREE.MeshBasicMaterial({
      map: _getArmGlowTex(),
      color: 0xffffff,
      transparent: true,
      opacity: ARM_GLOW_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const glowMesh = new THREE.Mesh(glowGeo, glowMat);

    arms.push({
      points, mat, geo,
      glowMesh, glowMat, glowGeo,
      baseHue,
      hueSpeed: ARM_HUE_SPEED * (0.85 + (seed * 0.3) + arm * 0.07),
      phase: arm * 1.7 + seed * 6.28
    });
  }

  // ── 零碎小旋臂：合并为单个 Points（1 次 draw call），顶点色 = 各臂颜色 × 亮度，每帧写入 ──
  const minorTotal = MINOR_ARM_COUNT * MINOR_ARM_PARTICLES;
  const mPos = new Float32Array(minorTotal * 3);
  const mCol = new Float32Array(minorTotal * 3);
  const mBright = new Float32Array(minorTotal);
  const minorDefs = [];
  let mp = 0, mc = 0, mi = 0;
  for (let m = 0; m < MINOR_ARM_COUNT; m++) {
    const rStart = 0.20 + Math.random() * 0.22;           // 起始半径（避开核球）
    const rLen = 0.09 + Math.random() * 0.10;             // 长度
    const rEnd = Math.min(DISC_R_OUT + 0.03, rStart + rLen);
    const ang0 = Math.random() * Math.PI * 2;             // 随机起始角
    const bMinor = 0.26 + Math.random() * 0.12;           // 螺旋紧致度略有差异
    const dir = Math.random() < 0.35 ? -1 : 1;            // 部分反向弯曲
    const sigma = 0.10 + Math.random() * 0.06;            // 较细
    const baseHue = (m / MINOR_ARM_COUNT + 0.12 + seed * 0.3) % 1;
    _tmpC.setHSL(baseHue, 0.78, 0.55).multiplyScalar(ARM_GLOW_GAIN * 0.9);
    for (let i = 0; i < MINOR_ARM_PARTICLES; i++) {
      const t = Math.pow(Math.random(), 0.9);
      let r = rStart + (rEnd - rStart) * t;
      r *= 1 + _gauss() * 0.06;
      const rn = Math.min(1, Math.max(0, (r - rStart) / (rEnd - rStart)));
      const theta = ang0
        + dir * Math.log(Math.max(r, 0.02) / rStart) / bMinor
        + _gauss() * sigma;
      const y = _gauss() * 0.015 * (0.5 + rn);
      mPos[mp++] = Math.cos(theta) * r;
      mPos[mp++] = y;
      mPos[mp++] = Math.sin(theta) * r;
      // 两端渐隐：亮度单独存，色相每帧由臂色写入顶点色
      const edgeFade = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
      const b = _radialBright(rn, 0.7 + Math.random() * 0.3) * edgeFade;
      mBright[mi++] = b;
      mCol[mc++] = _tmpC.r * b; mCol[mc++] = _tmpC.g * b; mCol[mc++] = _tmpC.b * b;
    }
    minorDefs.push({
      start: m * MINOR_ARM_PARTICLES,
      baseHue,
      hueSpeed: ARM_HUE_SPEED * (0.7 + seed * 0.25 + m * 0.05),
      phase: m * 2.3 + seed * 6.28
    });
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  const mColorAttr = new THREE.BufferAttribute(mCol, 3);
  mColorAttr.setUsage(THREE.DynamicDrawUsage);
  mGeo.setAttribute('color', mColorAttr);
  const mMat = new THREE.PointsMaterial({
    map: glowTex,
    vertexColors: true,
    size: POINT_SIZE * 0.85,
    sizeAttenuation: true,
    transparent: true,
    opacity: BASE_OPACITY,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const minorPoints = new THREE.Points(mGeo, mMat);
  const minor = {
    points: minorPoints, mat: mMat, geo: mGeo,
    colorAttr: mColorAttr, bright: mBright, defs: minorDefs, perArm: MINOR_ARM_PARTICLES
  };

  // ── 核球：扁高斯球，暖白金色顶点色（additive 叠加后即明亮核心；亮度适中，避免叠加过曝冲白） ──
  const bulgePos = new Float32Array(BULGE_PARTICLES * 3);
  const bulgeCol = new Float32Array(BULGE_PARTICLES * 3);
  let bp = 0, bc = 0;
  for (let i = 0; i < BULGE_PARTICLES; i++) {
    _tmpC.lerpColors(_C_BULGE_A, _C_BULGE_B, Math.random()).multiplyScalar(0.62 + Math.random() * 0.30);
    bulgePos[bp++] = _gauss() * 0.08;
    bulgePos[bp++] = _gauss() * 0.045;
    bulgePos[bp++] = _gauss() * 0.08;
    bulgeCol[bc++] = _tmpC.r; bulgeCol[bc++] = _tmpC.g; bulgeCol[bc++] = _tmpC.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(bulgePos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(bulgeCol, 3));

  const mat = new THREE.PointsMaterial({
    map: glowTex,
    vertexColors: true,
    size: POINT_SIZE,
    sizeAttenuation: true,
    transparent: true,
    opacity: BASE_OPACITY,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, mat);

  // ── 晕：稀疏外壳粒子，顶点色只存亮度（默认暗蓝材质色，选中时统一变金） ──
  const haloPos = new Float32Array(HALO_PARTICLES * 3);
  const haloCol = new Float32Array(HALO_PARTICLES * 3);
  let hp = 0, hc = 0;
  for (let i = 0; i < HALO_PARTICLES; i++) {
    const dx = _gauss(), dy = _gauss() * 0.5, dz = _gauss();
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const r = 0.38 + Math.random() * 0.2;
    haloPos[hp++] = dx / len * r;
    haloPos[hp++] = dy / len * r;
    haloPos[hp++] = dz / len * r;
    const b = 0.32 + Math.random() * 0.28;
    haloCol[hc++] = b; haloCol[hc++] = b; haloCol[hc++] = b;
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  haloGeo.setAttribute('color', new THREE.BufferAttribute(haloCol, 3));

  const haloMat = new THREE.PointsMaterial({
    map: glowTex,
    vertexColors: true,
    size: POINT_SIZE,
    sizeAttenuation: true,
    transparent: true,
    opacity: BASE_OPACITY,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  haloMat.color.setHex(0x6f8fcf);
  const halo = new THREE.Points(haloGeo, haloMat);

  // ✨ 泛光：盘面辉光平面（贴合星系盘面）+ 核球光晕（外层彩色柔光 + 内层同色系亮核）
  // 不透明度取中间值：叠加后既能发光，又不会过曝冲白掩盖颜色变化
  const discGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffe2b0,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
  const discGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), discGlowMat);
  discGlow.rotation.x = -Math.PI / 2;

  const coreGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const coreGlow = new THREE.Sprite(coreGlowMat);
  coreGlow.scale.set(0.62, 0.62, 1);

  const coreHotMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xfff2d8,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const coreHot = new THREE.Sprite(coreHotMat);
  coreHot.scale.set(0.26, 0.26, 1);

  // spin 组绕盘面法线旋转；tilt 组给每颗星系不同的静态倾角
  const spin = new THREE.Group();
  for (const a of arms) {
    spin.add(a.points);
    spin.add(a.glowMesh);
  }
  spin.add(minor.points);
  spin.add(points);
  spin.add(halo);
  const tilt = new THREE.Group();
  tilt.scale.setScalar(GALAXY_SIZE_SCALE);
  // 每颗星系盘随机三轴朝向（由节点 id 派生，稳定不随刷新变化），避免所有星系盘朝向一致
  tilt.rotation.set(
    (_hash01(seed * 127.1 + 1.7) - 0.5) * Math.PI * 2,
    _hash01(seed * 311.7 + 5.3) * Math.PI * 2,
    (_hash01(seed * 74.7 + 9.1) - 0.5) * Math.PI * 2
  );
  tilt.add(discGlow);
  tilt.add(spin);
  tilt.add(coreGlow);
  tilt.add(coreHot);

  // 命中代理：星系内部粒子/泛光带/辉光平面/光晕 Sprite 全部不参与 Raycaster
  // （Points 默认 threshold=1、辉光平面 1.6×1.6 缩放后更大，会让整片星空变成超大点击区），
  // 点击/拖拽识别统一由父级不可见代理球体负责
  tilt.traverse((o) => { o.raycast = () => {}; });

  return {
    tilt, spin, arms, minor, points, mat,
    halo, haloMat,
    discGlow, discGlowMat,
    coreGlow, coreGlowMat,
    coreHot, coreHotMat,
    seed,
    coreHue,
    baseOpacity: BASE_OPACITY,
    glowBase: { disc: 0.38, core: 0.55, hot: 0.4 },
    _lastOp: -1,
    _lastDetail: true
  };
}

/**
 * 每帧驱动（updateNodeAnimations 调用，极简/华丽两种模式都执行）：
 * 旋臂旋转 + 各臂颜色流转（不同色相相位）+ 核球色温呼吸 + 泛光脉动
 * + LOD 渐隐/选中聚焦变暗（自管透明度漏斗）
 */
export function updateGalaxyAnim(obj, tm, dt, camDist, id) {
  const g = obj.galaxy;
  const node = appState.nodeMap.get(id);
  const factor = node ? (node.ringSpeedFactor ?? 1) : 1;
  const speed = appState.ringRotationSpeed ?? 1;
  // 极简模式停止时间驱动动画：冻结在进入极简模式的时刻（旋转/色相流转/呼吸/脉动全部静止）
  const frozen = !!appState.simple3D;
  if (!frozen) g._lastTm = tm;
  const at = frozen ? (g._lastTm ?? 0) : tm;
  if (!frozen) g.spin.rotation.y += dt * (0.5 + g.seed * 0.35) * factor * speed;

  // 选中 / 连线高亮状态：选中=金色；相连父子=蓝色泛光；相连步骤=紫色泛光
  const isSel = appState.selectedNodeIds.has(id);
  const isConnected = !isSel && (appState.connectedNodeIds ? appState.connectedNodeIds.has(id) : false);
  const isConnectedStep = !isSel && !isConnected && (appState.connectedStepNodeIds ? appState.connectedStepNodeIds.has(id) : false);

  // 各悬臂独立色相流转：基础色 + 时间漂移 + 轻微摆动，饱和/明度随相位呼吸；选中时全部变金色
  for (const a of g.arms) {
    if (isSel) {
      a.mat.color.setHex(0xFFD700).multiplyScalar(ARM_GLOW_GAIN);
    } else {
      const hue = ((a.baseHue + at * a.hueSpeed) % 1 + 1) % 1;
      const sat = 0.78 + 0.12 * Math.sin(at * 0.7 + a.phase);
      const light = 0.58 + 0.08 * Math.sin(at * 0.55 + a.phase * 1.3);
      a.mat.color.setHSL(hue, sat, light).multiplyScalar(ARM_GLOW_GAIN);
    }
    // 悬臂泛光带颜色跟随悬臂，保证能分辨颜色变化
    a.glowMat.color.copy(a.mat.color);
  }
  // 距离 LOD：较远时隐藏高 overdraw 细节（悬臂泛光带、盘面辉光、小旋臂）
  const showDetail = camDist < LOD_DETAIL_DIST;

  // 小旋臂：合并单 Points，按臂写入顶点色（臂色 × 亮度），隐藏时跳过写入省 CPU
  const mn = g.minor;
  if (showDetail && (!frozen || g._minorSel !== isSel)) {
    g._minorSel = isSel;
    const cArr = mn.colorAttr.array;
    for (const d of mn.defs) {
      if (isSel) {
        _tmpC.setHex(0xFFD700).multiplyScalar(ARM_GLOW_GAIN * 0.9);
      } else {
        const hue = ((d.baseHue + at * d.hueSpeed) % 1 + 1) % 1;
        const sat = 0.74 + 0.12 * Math.sin(at * 0.7 + d.phase);
        const light = 0.55 + 0.08 * Math.sin(at * 0.55 + d.phase * 1.3);
        _tmpC.setHSL(hue, sat, light).multiplyScalar(ARM_GLOW_GAIN * 0.9);
      }
      const end = d.start + mn.perArm;
      for (let i = d.start; i < end; i++) {
        const b = mn.bright[i];
        const o = i * 3;
        cArr[o] = _tmpC.r * b;
        cArr[o + 1] = _tmpC.g * b;
        cArr[o + 2] = _tmpC.b * b;
      }
    }
    mn.colorAttr.needsUpdate = true;
  }

  // 核球色温呼吸：暖金 ↔ 冷蓝，周期约 18s；选中时核球与晕也统一变金色
  const t = 0.5 + 0.5 * Math.sin(at * 0.35 + g.seed * Math.PI * 2);
  if (isSel) {
    g.mat.color.setHex(0xFFD24A);
    g.haloMat.color.setHex(0xFFD24A);
  } else {
    g.mat.color.setRGB(1.0 - 0.14 * t, 0.92, 0.84 + 0.16 * t);
    g.haloMat.color.setHex(0x6f8fcf);
  }
  // 泛光轻微明暗脉动（亮度下限：基础值的 85%）
  const pulse = 0.92 + 0.08 * Math.sin(at * 0.9 + g.seed * Math.PI * 2);

  // LOD 渐隐（50~75 距离淡出）× 选中聚焦变暗
  const lodFade = camDist < 50 ? 1 : Math.max(0, 1 - (camDist - 50) / 25);
  const dim = lodFade * getSelFocusNodeDim3D(id);
  const op = g.baseOpacity * dim;
  if (op !== g._lastOp || showDetail !== g._lastDetail) {
    g._lastOp = op;
    g._lastDetail = showDetail;
    g.mat.opacity = op;
    g.points.visible = op > 0.02;
    g.haloMat.opacity = op;
    g.halo.visible = op > 0.02;
    for (const a of g.arms) {
      a.mat.opacity = op;
      a.points.visible = op > 0.02;
      a.glowMesh.visible = showDetail && op > 0.02;
    }
    g.minor.mat.opacity = op;
    g.minor.points.visible = showDetail && op > 0.02;
    g.discGlow.visible = showDetail && op > 0.02;
    g.coreGlow.visible = op > 0.02;
    g.coreHot.visible = op > 0.02;
  }
  // 泛光亮度随呼吸脉动与 LOD/选中变暗
  const gv = g.glowBase;
  const glowPulse = Math.max(CORE_GLOW_MIN_BRIGHT, pulse);
  g.discGlowMat.opacity = gv.disc * glowPulse * dim;
  g.coreGlowMat.opacity = gv.core * glowPulse * dim;
  g.coreHotMat.opacity = gv.hot * glowPulse * dim;
  // 悬臂泛光带：低亮度脉动，随 LOD/选中变暗
  for (const a of g.arms) {
    a.glowMat.opacity = ARM_GLOW_OPACITY * pulse * dim;
  }

  if (isSel) {
    // 选中星系：泛光变金色
    g.discGlowMat.color.setHex(0xFFC94A);
    g.coreGlowMat.color.setHex(0xFFD15A);
    g.coreHotMat.color.setHex(0xFFF0B8);
  } else if (isConnectedStep) {
    // 选中与它相连的步骤节点：泛光变紫色
    g.discGlowMat.color.setHex(0x8A55FF);
    g.coreGlowMat.color.setHex(0xAA66FF);
    g.coreHotMat.color.setHex(0xD0AAFF);
  } else if (isConnected) {
    // 选中与它相连的父子节点：泛光变蓝色
    g.discGlowMat.color.setHex(0x3D7DFF);
    g.coreGlowMat.color.setHex(0x4488FF);
    g.coreHotMat.color.setHex(0x9FC8FF);
  } else {
    // 常态：每颗星系核泛光使用各自的独立基色（按节点 id 哈希分散色相），
    // 仅做小幅色相摆动 + 明度呼吸，避免所有星系核泛光颜色一致或同步流转成同色
    const wobble = Math.sin(at * 0.18 + g.seed * Math.PI * 2) * 0.035;
    const coreHue = (((g.coreHue ?? g.seed) + wobble) % 1 + 1) % 1;
    const coreHue2 = (coreHue + 0.05) % 1;
    const coreLight = 0.46 + 0.06 * Math.sin(at * 0.6 + g.seed * Math.PI * 2); // 0.50 ~ 0.62
    // 盘面辉光跟随该星系的核泛光色相（保留暖↔冷明暗呼吸）
    g.discGlowMat.color.setHSL(coreHue, 0.70, 0.62 + 0.06 * Math.sin(at * 0.35 + g.seed * Math.PI * 2));
    g.coreGlowMat.color.setHSL(coreHue, 0.85, coreLight);
    g.coreHotMat.color.setHSL(coreHue2, 0.6, 0.72); // 同色系略亮的核点
  }
}

/**
 * 释放星系盘独有几何/材质（共享纹理不释放）
 */
export function disposeGalaxy(g) {
  if (!g) return;
  g.points.geometry.dispose();
  g.points.material.dispose();
  g.halo.geometry.dispose();
  g.haloMat.dispose();
  for (const a of g.arms) {
    a.geo.dispose();
    a.mat.dispose();
    a.glowGeo.dispose();
    a.glowMat.dispose();
  }
  g.minor.geo.dispose();
  g.minor.mat.dispose();
  g.discGlow.geometry.dispose();
  g.discGlowMat.dispose();
  g.coreGlowMat.dispose();
  g.coreHotMat.dispose();
}
