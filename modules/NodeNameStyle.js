// ============================================================
//  节点名称样式：右键菜单「名称属性」设置项的共享绘制辅助
//  数据存于 node.nameStyle = { fontFamily, bold, underline }
//  fontFamily 为 FONT_OPTIONS 中的 value（'default'/'serif'/'kai'...），
//  兼容旧数据的布尔 font:true（自动映射为 serif）
//  （随树 JSON 持久化）
//  作用范围：2D 节点名文字（2DView/render/node-renderers.js）、
//  3D 名字胶囊纹理（VisualComponents/nodes/label-canvas.js）、
//  2D 名称宽度测量（2DView/shared.js getNodeWidth）
// ============================================================

const SANS_STACK = 'system-ui, sans-serif';

// 名称字体选项：value 存入 nameStyle.fontFamily；stack 为 canvas font 字族
export const NAME_FONT_OPTIONS = [
  { value: 'default', label: '默认字体', stack: SANS_STACK },
  { value: 'serif',   label: '宋体·衬线', stack: 'SimSun, "Songti SC", Georgia, serif' },
  { value: 'kai',     label: '楷体',      stack: 'KaiTi, STKaiti, "AR PL UKai CN", cursive' },
  { value: 'hei',     label: '黑体',      stack: 'SimHei, "PingFang SC", "Microsoft YaHei", sans-serif' },
  { value: 'yahei',   label: '微软雅黑',  stack: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { value: 'mono',    label: '等宽字体',  stack: 'Consolas, Menlo, "Courier New", monospace' },
  { value: 'arial',   label: 'Arial',     stack: 'Arial, Helvetica, sans-serif' },
  { value: 'georgia', label: 'Georgia',   stack: 'Georgia, "Times New Roman", serif' },
  { value: 'comic',   label: '圆体·手写', stack: 'Comic Sans MS, "Yuanti SC", "YouYuan", sans-serif' }
];

// 读取节点名称样式（未设置时返回默认对象；color=null 表示跟随默认配色）
export function getNameStyle(node) {
  return (node && node.nameStyle) || { fontFamily: 'default', bold: false, underline: false, color: null };
}

// 按样式解析字族（兼容旧布尔 font:true → serif）
function resolveFamily(st) {
  const v = st && (st.fontFamily || (st.font === true ? 'serif' : null));
  if (!v || v === 'default') return SANS_STACK;
  const opt = NAME_FONT_OPTIONS.find(o => o.value === v);
  return opt ? opt.stack : SANS_STACK;
}

// 构造 canvas ctx.font 字符串；nodeOrStyle 可传节点对象或 nameStyle 对象
export function buildNameFont(nodeOrStyle, px, baseWeight) {
  const st = nodeOrStyle && nodeOrStyle.nameStyle ? nodeOrStyle.nameStyle : (nodeOrStyle || {});
  const weight = st.bold ? 'bold ' : (baseWeight || '');
  return `${weight}${px}px ${resolveFamily(st)}`;
}

// 名称下划线（canvas 无 text-decoration，按文字实测宽度居中画线）
// cx/cy 为文字中心坐标（textBaseline=middle 布局），px 为字号
export function drawNameUnderline(ctx, text, cx, cy, px, color) {
  if (!text) return;
  const w = ctx.measureText(text).width;
  ctx.save();
  ctx.strokeStyle = color || ctx.fillStyle;
  ctx.lineWidth = Math.max(1, px / 14);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + px * 0.55);
  ctx.lineTo(cx + w / 2, cy + px * 0.55);
  ctx.stroke();
  ctx.restore();
}

// 名称样式 → DOM 内联 css 附加串（连线标签 .line-label 等 DOM 标签用）
export function getNameCssText(nameStyle) {
  const st = nameStyle || {};
  let css = '';
  const opt = st.fontFamily && st.fontFamily !== 'default' ? NAME_FONT_OPTIONS.find(o => o.value === st.fontFamily) : null;
  if (opt) css += `font-family:${opt.stack};`;
  if (st.bold) css += 'font-weight:bold;';
  if (st.underline) css += 'text-decoration:underline;';
  if (st.color) css += `color:${st.color};`;
  return css;
}
