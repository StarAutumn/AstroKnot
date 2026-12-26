// ============================================================
//  VisualComponents/projectTransition.js — 项目节点双击切换动画
//  3D：相机快速朝星系核方向前冲（短促推进动画，不真正移动到核心），
//      动画结束后立即切换项目（无黑屏渐变）
//  2D/无场景：直接切换项目
// ============================================================
import * as THREE from 'three';
import { appState } from '../module0_AppState.js';
import { loadProject } from '../TreeData/loadProject.js';
import { showToast } from '../SelectAndEdit/index.js';

const FLY_MS = 480;             // 相机前冲动画时长
const APPROACH_RATIO = 0.35;    // 相机向星系核方向推进的距离比例（只推进一段，不到核心）
const TARGET_SHIFT_RATIO = 0.55; // 注视点向星系核偏移的比例

let _transitioning = false;

const _clamp01 = v => (v < 0 ? 0 : (v > 1 ? 1 : v));
const _easeInQuad = t => t * t;

/**
 * 双击项目节点：执行相机前冲动画并切换项目
 * @param {string} nodeId 项目节点 id（3D 模式下用于定位星系核位置）
 * @param {string} projectId 目标项目 id
 * @param {string} projectName 目标项目名（用于 toast）
 */
export function switchProjectWithTransition(nodeId, projectId, projectName) {
  if (_transitioning) return;
  const target = appState.projects?.find(p => p.id === projectId);
  if (!target) { showToast('对应项目已不存在'); return; }
  if (target.id === appState.currentProjectId) { showToast('已在当前项目中'); return; }
  _transitioning = true;

  // 3D 相机前冲准备：仅 3D 视图且星系节点网格存在时执行
  const cam = appState.camera;
  const controls = appState.controls;
  const meshObj = appState.nodeMeshes?.get(nodeId);
  const canFly = !appState.is2DView && cam && controls && meshObj && meshObj.mesh;

  if (!canFly) {
    loadProject(projectId);
    showToast('已切换到项目: ' + projectName);
    _transitioning = false;
    return;
  }

  const startPos = cam.position.clone();
  const startTarget = controls.target.clone();
  const corePos = new THREE.Vector3();
  meshObj.mesh.getWorldPosition(corePos);  // 星系核 = 节点网格原点
  // 快速推进动画：相机朝星系核方向前冲一段距离，注视点向核偏移，不真正移动到核心
  const endPos = startPos.clone().lerp(corePos, APPROACH_RATIO);
  const endTarget = startTarget.clone().lerp(corePos, TARGET_SHIFT_RATIO);
  const prevControlsEnabled = controls.enabled;
  controls.enabled = false;  // 前冲期间禁止用户拖拽/缩放

  const startTime = performance.now();

  function finishSwitch() {
    // 先还原相机到前冲前的原始视角：
    // loadProject 内部会先 saveCurrentProjectData() 把当前相机写入旧项目，
    // 若不还原，前冲中的临时位置会被持久化，切回来时视角就变了
    cam.position.copy(startPos);
    controls.target.copy(startTarget);
    cam.lookAt(controls.target);
    loadProject(projectId);
    showToast('已切换到项目: ' + projectName);
    controls.enabled = prevControlsEnabled;
    _transitioning = false;
  }

  function step(now) {
    const t = _clamp01((now - startTime) / FLY_MS);
    const e = _easeInQuad(t);
    cam.position.lerpVectors(startPos, endPos, e);
    controls.target.lerpVectors(startTarget, endTarget, e);
    cam.lookAt(controls.target);
    if (t >= 1) {
      finishSwitch();
      return;
    }
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
