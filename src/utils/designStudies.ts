import type { DesignStage, DesignTask } from '../types';
import { colorStudyPsd } from './psdExporter';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from './zipBuilder';

export const studies = [
  {
    taskId: 'task-02', slug: 'earrings', name: '鎏金葡萄花丝耳坠',
    source: '唐葡萄花鸟纹银香囊', original: '/assets/artifact_tang_sachet.jpg',
    master: '/assets/jewelry_tang_sachet.jpg', area: [181, 166, 302, 276],
    brief: '把香囊的镂空感做成一对金色耳坠，下面各垂一颗青玉水滴。缩到耳饰大小，还要看得清葡萄。',
    focus: '葡萄卷枝', locate: '上半球中央有一串倒三角形的葡萄。沿果梗向左追到弯曲的主藤，避开腰箍和外壳。',
    issue: '整面纹样缩小后，枝叶会挤成一团。用一串葡萄和一条卷枝就能认出原型。',
    redraw: '删去背景花鸟与碎叶，果粒改成疏密有序的圆点。主藤连到叶尖，中间留出透光的空隙。',
    motif: '葡萄花丝单元', layout: '让主藤顺着球面弯曲，果串朝下。搭配细耳钩和下垂的玉滴，把视觉重心往下引。',
    prompt: '一对并排悬挂的细金耳钩，暖金色镂空花丝球，葡萄卷枝透雕，每侧一颗浅青玉水滴，米色背景、柔和侧光',
    target: '两颗玉滴', adjust: '浅青玉和米色背景明度接近。把两颗水滴调成翠绿，让视线先落到坠子，再回到金丝。',
    protect: '金耳钩、花丝球、金托和背景', colors: ['浅青玉', '翡翠绿'], swatch: '#339978',
  },
  {
    taskId: 'task-01', slug: 'celadon', name: '莲瓣珐琅冰箱贴与香插',
    source: '南宋龙泉窑粉青釉刻莲瓣纹碗', original: '/assets/artifact_celadon.jpg',
    master: '/assets/concept_celadon_a.jpg', area: [144, 246, 292, 361],
    brief: '用青瓷碗上的莲瓣设计冰箱贴和香插。一个竖着看，一个俯着看，两件摆在一起要像一套。',
    focus: '相邻莲瓣', locate: '沿碗腹找出正面的尖瓣，保留两侧相邻的半瓣，观察瓣尖的高低差。',
    issue: '碗腹有弧度，两侧的花瓣会变窄。直接平铺会让冰箱贴看起来偏向一边。',
    redraw: '扶正主瓣中轴，补齐两边轮廓，内外两圈错开半瓣。用细金线收边，让每瓣都能单独填釉。',
    motif: '同心莲瓣纹', layout: '冰箱贴用圆形金属外框围住莲瓣，香插把外圈花瓣展开，用花心承接插孔。',
    prompt: '圆形金属莲瓣冰箱贴靠立在左，莲花香插平放在右，粉青珐琅配暖金掐丝，浅色石台、自然光',
    target: '莲瓣釉面', adjust: '柔光下的粉青釉容易和金边混在一起。增加青绿色的饱和度，让花瓣层次更清楚。',
    protect: '花心、金属轮廓和石台', colors: ['粉青釉', '碧青釉'], swatch: '#59b4a0',
  },
  {
    taskId: 'task-03', slug: 'tea', name: '青绿山水茶具礼盒',
    source: '北宋青绿山水长卷意象', original: '/assets/artifact_landscape_tea.jpg',
    master: '/assets/concept_landscape_tea.jpg', area: [60, 63, 256, 278],
    brief: '把长卷铺到一壶两杯上。茶具摆在一起像一段山水，收起来时，盒盖也能呼应它。',
    focus: '层叠山脊', locate: '沿左侧近峰向右上方的远峰取景，保留一高一低的山脊和中间的谷口。',
    issue: '长卷缩到杯身，密集的皴笔容易糊成色块。山脊的起伏比山石细节更容易辨认。',
    redraw: '取山峰、谷底和转折点，连成三组疏密不同的曲线。给近山留出着色面，远山只留轮廓。',
    motif: '连续山形纹', layout: '主峰落在壶腹正面，避开壶嘴与壶把。两只杯子延续低处的山势，盒盖只取一道金线。',
    prompt: '一把圆腹青绿茶壶与两只小杯，器身环绕青绿山水，后方深蓝闭盖礼盒配金色山脊线，石台暖光',
    target: '壶杯山色', adjust: '深色釉下远近山的差别偏弱。提亮器身的石青，让青蓝色山峰从深色山脚里浮出来。',
    protect: '壶型、杯口、深蓝礼盒与台面', colors: ['青绿山色', '明亮石青'], swatch: '#1e8eb5',
  },
  {
    taskId: 'task-04', slug: 'box', name: '青瓷莲纹烫金礼盒',
    source: '南宋龙泉窑粉青釉刻莲瓣纹碗', original: '/assets/artifact_celadon.jpg',
    master: '/assets/packaging_celadon.jpg', area: [99, 229, 346, 361],
    brief: '为青瓷纪念章做一套天地盖礼盒。让人看到盒面，就能联想到里面的青瓷莲纹。',
    focus: '碗腹莲瓣带', locate: '横向取碗身中段的整排莲瓣，记录外侧花瓣向两边倾斜的角度。',
    issue: '碗腹的整圈重复纹样搬到方盒上会太满。取一组向外舒展的莲瓣，能给落款腾出空间。',
    redraw: '把竖向莲瓣向左右打开，补两条弧线作茎。去掉细碎釉纹，保留适合烫金的花瓣外沿。',
    motif: '侧展金线莲花', layout: '把花头放在盒盖右侧，茎从下缘引入，左上留白放小印。打开的底盒放在右边展示瓷章。',
    prompt: '青瓷色特种纸天地盖礼盒，盒盖烫金荷花线描，右侧米白缎面内衬托住圆形青瓷章，柔和日光',
    target: '盒盖纸色', adjust: '浅纸上的烫金细线容易被光吃掉。加深盒盖青色，检查花瓣轮廓和留白的比例。',
    protect: '金线、瓷章、底盒与米白内衬', colors: ['粉青纸', '孔雀青纸'], swatch: '#146365',
  },
  {
    taskId: 'task-real-liangzhu-01', slug: 'jade', name: '良渚青玉镇纸与黄铜书签',
    source: '良渚文化神人兽面纹玉琮', original: '/assets/real_liangzhu_artifact.jpg',
    master: '/assets/real_liangzhu_concept.jpg', area: [157, 207, 328, 332],
    brief: '把玉琮上的兽面纹做成镇纸和书签。两件都用长条构图，细窄的书签也要看得出双眼。',
    focus: '兽面双眼', locate: '以玉琮转角为中轴，同时取两侧眼圈、眉线与中间的鼻梁折线。',
    issue: '兽面分布在两个平面上，照着照片描会把双眼挤到中间。先按转角展开，再确定眼距。',
    redraw: '以鼻梁为中线展开左右两面，眼圈统一为同心圆，把眉部短线归并成连续的直角折线。',
    motif: '横向兽面纹', layout: '镇纸沿长轴展开兽面，用浅浮雕保留双眼。书签抽掉大块底面，以连续的铜条连接折线。',
    prompt: '横向长方青玉镇纸置于黄铜底座，旁边平放镂空黄铜书签，同一组兽面双眼与折线，暖色台面',
    target: '镇纸玉面', adjust: '暖光让玉和铜都偏黄。给玉面补一点清透的青色，让两件材质一眼可以分辨。',
    protect: '兽面线条、黄铜底座与镂空书签', colors: ['暖白玉', '浅水青玉'], swatch: '#9cbfa1',
  },
] as const;

export type Study = typeof studies[number];
export type Finish = 'main' | 'accent';

export function studyFor(task: DesignTask) {
  return studies.find(item => item.taskId === task.id && item.original === task.artifactImage);
}

export function studyUrl(study: Study, stage?: DesignStage) {
  return '/demo/design?project=' + study.slug + (stage ? '&stage=' + stage : '');
}

export function studyImages(study: Study, finish: Finish) {
  const prefix = '/assets/studies/' + study.slug + '-';
  return {
    source: study.original,
    focus: prefix + 'focus.webp',
    motif: prefix + 'motif.webp',
    sketch: prefix + 'sketch.webp',
    main: prefix + 'main.webp',
    accent: prefix + 'accent.webp',
    final: prefix + finish + '.webp',
    detail: prefix + finish + '-detail.webp',
  };
}

// Saved projects can still reference the original sample pack. Resolve only those
// placeholders for preview/export, leaving uploaded artwork and history intact.
export function previewForCanvas(task: DesignTask, master?: string): DesignTask {
  const study = studyFor(task);
  if (!study || master !== study.master) return task;
  const images = studyImages(study, 'main');
  const sample = (url: string, name: string) => url?.startsWith('/assets/') && url.endsWith('.jpg') && url.includes(name);
  return {
    ...task,
    lineartImage: sample(task.lineartImage, 'lineart') ? images.motif : task.lineartImage,
    inpaintAfterImage: sample(task.inpaintAfterImage, 'inpaint') ? images.accent : task.inpaintAfterImage,
    multiviewImage: sample(task.multiviewImage, 'multiview') ? images.sketch : task.multiviewImage,
    packagingImage: sample(task.packagingImage, 'packaging') && task.packagingImage !== master
      ? images.detail : task.packagingImage,
  };
}

export async function exportStudy(study: Study, finish: Finish) {
  const images = studyImages(study, finish);
  const color = study.colors[finish === 'main' ? 0 : 1];
  const files = [
    ['01-原图局部', images.focus], ['02-重绘纹样', images.motif], ['03-构图草图', images.sketch],
    ['04-定稿-' + color, images.final], ['05-局部-' + color, images.detail],
  ];
  const entries = await Promise.all(files.map(async ([label, url]) => {
    const data = await fetchImageAsBytes(url);
    if (!data) throw new Error('Missing study image');
    return { name: label + url.slice(url.lastIndexOf('.')), data };
  }));
  const notes = [
    study.name + ' · 博韵云创工艺设计稿', '原型　' + study.source, '取样　' + study.focus,
    study.redraw, study.layout, '初稿提示词　' + study.prompt,
    '定稿　' + study.target + ' · ' + color, '保留　' + study.protect,
  ].join('\n');
  const layerName = study.target + ' · ' + study.colors[1];
  const psd = await colorStudyPsd(images.main, images.accent, layerName, finish === 'accent');
  const zip = buildZipBlob([...entries, { name: '设计说明.txt', data: notes }, { name: '06-局部调色.psd', data: psd }]);
  triggerBlobDownload(zip, study.name + '-' + color + '.zip');
}
