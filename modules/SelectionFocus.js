// ============================================================
//  SelectionFocus — 选中聚焦变暗
//  单选节点时：除选中节点、直连节点（含"下一步"节点）及其连线外，
//  其余节点/连线降为 50% 半透明。
//  2D：绘制时直接乘入 alpha 系数（getSelFocusNodeAlpha / getSelFocusEdgeAlpha）；
//  3D：节点本体材质事件驱动变暗（applySelectionFocus3D，选区变化时调用），
//      连线光晕/粒子由 updateLines 每帧乘系数，LOD 光环由 updateNodeAnimations 乘系数。
// ============================================================
import { appState } from './module0_AppState.js';

// 非直连元素的目标不透明度（28% 半透明）
export const SEL_FOCUS_DIM = 0.28;

// 是否处于选中聚焦状态（仅恰好选中 1 个节点时生效；多选/无选中不聚焦）
export function isSelectionFocusActive() {
  return appState.selectedNodeIds.size === 1;
}

// 节点是否保持不透明：选中节点本身，或直连节点（含"下一步"节点）
function isSelFocusNodeLit(nodeId) {
  if (!nodeId) return false;
  if (appState.selectedNodeIds.has(nodeId)) return true;
  if (appState.connectedNodeIds && appState.connectedNodeIds.has(nodeId)) return true;
  if (appState.connectedStepNodeIds && appState.connectedStepNodeIds.has(nodeId)) return true;
  return false;
}

// 2D 节点透明度系数（1 = 不变暗）
export function getSelFocusNodeAlpha(nodeId) {
  if (!isSelectionFocusActive()) return 1;
  return isSelFocusNodeLit(nodeId) ? 1 : SEL_FOCUS_DIM;
}

// 连线透明度系数：任一端点为直连节点则不变暗；鱼骨线两端 id 为 null → 统一变暗
export function getSelFocusEdgeAlpha(srcId, tgtId) {
  if (!isSelectionFocusActive()) return 1;
  if (isSelFocusNodeLit(srcId) || isSelFocusNodeLit(tgtId)) return 1;
  return SEL_FOCUS_DIM;
}

// 3D LOD 光环站点用（与 2D 节点系数一致）
export function getSelFocusNodeDim3D(nodeId) {
  return getSelFocusNodeAlpha(nodeId);
}

// 材质变暗（捕获基础透明度 _dimBase，恢复时还原原值与原 transparent 标记）
function applyMatDim(mat, factor) {
  if (!mat) return;
  if (mat.userData._dimBase === undefined) {
    mat.userData._dimBase = mat.opacity;
    mat.userData._dimTransparent = mat.transparent;
  }
  mat.opacity = mat.userData._dimBase * factor;
  mat.transparent = factor < 1 ? true : mat.userData._dimTransparent;
}

/**
 * 3D 事件驱动：选区变化时应用/恢复变暗。
 * 覆盖无每帧写入漏斗的材质：节点本体/圆环/名称标签、连线本体/拖尾、鱼骨线特效。
 * 连线光晕(glowTube)与粒子(particlePoints)由 updateLines 每帧乘系数；
 * LOD 光环(glowSphere/glowRing/surfaceGlowSphere)由 updateNodeAnimations 每帧乘系数。
 */
export function applySelectionFocus3D() {
  // 过渡/排列/显隐开关动画期间跳过：避免捕获到动画中间态透明度
  if (appState.transitionActive || appState._arrangeAnimLineControl || appState._lineToggleAnimActive) return;
  const active = isSelectionFocusActive();

  // 节点：本体硬复位（稳态 opacity=1 / 不透明，与折叠、鱼骨淡入的还原值一致），
  // 圆环与名称标签走捕获还原
  for (const [id, obj] of appState.nodeMeshes.entries()) {
    const f = active ? getSelFocusNodeDim3D(id) : 1;
    if (obj.mesh && obj.mesh.material) {
      obj.mesh.material.opacity = f < 1 ? SEL_FOCUS_DIM : 1;
      obj.mesh.material.transparent = f < 1;
    }
    applyMatDim(obj.ring?.material, f);
    applyMatDim(obj.label?.material, f);
  }

  // 普通连线（树/跨层）：本体统一走 setOpacity 漏斗（内部乘变暗系数），
  // _lastBaseOp 记录稳态基础透明度；拖尾 shader 与 DOM 标签按系数恢复/变暗
  for (const it of appState.lineItems) {
    const f = active ? getSelFocusEdgeAlpha(it.line.mesh.userData.startId, it.line.mesh.userData.endId) : 1;
    it.line.setOpacity(it.line._lastBaseOp ?? 1);
    const tp = it.line.trailPointsMerged?.material?.uniforms;
    if (tp) {
      if (it.line._trailDimBase === undefined) it.line._trailDimBase = tp.uOpacity.value;
      tp.uOpacity.value = it.line._trailDimBase * f;
    }
    if (it.line.labelObj && it.line.labelObj.element) {
      it.line.labelObj.element.style.opacity = f < 1 ? String(f) : '';
    }
  }

  // 鱼骨主干连线：无端点 id，统一按 50% 变暗（含光晕/粒子，鱼骨无每帧稳态写入漏斗）
  for (const fit of (appState.fishboneLineItems || [])) {
    const f = active ? SEL_FOCUS_DIM : 1;
    fit.line.setOpacity(fit.line._lastBaseOp ?? 1);
    applyMatDim(fit.line.glowTube?.material, f);
    applyMatDim(fit.line.particlePoints?.material, f);
    const tp = fit.line.trailPointsMerged?.material?.uniforms;
    if (tp) {
      if (fit.line._trailDimBase === undefined) fit.line._trailDimBase = tp.uOpacity.value;
      tp.uOpacity.value = fit.line._trailDimBase * f;
    }
    if (fit.line.labelObj && fit.line.labelObj.element) {
      fit.line.labelObj.element.style.opacity = f < 1 ? String(f) : '';
    }
  }
}
