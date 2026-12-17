import { defaultStyle, scaleRanges, type Edits, type PartId } from './bookmarkStudio';

export const swatches = [
  ['原色', ''], ['翡翠绿', '#108259'], ['胭脂', '#ae3143'], ['孔雀绿', '#186a68'],
  ['黛蓝', '#30476f'], ['琥珀', '#b77924'], ['白玉', '#e2ece4'],
];

const namedColors = [
  ...swatches, ['墨绿', '#114839'], ['翠绿', '#108259'], ['翡翠', '#108259'],
  ['朱红', '#bc3429'], ['酒红', '#842741'], ['玫瑰金', '#c78978'], ['天蓝', '#4099cc'],
  ['湖蓝', '#206e88'], ['宝蓝', '#204590'], ['深蓝', '#18345d'], ['粉色', '#ef93aa'],
  ['红', '#c12e32'], ['橙', '#de7632'], ['黄', '#ebc151'], ['绿', '#169150'],
  ['蓝', '#2865ae'], ['紫', '#8054aa'], ['黑', '#272729'], ['白', '#ecebe3'],
  ['金', '#ce9643'], ['银', '#b4c0cb'], ['灰', '#878787'],
];

const targets: Partial<Record<PartId, RegExp>> = {
  bead: /珠|玉石|挂坠(?!绳)|吊坠(?!绳)/,
  tassel: /流苏|穗子?|丝穗/,
  cord: /挂绳|绳子?|丝线/,
  rim: /金属边框|金边|边框|外圈/,
  disk: /底盘|釉面|釉底|底色|圆盘/,
  handle: /书签柄|签柄|手柄|签身/,
  motif: /纹样|图案|莲花|荷花|小鸟|鸟儿|荷叶|花瓣/,
};

export interface EditProposal {
  id: PartId;
  edits: Edits;
  summary: string;
}

export function interpretEdit(request: string, selected: PartId, edits: Edits): EditProposal | string {
  const text = request.trim().replaceAll('％', '%');
  const action = text.split(/[，。；,;]/)
    .filter(part => !/保持|保留|不变|不要改/.test(part))
    .join(' ')
    .replace(/(挂坠|吊坠)(上的?|的)?(?=流苏|挂绳|绳子)/g, '');
  const matches = (Object.keys(targets) as PartId[]).filter(id => targets[id]!.test(action));
  if (matches.length > 1) return '一次请选择一个部件，例如“把挂坠珠子改成翡翠绿”。';
  const id = matches[0] ?? selected;
  if (id === 'shadow' || id === 'paper' || /背景|纸张|投影/.test(action)) return '背景和投影可在图层面板切换显隐。';
  const current = edits[id] ?? defaultStyle;
  const next = { ...current };
  const changes: string[] = [];
  if (/还原|复原|重置/.test(action)) {
    return { id, edits: { ...edits, [id]: defaultStyle }, summary: '还原到初稿' };
  }
  if (/隐藏|去掉|关闭/.test(action)) {
    next.hidden = true;
    changes.push('隐藏图层');
  } else {
    next.hidden = false;
    if (/显示|打开/.test(action)) changes.push('显示图层');
    const targetColor = action.split(/[变改换调染](?:成|为)|[改换](?:一下)?颜色/).pop()!
      .replace(/金属|金边|白玉珠|白色珠|白色的珠|黄铜|黄金边框/g, '');
    const hex = targetColor.match(/#[0-9a-f]{6}\b/i)?.[0];
    const named = namedColors.find(([name]) => targetColor.includes(name));
    if (hex || named) {
      next.tint = hex || named![1];
      changes.push('调整为' + (hex || named![0]));
    }
    const size = action.match(/缩小|减小|变小|小一点|放大|增大|变大|大一点|缩放|大小/);
    if (size) {
      const range = scaleRanges[id];
      if (!range) return '当前可缩放挂坠珠子和纹样，其他部件支持改色与显隐。';
      const percent = action.match(/(\d+)\s*%/);
      const value = percent ? Number(percent[1]) : 10;
      const absolute = /[到至为成]\s*\d+\s*%|缩放|大小/.test(action) && percent;
      next.scale = absolute ? value : current.scale + (/小/.test(size[0]) ? -value : value);
      if (next.scale < range[0] || next.scale > range[1]) return '此图层可调整到 ' + range[0] + '% 至 ' + range[1] + '%。';
      changes.push('缩放至 ' + next.scale + '%');
    }
  }
  if (!changes.length) return '试试“把珠子换成翡翠绿”“流苏改成酒红”或“纹样缩小 20%”。也可输入六位色值。';
  return { id, edits: { ...edits, [id]: next }, summary: changes.join('，') };
}
