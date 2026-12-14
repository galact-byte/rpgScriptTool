import type { EventCommandDTO } from "../../../bindings/rpgScriptTool/internal/model/models";

/** RPG Maker 风格指令面板：分组 + 构建器 */
export type CmdTemplate = {
  code: number;
  label: string;
  group: string;
  /** 插入的指令序列（可含续行/结束块） */
  build: () => EventCommandDTO[];
};

/** 与 internal/eventview/codes.go 对齐的 RPG Maker MZ 指令中文名 */
export const CODE_LABEL: Record<number, string> = {
  0: "结束",
  // 消息
  101: "显示文字",
  102: "显示选项",
  103: "数值输入处理",
  104: "物品选择处理",
  105: "显示滚动文字",
  108: "注释",
  109: "跳过",
  // 流程
  111: "条件分歧",
  112: "循环",
  113: "跳出循环",
  115: "中止事件处理",
  117: "公共事件",
  118: "标签",
  119: "跳转至标签",
  // 开关 / 变量
  121: "开关操作",
  122: "变量操作",
  123: "独立开关操作",
  124: "计时器操作",
  // 角色 / 队伍
  125: "增减金钱",
  126: "增减物品",
  127: "增减武器",
  128: "增减防具",
  129: "队伍管理",
  132: "战斗 BGM 变更",
  133: "胜利 ME 变更",
  134: "保存禁止",
  135: "菜单禁止",
  136: "遇敌禁止",
  137: "整队禁止",
  138: "窗口色调变更",
  139: "失败 ME 变更",
  140: "乘船 BGM 变更",
  // 移动
  201: "场所移动",
  202: "设置载具位置",
  203: "设置事件位置",
  204: "地图滚动",
  205: "设置移动路线",
  206: "载具乘降",
  // 角色外观
  211: "更改透明状态",
  212: "显示动画",
  213: "显示气球图标",
  214: "暂时消除事件",
  216: "更改队列行进",
  217: "集合队伍成员",
  // 画面
  221: "淡出画面",
  222: "淡入画面",
  223: "更改画面色调",
  224: "闪烁画面",
  225: "震动画面",
  230: "等待",
  231: "显示图片",
  232: "移动图片",
  233: "旋转图片",
  234: "更改图片色调",
  235: "消除图片",
  236: "设置天气效果",
  // 音频视频
  241: "播放 BGM",
  242: "淡出 BGM",
  243: "保存 BGM",
  244: "恢复 BGM",
  245: "播放 BGS",
  246: "淡出 BGS",
  249: "播放 ME",
  250: "播放 SE",
  251: "停止 SE",
  261: "播放影像",
  // 场景控制
  281: "更改地图名称显示",
  282: "更改图块组",
  283: "更改战斗背景",
  284: "更改远景",
  285: "获取位置信息",
  // 战斗
  301: "战斗处理",
  302: "商店处理",
  303: "名字输入处理",
  // 角色数据
  311: "增减 HP",
  312: "增减 MP",
  313: "更改状态",
  314: "完全恢复",
  315: "增减经验值",
  316: "增减等级",
  317: "增减能力值",
  318: "增减技能",
  319: "更改装备",
  320: "更改名字",
  321: "更改职业",
  322: "更改角色图像",
  323: "更改载具图像",
  324: "更改昵称",
  325: "更改简介",
  326: "增减 TP",
  // 敌方
  331: "增减敌方 HP",
  332: "增减敌方 MP",
  333: "更改敌方状态",
  334: "敌方完全恢复",
  335: "敌方出现",
  336: "敌方变身",
  337: "显示战斗动画",
  339: "强制战斗行动",
  340: "中止战斗",
  342: "增减敌方 TP",
  // 场景
  351: "打开菜单画面",
  352: "打开存档画面",
  353: "游戏结束",
  354: "返回标题画面",
  // 系统
  355: "脚本",
  356: "插件命令",
  357: "插件命令(MZ)",
  // 续行 / 分支
  401: "文字续行",
  402: "当选择",
  403: "当取消",
  404: "选项结束",
  405: "滚动文字",
  408: "注释续行",
  411: "否则",
  412: "分歧结束",
  413: "以上反复",
  505: "移动路线",
  601: "胜利时",
  602: "逃跑时",
  603: "失败时",
  605: "商店物品",
  655: "脚本续行",
  657: "插件命令续行",
};

export function cmdLabel(code: number): string {
  return CODE_LABEL[code] || `指令${code}`;
}

const audio = (name = "", volume = 90, pitch = 100, pan = 0) => ({
  name,
  volume,
  pitch,
  pan,
});

const emptyEnd = (): EventCommandDTO => ({ code: 0, indent: 0, parameters: [] });

/** 移动路线步骤目录 */
export const ROUTE_STEPS: { code: number; label: string; params?: unknown[] }[] = [
  { code: 1, label: "向下移动" },
  { code: 2, label: "向左移动" },
  { code: 3, label: "向右移动" },
  { code: 4, label: "向上移动" },
  { code: 5, label: "向左下移动" },
  { code: 6, label: "向右下移动" },
  { code: 7, label: "向左上移动" },
  { code: 8, label: "向右上移动" },
  { code: 9, label: "随机移动" },
  { code: 10, label: "接近玩家" },
  { code: 11, label: "远离玩家" },
  { code: 12, label: "前进一步" },
  { code: 13, label: "后退一步" },
  { code: 14, label: "跳跃", params: [0, 0] },
  { code: 15, label: "等待", params: [60] },
  { code: 16, label: "朝向下方" },
  { code: 17, label: "朝向左方" },
  { code: 18, label: "朝向右方" },
  { code: 19, label: "朝向上方" },
  { code: 20, label: "右转 90°" },
  { code: 21, label: "左转 90°" },
  { code: 22, label: "后转 180°" },
  { code: 23, label: "随机转向 90°" },
  { code: 24, label: "随机方向" },
  { code: 25, label: "朝向玩家" },
  { code: 26, label: "背向玩家" },
  { code: 27, label: "开关 ON", params: [1] },
  { code: 28, label: "开关 OFF", params: [1] },
  { code: 29, label: "更改移动速度", params: [4] },
  { code: 30, label: "更改移动频度", params: [3] },
  { code: 31, label: "步行动画 ON" },
  { code: 32, label: "步行动画 OFF" },
  { code: 33, label: "踏步动画 ON" },
  { code: 34, label: "踏步动画 OFF" },
  { code: 35, label: "固定朝向 ON" },
  { code: 36, label: "固定朝向 OFF" },
  { code: 37, label: "穿透 ON" },
  { code: 38, label: "穿透 OFF" },
  { code: 39, label: "透明 ON" },
  { code: 40, label: "透明 OFF" },
  { code: 41, label: "更改图像", params: ["", 0] },
  { code: 42, label: "更改不透明度", params: [255] },
  { code: 43, label: "更改合成方式", params: [0] },
  { code: 44, label: "播放 SE", params: [audio("Move1", 90, 100, 0)] },
  { code: 45, label: "脚本", params: [""] },
];

export const ROUTE_STEP_LABEL: Record<number, string> = Object.fromEntries(
  ROUTE_STEPS.map((r) => [r.code, r.label])
);

/** 气球图标（RMMZ 默认 1–15 + 用户自定义可填 ID） */
export const BALLOON_ICONS: { id: number; name: string }[] = [
  { id: 1, name: "惊叹 !" },
  { id: 2, name: "疑问 ?" },
  { id: 3, name: "音乐符" },
  { id: 4, name: "爱心" },
  { id: 5, name: "愤怒" },
  { id: 6, name: "汗" },
  { id: 7, name: "纠结" },
  { id: 8, name: "沉默 …" },
  { id: 9, name: "灯泡" },
  { id: 10, name: "Zzz" },
  { id: 11, name: "用户1" },
  { id: 12, name: "用户2" },
  { id: 13, name: "用户3" },
  { id: 14, name: "用户4" },
  { id: 15, name: "用户5" },
];

export function defaultMoveRoute(characterId = -1): EventCommandDTO[] {
  const list = [
    { code: 4, parameters: [] as unknown[] }, // 向上
    { code: 0, parameters: [] as unknown[] },
  ];
  const route = { list, repeat: false, skippable: false, wait: true };
  const head: EventCommandDTO = {
    code: 205,
    indent: 0,
    parameters: [characterId, route],
  };
  // 505 每步一行（不含结束 code 0）
  const conts: EventCommandDTO[] = list
    .filter((s) => s.code !== 0)
    .map((s) => ({
      code: 505,
      indent: 0,
      parameters: [{ code: s.code, indent: null, parameters: s.parameters ?? [] }],
    }));
  return [head, ...conts];
}

/** 从 205 参数同步生成 505 续行 */
export function expandMoveRoute505(cmd205: EventCommandDTO): EventCommandDTO[] {
  const route = cmd205.parameters?.[1] as
    | { list?: { code: number; parameters?: unknown[] }[] }
    | undefined;
  const list = route?.list || [];
  const conts: EventCommandDTO[] = [];
  for (const step of list) {
    if (!step || step.code === 0) continue;
    conts.push({
      code: 505,
      indent: cmd205.indent ?? 0,
      parameters: [
        {
          code: step.code,
          indent: null,
          parameters: step.parameters ?? [],
        },
      ],
    });
  }
  return conts;
}

export const CMD_TEMPLATES: CmdTemplate[] = [
  // —— 消息 ——
  {
    code: 101,
    label: "显示文字",
    group: "消息",
    build: () => [
      { code: 101, indent: 0, parameters: ["", 0, 0, 2, ""] },
      { code: 401, indent: 0, parameters: ["文本内容"] },
    ],
  },
  {
    code: 102,
    label: "显示选项",
    group: "消息",
    build: () => [
      { code: 102, indent: 0, parameters: [["是", "否"], -2, 0, 2, 0] },
      { code: 402, indent: 0, parameters: [0, "是"] },
      { code: 0, indent: 1, parameters: [] },
      { code: 402, indent: 0, parameters: [1, "否"] },
      { code: 0, indent: 1, parameters: [] },
      { code: 404, indent: 0, parameters: [] },
    ],
  },
  {
    code: 103,
    label: "数值输入处理",
    group: "消息",
    build: () => [{ code: 103, indent: 0, parameters: [1, 4] }],
  },
  {
    code: 104,
    label: "物品选择处理",
    group: "消息",
    build: () => [{ code: 104, indent: 0, parameters: [1, 2] }],
  },
  {
    code: 105,
    label: "显示滚动文字",
    group: "消息",
    build: () => [
      { code: 105, indent: 0, parameters: [2, false] },
      { code: 405, indent: 0, parameters: ["滚动文字"] },
    ],
  },

  // —— 流程控制 ——
  {
    code: 108,
    label: "注释",
    group: "流程控制",
    build: () => [{ code: 108, indent: 0, parameters: ["注释"] }],
  },
  {
    code: 111,
    label: "条件分歧(开关)",
    group: "流程控制",
    build: () => [
      { code: 111, indent: 0, parameters: [0, 1, 0] },
      { code: 0, indent: 1, parameters: [] },
      { code: 412, indent: 0, parameters: [] },
    ],
  },
  {
    code: 111,
    label: "条件分歧(变量)",
    group: "流程控制",
    build: () => [
      { code: 111, indent: 0, parameters: [1, 1, 0, 0, 0] },
      { code: 0, indent: 1, parameters: [] },
      { code: 412, indent: 0, parameters: [] },
    ],
  },
  {
    code: 111,
    label: "条件分歧(独立开关)",
    group: "流程控制",
    build: () => [
      { code: 111, indent: 0, parameters: [2, "A", 0] },
      { code: 0, indent: 1, parameters: [] },
      { code: 412, indent: 0, parameters: [] },
    ],
  },
  {
    code: 111,
    label: "条件分歧(脚本)",
    group: "流程控制",
    build: () => [
      { code: 111, indent: 0, parameters: [12, `$hypmod.get("条件") == 1`] },
      { code: 0, indent: 1, parameters: [] },
      { code: 411, indent: 0, parameters: [] },
      { code: 0, indent: 1, parameters: [] },
      { code: 412, indent: 0, parameters: [] },
    ],
  },
  {
    code: 112,
    label: "循环",
    group: "流程控制",
    build: () => [
      { code: 112, indent: 0, parameters: [] },
      { code: 0, indent: 1, parameters: [] },
      { code: 413, indent: 0, parameters: [] },
    ],
  },
  {
    code: 113,
    label: "跳出循环",
    group: "流程控制",
    build: () => [{ code: 113, indent: 0, parameters: [] }],
  },
  {
    code: 115,
    label: "中止事件处理",
    group: "流程控制",
    build: () => [{ code: 115, indent: 0, parameters: [] }],
  },
  {
    code: 117,
    label: "调用公共事件",
    group: "流程控制",
    build: () => [{ code: 117, indent: 0, parameters: [1] }],
  },
  {
    code: 118,
    label: "标签",
    group: "流程控制",
    build: () => [{ code: 118, indent: 0, parameters: ["标签名"] }],
  },
  {
    code: 119,
    label: "跳转至标签",
    group: "流程控制",
    build: () => [{ code: 119, indent: 0, parameters: ["标签名"] }],
  },
  {
    code: 230,
    label: "等待",
    group: "流程控制",
    build: () => [{ code: 230, indent: 0, parameters: [60] }],
  },

  // —— 开关 / 变量 / 独立开关 ——
  {
    code: 121,
    label: "开关操作",
    group: "开关变量",
    build: () => [{ code: 121, indent: 0, parameters: [1, 1, 0] }],
  },
  {
    code: 122,
    label: "变量操作",
    group: "开关变量",
    build: () => [{ code: 122, indent: 0, parameters: [1, 1, 0, 0, 0] }],
  },
  {
    code: 123,
    label: "独立开关操作",
    group: "开关变量",
    build: () => [{ code: 123, indent: 0, parameters: ["A", 0] }],
  },
  {
    code: 124,
    label: "计时器操作",
    group: "开关变量",
    build: () => [{ code: 124, indent: 0, parameters: [0, 0] }],
  },

  // —— 队伍 ——
  {
    code: 125,
    label: "增减金钱",
    group: "队伍",
    build: () => [{ code: 125, indent: 0, parameters: [0, 0, 100] }],
  },
  {
    code: 126,
    label: "增减物品",
    group: "队伍",
    build: () => [{ code: 126, indent: 0, parameters: [1, 0, 0, 1] }],
  },
  {
    code: 127,
    label: "增减武器",
    group: "队伍",
    build: () => [{ code: 127, indent: 0, parameters: [1, 0, 0, 1, false] }],
  },
  {
    code: 128,
    label: "增减防具",
    group: "队伍",
    build: () => [{ code: 128, indent: 0, parameters: [1, 0, 0, 1, false] }],
  },
  {
    code: 129,
    label: "队伍管理",
    group: "队伍",
    build: () => [{ code: 129, indent: 0, parameters: [1, 0, true] }],
  },

  // —— 移动 ——
  {
    code: 201,
    label: "场所移动",
    group: "移动",
    build: () => [{ code: 201, indent: 0, parameters: [0, 1, 0, 0, 0, 0] }],
  },
  {
    code: 203,
    label: "设置事件位置",
    group: "移动",
    build: () => [{ code: 203, indent: 0, parameters: [0, 0, 0, 0, 0] }],
  },
  {
    code: 204,
    label: "地图滚动",
    group: "移动",
    build: () => [{ code: 204, indent: 0, parameters: [2, 1, 4, true] }],
  },
  {
    code: 205,
    label: "设置移动路线",
    group: "移动",
    build: () => defaultMoveRoute(-1),
  },
  {
    code: 213,
    label: "显示气球图标",
    group: "移动",
    build: () => [{ code: 213, indent: 0, parameters: [0, 1, true] }],
  },
  {
    code: 212,
    label: "显示动画",
    group: "移动",
    build: () => [{ code: 212, indent: 0, parameters: [0, 1, false] }],
  },
  {
    code: 214,
    label: "暂时消除事件",
    group: "移动",
    build: () => [{ code: 214, indent: 0, parameters: [] }],
  },

  // —— 画面 ——
  {
    code: 221,
    label: "淡出画面",
    group: "画面",
    build: () => [{ code: 221, indent: 0, parameters: [] }],
  },
  {
    code: 222,
    label: "淡入画面",
    group: "画面",
    build: () => [{ code: 222, indent: 0, parameters: [] }],
  },
  {
    code: 223,
    label: "更改画面色调",
    group: "画面",
    build: () => [{ code: 223, indent: 0, parameters: [[0, 0, 0, 0], 60, true] }],
  },
  {
    code: 224,
    label: "闪烁画面",
    group: "画面",
    build: () => [{ code: 224, indent: 0, parameters: [[255, 255, 255, 255], 60, true] }],
  },
  {
    code: 225,
    label: "震动画面",
    group: "画面",
    build: () => [{ code: 225, indent: 0, parameters: [5, 5, 60, true] }],
  },
  {
    code: 231,
    label: "显示图片",
    group: "画面",
    build: () => [
      {
        code: 231,
        indent: 0,
        parameters: [1, "", 0, 0, 0, 0, 100, 100, 255, 0],
      },
    ],
  },
  {
    code: 235,
    label: "消除图片",
    group: "画面",
    build: () => [{ code: 235, indent: 0, parameters: [1] }],
  },
  {
    code: 236,
    label: "设置天气效果",
    group: "画面",
    build: () => [{ code: 236, indent: 0, parameters: ["none", 0, 60, true] }],
  },

  // —— 音频 ——
  {
    code: 241,
    label: "播放 BGM",
    group: "音频",
    build: () => [{ code: 241, indent: 0, parameters: [audio("Theme1", 90, 100, 0)] }],
  },
  {
    code: 242,
    label: "淡出 BGM",
    group: "音频",
    build: () => [{ code: 242, indent: 0, parameters: [3] }],
  },
  {
    code: 243,
    label: "保存 BGM",
    group: "音频",
    build: () => [{ code: 243, indent: 0, parameters: [] }],
  },
  {
    code: 244,
    label: "恢复 BGM",
    group: "音频",
    build: () => [{ code: 244, indent: 0, parameters: [] }],
  },
  {
    code: 245,
    label: "播放 BGS",
    group: "音频",
    build: () => [{ code: 245, indent: 0, parameters: [audio("City", 90, 100, 0)] }],
  },
  {
    code: 246,
    label: "淡出 BGS",
    group: "音频",
    build: () => [{ code: 246, indent: 0, parameters: [3] }],
  },
  {
    code: 249,
    label: "播放 ME",
    group: "音频",
    build: () => [{ code: 249, indent: 0, parameters: [audio("Fanfare1", 90, 100, 0)] }],
  },
  {
    code: 250,
    label: "播放 SE",
    group: "音频",
    build: () => [{ code: 250, indent: 0, parameters: [audio("Open1", 90, 100, 0)] }],
  },
  {
    code: 251,
    label: "停止 SE",
    group: "音频",
    build: () => [{ code: 251, indent: 0, parameters: [] }],
  },

  // —— 场景 ——
  {
    code: 301,
    label: "战斗处理",
    group: "场景",
    build: () => [
      { code: 301, indent: 0, parameters: [0, 1, false, false] },
      { code: 601, indent: 0, parameters: [] },
      { code: 0, indent: 1, parameters: [] },
      { code: 602, indent: 0, parameters: [] },
      { code: 0, indent: 1, parameters: [] },
      { code: 603, indent: 0, parameters: [] },
      { code: 0, indent: 1, parameters: [] },
      { code: 0, indent: 0, parameters: [] },
    ],
  },
  {
    code: 351,
    label: "打开菜单画面",
    group: "场景",
    build: () => [{ code: 351, indent: 0, parameters: [] }],
  },
  {
    code: 352,
    label: "打开存档画面",
    group: "场景",
    build: () => [{ code: 352, indent: 0, parameters: [] }],
  },
  {
    code: 353,
    label: "游戏结束",
    group: "场景",
    build: () => [{ code: 353, indent: 0, parameters: [] }],
  },
  {
    code: 354,
    label: "返回标题画面",
    group: "场景",
    build: () => [{ code: 354, indent: 0, parameters: [] }],
  },

  // —— 角色数据 ——
  {
    code: 311,
    label: "增减 HP",
    group: "角色",
    build: () => [{ code: 311, indent: 0, parameters: [0, 1, 0, 0, 100, false] }],
  },
  {
    code: 312,
    label: "增减 MP",
    group: "角色",
    build: () => [{ code: 312, indent: 0, parameters: [0, 1, 0, 0, 10, false] }],
  },
  {
    code: 313,
    label: "更改状态",
    group: "角色",
    build: () => [{ code: 313, indent: 0, parameters: [0, 1, 0, 1] }],
  },
  {
    code: 314,
    label: "完全恢复",
    group: "角色",
    build: () => [{ code: 314, indent: 0, parameters: [0, 0] }],
  },
  {
    code: 315,
    label: "增减经验值",
    group: "角色",
    // [actorMode 0固定/1变量, actorId(0=全体), op 0增1减, operandType 0常数1变量, value, showLevelUp]
    build: () => [{ code: 315, indent: 0, parameters: [0, 0, 0, 0, 100, false] }],
  },
  {
    code: 316,
    label: "增减等级",
    group: "角色",
    build: () => [{ code: 316, indent: 0, parameters: [0, 0, 0, 0, 1, false] }],
  },
  {
    code: 317,
    label: "增减能力值",
    group: "角色",
    build: () => [{ code: 317, indent: 0, parameters: [0, 1, 0, 0, 0, 1] }],
  },
  {
    code: 318,
    label: "增减技能",
    group: "角色",
    build: () => [{ code: 318, indent: 0, parameters: [0, 1, 0, 1] }],
  },
  {
    code: 319,
    label: "更改装备",
    group: "角色",
    build: () => [{ code: 319, indent: 0, parameters: [1, 0, 0] }],
  },
  {
    code: 320,
    label: "更改名字",
    group: "角色",
    build: () => [{ code: 320, indent: 0, parameters: [1, ""] }],
  },
  {
    code: 321,
    label: "更改职业",
    group: "角色",
    build: () => [{ code: 321, indent: 0, parameters: [1, 1, false] }],
  },
  {
    code: 322,
    label: "更改角色图像",
    group: "角色",
    build: () => [{ code: 322, indent: 0, parameters: [1, "", 0, "", 0] }],
  },
  {
    code: 324,
    label: "更改昵称",
    group: "角色",
    build: () => [{ code: 324, indent: 0, parameters: [1, ""] }],
  },
  {
    code: 326,
    label: "增减 TP",
    group: "角色",
    build: () => [{ code: 326, indent: 0, parameters: [0, 1, 0, 0, 10, false] }],
  },

  // —— 高级 ——
  {
    code: 355,
    label: "脚本",
    group: "高级",
    build: () => [{ code: 355, indent: 0, parameters: [`$hypmod.set("变量", 1);`] }],
  },
  {
    code: 356,
    label: "插件命令(MV串)",
    group: "高级",
    build: () => [{ code: 356, indent: 0, parameters: ["PluginName arg1"] }],
  },
  {
    code: 357,
    label: "插件命令(MZ)",
    group: "高级",
    build: () => [
      {
        code: 357,
        indent: 0,
        parameters: ["PluginName", "command", [], {}],
      },
    ],
  },

  // —— 自定义 hyp（实际由 HypQuickInsert UI 接管 build） ——
  {
    code: 355,
    label: "hyp 脚本 (set/get 多条)",
    group: "自定义",
    build: () => [{ code: 355, indent: 0, parameters: [`$hypmod.set("变量", 1);`] }],
  },
  {
    code: 108,
    label: "TE 判断注释 (\\TE{\\hyp})",
    group: "自定义",
    build: () => [{ code: 108, indent: 0, parameters: [`\\TE{\\hyp[变量] == 1}`] }],
  },
];

export const CMD_GROUPS = Array.from(new Set(CMD_TEMPLATES.map((t) => t.group)));

/** 将多行脚本（含 ; 换行）拆成 355 + 655… */
export function buildScriptCommands(lines: string[]): EventCommandDTO[] {
  const cleaned = lines.map((l) => l.replace(/\s+$/, "")).filter((l) => l.length > 0);
  if (!cleaned.length) {
    return [{ code: 355, indent: 0, parameters: [""] }];
  }
  const [first, ...rest] = cleaned;
  return [
    { code: 355, indent: 0, parameters: [first] },
    ...rest.map((line) => ({ code: 655, indent: 0, parameters: [line] as unknown[] })),
  ];
}

/** hyp 脚本行：set/get/add */
export function buildHypScriptLines(
  items: { name: string; op: "set" | "get" | "add"; value?: string }[]
): string[] {
  return items.map((it) => {
    const n = it.name.replace(/"/g, '\\"');
    if (it.op === "get") return `$hypmod.get("${n}");`;
    const v = (it.value ?? "1").trim() || "0";
    return `$hypmod.${it.op}("${n}", ${v});`;
  });
}

/** TE 注释：\\TE{\\hyp[name] op val} */
export function buildTEComment(name: string, op: string, value: string): EventCommandDTO[] {
  const n = name.trim() || "变量";
  const o = op || "==";
  const v = (value ?? "1").trim() || "1";
  return [{ code: 108, indent: 0, parameters: [`\\TE{\\hyp[${n}] ${o} ${v}}`] }];
}

export { emptyEnd };
