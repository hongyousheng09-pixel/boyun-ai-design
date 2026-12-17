import { useEffect, useRef } from 'react';
import { Archive, BookOpen, Files, Layers, ScanLine } from 'lucide-react';
import type { AIModelConfig, ConceptVariant, DesignStage, DesignTask } from '../types';
import { DesignExecution, type ExecutionScript, type ExecutionStep } from './DesignExecution';
import { ModelBrandIcon } from './ModelBrandIcon';

interface ProjectReplayProps {
  task: DesignTask;
  master?: ConceptVariant;
  stage: DesignStage;
  title: string;
  models: AIModelConfig[];
  onClose: () => void;
}

interface ReplayStep extends ExecutionStep {
  image?: string;
  caption?: string;
}

interface ReplayScript extends ExecutionScript {
  input: string;
  inputLabel: string;
  steps: ReplayStep[];
}

function projectScript({ task, master, stage, models }: ProjectReplayProps): ReplayScript {
  const profile = task.consistency;
  const main = master?.image || task.artifactImage;
  const model = master?.modelId || 'jimeng';
  const engine = models.find(item => item.id === model)?.shortName || model;
  const colors = profile.colorPalette.map(color => color.name).join('、');
  const pins = task.elementPins?.map(pin => pin.label).join('、');
  const focus = pins || profile.motifPlacement;
  const vision = { tool: '豆包视觉', icon: <ModelBrandIcon providerId="doubao" /> };
  const writer = { tool: 'DeepSeek', icon: <ModelBrandIcon providerId="deepseek" /> };
  const library = { tool: '设计知识库', icon: <BookOpen size={16} /> };
  const photoshop = { tool: 'Photoshop', icon: <span className="execution-ps">Ps</span> };
  const generator = { tool: engine, icon: <ModelBrandIcon providerId={model} /> };

  if (stage === 'lineart') {
    return {
      input: task.artifactImage, inputLabel: '原型图',
      request: '请从「' + task.artifactName + '」中提取线稿，用于' + task.category + '设计。',
      plan: '先读图定位主体和关键纹饰，再对照项目要求分离轮廓与细线，最后检查线条是否连贯。',
      steps: [
        {
          ...vision, title: '读取原型与标注', active: '正在定位轮廓与纹样',
          summary: task.museum + ' → ' + task.artifactName,
          detail: '读取原图，分开主体、背景和纹饰。' + (pins ? '优先处理设计师标注的' + pins + '。' : '结合成品布局定位需要保留的细节。'),
          duration: 2400,
        },
        {
          ...library, title: '匹配工艺与纹样', active: '正在核对项目的材质和设计约束',
          summary: task.category + ' · ' + task.materials.join('、'),
          detail: '按「' + task.category + '」参考项目工艺，保留可用于以下布局的线条：' + profile.motifPlacement + '。',
          duration: 2500,
        },
        {
          ...writer, title: '编写提线提示词', active: '正在整理轮廓和细节要求',
          summary: '原图与设计标注 → 提线提示词',
          detail: '以' + task.artifactName + '为参考，按原图比例勾勒外轮廓，去掉背景、光斑与投影。重点保留' + focus + '，线条清晰，便于后续上色。',
          duration: 3500,
        },
        {
          tool: 'Illustrator', icon: <ScanLine size={16} />, title: '提取与校对线稿', active: '正在描摹主轮廓，清理杂线',
          summary: '主体边缘与细节 → 线稿预览',
          detail: '按轮廓和纹样分别描摹，检查交叉线、断点和空隙。将线稿与原图对齐，供设计师复核。',
          image: task.lineartImage, caption: '线稿预览', duration: 3400,
        },
      ],
      result: '线稿回放完成，返回画布可对照原图和提取结果。',
    };
  }
  if (stage === 'concept') {
    return {
      input: task.lineartImage || task.artifactImage, inputLabel: task.lineartImage ? '线稿' : '原型图',
      request: '基于「' + task.artifactName + '」开发' + task.category + '，请给出构图、材质与配色方案。',
      plan: '对照线稿和工艺要求，选取参考配色，编写生图提示词，再按项目记录的模型演示生成主方案。',
      steps: [
        {
          ...vision, title: '读取设计骨架', active: '正在读取轮廓比例和纹样位置',
          summary: task.artifactName + ' → 产品轮廓',
          detail: '沿用项目指定的轮廓：' + profile.silhouette + '。纹样布局：' + profile.motifPlacement + '。', duration: 2600,
        },
        {
          ...library, title: '检索材质与配色', active: '正在匹配产品工艺',
          summary: task.category + ' → ' + colors, detail: '参考' + task.materials.join('、') + '的表面处理。采用' + profile.materialFinish + '，搭配' + colors + '。', duration: 2400,
        },
        {
          ...writer, title: '整理生图提示词', active: '正在合并线稿特征和设计要求',
          summary: '项目提示词 → ' + engine, detail: master?.prompt || task.brief, duration: 3900,
        },
        {
          ...generator, title: '生成概念图', active: '正在提交参考素材并查询生成进度',
          summary: '参考图与提示词 → ' + (master?.title || '主方案'),
          detail: '按' + (master?.aspectRatio || '项目比例') + '构图，参考' + profile.motifPlacement + '。结合项目中的 ' + task.concepts.length + ' 个候选方案，展示当前主方案。',
          image: main, caption: master?.title || '主方案', duration: 3900,
        },
      ],
      result: '概念图回放完成。返回画布可对照各个候选方案。',
    };
  }
  if (stage === 'deepen') {
    const steps: ReplayStep[] = [{
      ...vision, title: '锁定主方案特征', active: '正在核对主方案与一致性要求',
      summary: master?.title || task.title, detail: '保持' + (profile.immutableElements.join('、') || profile.silhouette) + '。沿用' + colors + '的配色。', duration: 2600,
    }];
    if (task.inpaintAfterImage) steps.push({
      ...photoshop, title: '局部精修', active: '正在分离材质选区，匹配原始光影',
      summary: '主方案 → 局部调整稿', detail: '按「' + profile.materialFinish + '」调整局部表面质感，用选区限制修改范围，复核纹样与原有轮廓。',
      image: task.inpaintAfterImage, caption: '局部调整稿', duration: 3200,
    });
    if (task.multiviewImage) steps.push({
      ...generator, title: '生成同源多视图', active: '正在按主方案排布不同视角',
      summary: '主方案与结构描述 → 多视图', detail: '以' + profile.silhouette + '为结构参考，固定主体和纹样位置，逐个切换观察角度，核对侧面厚度和装配关系。',
      image: task.multiviewImage, caption: '同源多视图', duration: 3600,
    });
    if (task.packagingImage) steps.push({
      tool: '即梦', icon: <ModelBrandIcon providerId="jimeng" />, title: '延展包装', active: '正在将主纹样延展至包装',
      summary: '纹样与配色 → 包装效果图',
      detail: '参考' + task.artifactName + '的纹样，用' + colors + '统一外包装和内衬。提交主方案参考图，取回包装预览。',
      image: task.packagingImage, caption: '包装效果图', duration: 3200,
    });
    return {
      input: main, inputLabel: '主方案', steps,
      request: '请深化「' + task.title + '」，保留主方案的轮廓、颜色和工艺细节。',
      plan: steps.map(item => item.title).join('，再') + '。逐张对照原方案，检查设计一致性。',
      result: '深化回放完成，返回画布可查看各项成果。',
    };
  }
  const cover = task.packagingImage || task.multiviewImage || main;
  const deliverables = [
    task.lineartImage && '线稿', master?.image && '概念图', task.inpaintAfterImage && '精修图',
    task.multiviewImage && '多视图', task.packagingImage && '包装效果图',
  ].filter(Boolean).join('、');
  return {
    input: main, inputLabel: '主方案',
    request: '整理「' + task.title + '」的交付资料，准备可复用的项目案例。',
    plan: '核对项目版本，清点设计成果，整理提示词与工艺信息。展示归档预览，等待设计师确认。',
    steps: [
      {
        tool: '项目档案', icon: <Files size={16} />, title: '核对版本', active: '正在检查在档设计版本',
        summary: task.code + ' · ' + task.versions.length + ' 个版本',
        detail: '按项目编号核对「' + task.artifactName + '」的设计记录。' + (task.versions.map(item => item.version + ' ' + item.title).join('、') || '以当前画布为准。'), duration: 2800,
      },
      {
        tool: '交付助手', icon: <Layers size={16} />, title: '整理交付清单', active: '正在汇总项目文件',
        summary: '项目成果 → 交付清单', detail: '按阶段整理' + (deliverables || '项目资料') + '。关联' + task.museum + '的原型信息与' + task.category + '的制作要求。',
        image: cover, caption: '交付预览', duration: 2900,
      },
      {
        ...writer, title: '编写复用说明', active: '正在提取参考图与设计参数',
        summary: engine + ' · ' + (master?.aspectRatio || '项目画幅'), detail: '附上主方案提示词、配色和材质说明。复用时重点核对' + profile.motifPlacement + '及' + profile.materialFinish + '。',
        duration: 2500,
      },
      {
        tool: '设计知识库', icon: <Archive size={16} />, title: '预览归档范围', active: '正在核对授权范围',
        summary: task.authScope === 'project_only' ? '仅限本项目' : '企业可共享',
        detail: '关联原图、方案、项目版本与工艺信息。当前为归档预览，正式导出或共享由设计师在画布中确认。', duration: 2300,
      },
    ],
    result: '清单预览完成。返回画布可选择交付文件和共享范围。',
  };
}

export function ProjectReplay(props: ProjectReplayProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const script = projectScript(props);
  const { task, title, onClose } = props;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="bookmark-studio project-replay" aria-label="项目过程回放" onCancel={onClose}>
    <DesignExecution
      title={title + ' · ' + task.title}
      backLabel="返回画布"
      script={script}
      onBack={onClose}
      onFinish={onClose}
      attachments={script.input && <span><img src={script.input} alt="" />{script.inputLabel}</span>}
    >
      {({ finished, progress, done }) => {
        const active = script.steps[finished];
        const previous = script.steps.slice(0, finished).reverse().find(step => step.image);
        const output = active?.image && progress > .2 ? active : previous;
        const image = output?.image || script.input;
        const revealing = output && output === active;
        return <>
          <h2>{output?.caption || script.inputLabel}</h2>
          <div className="execution-art is-ready">
            {image && <img src={image} alt={output?.caption || script.inputLabel}
              style={{ filter: revealing ? 'blur(' + 14 * (1 - progress) ** 2 + 'px)' : 'none' }} />}
          </div>
          <div className="execution-delivery">
            <b>{done ? '回放结束，即将返回画布' : active?.title || (finished ? '汇总设计成果' : '梳理设计要求')}</b>
            <progress aria-label="阶段回放进度" max={script.steps.length} value={finished + progress} />
            <p>{task.artifactName}</p>
          </div>
        </>;
      }}
    </DesignExecution>
  </dialog>;
}
