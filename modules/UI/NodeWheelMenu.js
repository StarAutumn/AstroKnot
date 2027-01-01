// ============================================================
//  UI/NodeWheelMenu.js — 2D/3D 单选节点轮盘快捷按钮
//  围绕当前单选节点顺时针排列：新建子节点 / 新建下一步节点 /
//  变成子节点 / 变成下一步节点
// ============================================================
import * as THREE from 'three';
import { appState } from '../module0_AppState.js';
import {
  createNodeInProject, getNextGlobalChildName, getNextChildName
} from '../MoveMode/move-mode/node-factory.js';
import { startConvertChildMode } from '../module8_ContextMenu.js';
import { canvas as canvas2D, transform as transform2D, nodeHitAreas } from '../2DView/shared.js';

const WHEEL_ITEMS = [
  {
    action: 'addChild',
    label: '新建子节点',
    pos: 'right',
    angle: 0,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="5.5"/><path d="M17.5 12.5v7M14 16h7"/></svg>'
  },
  {
    action: 'addNext',
    label: '新建下一步节点',
    pos: 'bottom',
    angle: 90,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14.5h11M10.5 10l4.5 4.5-4.5 4.5"/><path d="M17.5 4v7M14 7.5h7"/></svg>'
  },
  {
    action: 'convertChild',
    label: '变成子节点',
    pos: 'left',
    angle: 180,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4v8a4 4 0 0 0 4 4h7"/><path d="M13 13l4 3-4 3"/></svg>'
  },
  {
    action: 'convertNext',
    label: '变成下一步节点',
    pos: 'top',
    angle: -90,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h6a3 3 0 0 1 3 3v6"/><path d="M10 12l3 3 3-3"/><path d="M18 4v5M15.5 6.5h5"/></svg>'
  }
];

let rootEl = null;
let ringEl = null;
let itemEls = [];
let isVisible = false;
let rafId = 0;
let lastX = NaN, lastY = NaN, lastR = NaN;

// 复用的 3D 投影临时对象
const _worldPos = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _edgeWorld = new THREE.Vector3();

function _ensureDom() {
  if (rootEl) return;
  rootEl = document.createElement('div');
  rootEl.id = 'nodeWheelMenu';
  rootEl.className = 'node-wheel-menu';
  ringEl = document.createElement('div');
  ringEl.className = 'node-wheel-ring';
  rootEl.appendChild(ringEl);

  itemEls = WHEEL_ITEMS.map((item, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'node-wheel-item pos-' + item.pos;
    wrap.dataset.action = item.action;
    wrap.style.setProperty('--i', String(idx));

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'node-wheel-btn';
    btn.setAttribute('data-tooltip', item.label);
    btn.setAttribute('aria-label', item.label);
    btn.innerHTML = item.icon;

    const label = document.createElement('span');
    label.className = 'node-wheel-label';
    label.textContent = item.label;

    wrap.appendChild(btn);
    wrap.appendChild(label);

    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      _runAction(item.action);
    });
    rootEl.appendChild(wrap);
    return wrap;
  });

  document.body.appendChild(rootEl);
}

function _getSingleSelectedId() {
  if (!appState.selectedNodeIds || appState.selectedNodeIds.size !== 1) return null;
  const last = appState.lastSelectedNodeId;
  if (last && appState.selectedNodeIds.has(last)) return last;
  return [...appState.selectedNodeIds][0] || null;
}

function _isContextMenuOpen() {
  for (const id of ['nodeContextMenu', 'blankContextMenu', 'itemContextMenu']) {
    const el = document.getElementById(id);
    if (el && el.style.display && el.style.display !== 'none') return true;
  }
  return false;
}

/** 2D：根据渲染命中区计算节点屏幕中心与包围半径 */
function _compute2D(id) {
  if (!canvas2D) return null;
  const area = nodeHitAreas.find(a => a && a.id === id);
  if (!area) return null;
  const tf = appState.view2DTransform || transform2D;
  if (!tf) return null;
  const rect = canvas2D.getBoundingClientRect();
  const cx = area.x + area.width / 2;
  const cy = area.y + area.height / 2;
  const x = rect.left + canvas2D.width / 2 + tf.offsetX + cx * tf.scale;
  const y = rect.top + canvas2D.height / 2 + tf.offsetY + cy * tf.scale;
  const halfDiag = Math.hypot(area.width, area.height) / 2 * tf.scale;
  const radius = Math.max(68, Math.min(160, halfDiag + 30));
  return { x, y, radius };
}

/** 3D：投影节点世界坐标到屏幕，按节点屏幕半径计算轮盘半径 */
function _compute3D(id) {
  const obj = appState.nodeMeshes.get(id);
  const cam = appState.camera;
  if (!obj || !obj.mesh || !cam) return null;
  if (obj.visible === false || obj.mesh.visible === false) return null;
  const rect = appState.renderer?.domElement?.getBoundingClientRect();
  if (!rect) return null;

  obj.mesh.getWorldPosition(_worldPos);
  cam.getWorldDirection(_camDir);
  _projVec.subVectors(_worldPos, cam.position);
  const dist = _projVec.length();
  if (dist <= 0.01 || _projVec.dot(_camDir) <= 0) return null;

  _projVec.copy(_worldPos).project(cam);
  if (_projVec.z < -1 || _projVec.z > 1) return null;
  const x = (_projVec.x * 0.5 + 0.5) * rect.width + rect.left;
  const y = (-_projVec.y * 0.5 + 0.5) * rect.height + rect.top;

  // 沿相机右方向偏移一个节点半径，投影得到节点屏幕半径
  _camRight.setFromMatrixColumn(cam.matrixWorld, 0).normalize();
  const scale = obj.mesh.scale?.x || appState.nodeMap.get(id)?.sizeScale || 1;
  const nodeRadius = (appState.NODE_RADIUS || 0.5) * scale;
  const node = appState.nodeMap.get(id);
  const visualRadius = node && node.linkedProjectId ? nodeRadius * 2.4 : nodeRadius;
  _edgeWorld.copy(_worldPos).addScaledVector(_camRight, visualRadius * 1.05);
  _projVec.copy(_edgeWorld).project(cam);
  const ex = (_projVec.x * 0.5 + 0.5) * rect.width + rect.left;
  const ey = (-_projVec.y * 0.5 + 0.5) * rect.height + rect.top;
  const screenR = Math.hypot(ex - x, ey - y);
  const radius = Math.max(70, Math.min(160, screenR + 42));
  return { x, y, radius };
}

function _show() {
  if (isVisible) return;
  isVisible = true;
  rootEl.classList.add('show');
}

function _hide() {
  if (!isVisible) return;
  isVisible = false;
  rootEl.classList.remove('show');
  lastX = lastY = lastR = NaN;
}

function _updatePosition(x, y, radius) {
  if (x === lastX && y === lastY && radius === lastR) return;
  lastX = x; lastY = y; lastR = radius;
  rootEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  const d = (radius * 2).toFixed(1) + 'px';
  ringEl.style.width = d;
  ringEl.style.height = d;
  for (let i = 0; i < WHEEL_ITEMS.length; i++) {
    const item = WHEEL_ITEMS[i];
    const rad = item.angle * Math.PI / 180;
    const dx = Math.cos(rad) * radius;
    const dy = Math.sin(rad) * radius;
    itemEls[i].style.left = dx.toFixed(1) + 'px';
    itemEls[i].style.top = dy.toFixed(1) + 'px';
  }
}

function _tick() {
  rafId = requestAnimationFrame(_tick);
  const id = _getSingleSelectedId();
  if (!id || appState.convertChildMode || appState.connectionMode ||
      appState.arrangeAnim2DActive || appState._viewTransitioning ||
      _isContextMenuOpen()) {
    _hide();
    return;
  }
  const geo = appState.is2DView ? _compute2D(id) : _compute3D(id);
  if (!geo || geo.x < -20 || geo.y < -20 ||
      geo.x > window.innerWidth + 20 || geo.y > window.innerHeight + 20) {
    _hide();
    return;
  }
  _show();
  _updatePosition(geo.x, geo.y, geo.radius);
}

function _runAction(action) {
  const id = _getSingleSelectedId();
  if (!id) return;
  const node = appState.nodeMap.get(id);
  if (!node) return;

  if (action === 'addChild') {
    const childName = getNextGlobalChildName();
    createNodeInProject({
      name: childName, desc: '自定义节点', sizeScale: 1.0,
      parentId: id, offsetX: 160, offsetY: 10
    });
    return;
  }
  if (action === 'addNext') {
    const nextName = getNextChildName(node, /^下一步(\d+)$/, '下一步');
    createNodeInProject({
      name: nextName, desc: '自定义节点', sizeScale: 1.0,
      parentId: id, offsetX: 0, offsetY: 60, isStepFlow: true
    });
    return;
  }
  if (action === 'convertChild') {
    _hide();
    startConvertChildMode(id, false);
    return;
  }
  if (action === 'convertNext') {
    _hide();
    startConvertChildMode(id, true);
  }
}

export function initNodeWheelMenu() {
  if (rafId) return;
  _ensureDom();
  rafId = requestAnimationFrame(_tick);
}
