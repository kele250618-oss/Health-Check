import type { Role } from '@/api/types'

export interface FeatureSearchRouteMeta {
  title?: string
  eyebrow?: string
  roles?: Role[]
  public?: boolean
  hideInMenu?: boolean
}

export interface FeatureSearchRouteRecord {
  path: string
  meta?: FeatureSearchRouteMeta
}

export interface FeatureSearchEntry {
  path: string
  title: string
  eyebrow: string
  aliases: readonly string[]
}

/**
 * FR-07 集中维护的中文别名/关键词；索引本身只来自路由元数据。
 * hideInMenu 的静态页面（通知中心、个人中心等）不在此排除，只有 public 与动态路由被过滤。
 */
export const FEATURE_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '/student': ['体测档案', '体测成绩', '首页', '档案'],
  '/student/history': ['历史成绩', '历史', '成绩对比', '对比', '趋势', '成绩确认', '成绩公示', '申诉', '成绩申诉', '撤回申诉', '复核成绩'],
  '/student/growth': ['综合提升', '成长', '体质提升', '提升工作台'],
  '/student/growth/consents': ['授权设置', '授权', '个人授权', '隐私授权'],
  '/student/growth/profile': ['体质画像', '画像', '情景模拟', '目标模拟'],
  '/student/growth/plan': ['训练计划', '计划', '打卡', '训练'],
  '/student/growth/meals': ['饮食营养', '饮食', '外出就餐', '食物', '过敏原', '营养参考'],
  '/student/growth/reviews': ['周报', '每周复盘', '复盘'],
  '/student/ext/report': ['分层报告', '分层解读', '体测报告', '报告', 'AI解读', 'AI报告'],
  '/student/ext/training': ['健康筛查', '筛查', '训练指南', '训练'],
  '/student/ext/nutrition': ['营养参考', '营养搭配', '营养目标', '搭配'],
  '/student/ext/venues': ['附近场所', '运动场所', '场馆', '场地', '高德', '周边'],
  '/teacher': ['成绩登记', '成绩录入', '登记成绩', '录入成绩', '批次', '班级', '评分', '免测审核', '免测', '教学'],
  '/teacher/growth/adjustments': ['计划调整', '调整审核', '调整申请', '训练调整'],
  '/teacher/growth/reviews': ['周报解释', '周报解释复核', '周报复核', '周报'],
  '/teacher/growth/class': ['班级成长', '班级汇总', '成长汇总', '班级分析', '小样本'],
  '/teacher/growth/templates': ['训练模板', '模板审核', '模板治理'],
  '/teacher/ext/prescriptions': ['训练处方', '处方复核', '处方', '待复核处方', '处方时间轴', '审批时间轴'],
  '/admin': ['管理员', '治理台', '后台', '首页'],
  '/admin/analytics': ['统计分析', '数据分析', '可视化', '统计', '导出'],
  '/admin/users': ['账号管理', '用户管理', '账号', '用户', '批量导入', '账号导入'],
  '/admin/classes': ['班级管理', '班级授权', '班级', '授权', '成员导入', '导入学生'],
  '/admin/items': ['项目字典', '体测项目', '项目', '字典'],
  '/admin/rules': ['评分规则', '规则版本', '国标', 'GB_2014', '评分'],
  '/admin/rules/new': ['新建规则', '新建评分规则', '规则草稿'],
  '/admin/audit': ['审计日志', '操作审计', '审计', '日志'],
  '/admin/announcements': ['系统公告', '公告管理', '公告', '发布公告'],
  '/admin/growth/templates': ['训练模板录入', '训练模板', '模板录入'],
  '/admin/growth/canteen': ['食堂', '食堂菜品', '菜品', '供应', '食堂菜品与供应', '配餐'],
  '/admin/growth/foods': ['食物营养库', '食物库', '营养库', '食物', '营养', '过敏原'],
  '/admin/ext/model-console': ['模型控制台', '模型接入', '模型切换', '模型渠道', '灰度开关', '灰度', '模型治理', '成长模型路由', '主备切换'],
  '/admin/overview': ['免测与批次总览', '免测总览', '批次总览', '免测', '批次', '总览', '导出', '国标导出', '样例导出', '进度', '体测进度', '教师工作量', '工作量统计', '教师统计'],
  '/general': ['普通用户', '普通用户首页', '公开注册用户'],
  '/academic-affairs': ['院系教务', '院系教务首页', '教务'],
  '/notifications': ['通知', '消息', '公告', '站内消息'],
  '/account': ['改密', '修改密码', '个人资料', '显示名', '修改显示名', '账号', '密码', '个人中心', '临时密码', '安全设置'],
}

const TITLE_EXACT_SCORE = 500
const TITLE_PREFIX_SCORE = 400
const TITLE_CONTAINS_SCORE = 300
const ALIAS_EXACT_SCORE = 250
const ALIAS_PREFIX_SCORE = 200
const ALIAS_CONTAINS_SCORE = 150
const EYEBROW_CONTAINS_SCORE = 50

function matchScore(value: string, needle: string, exact: number, prefix: number, contains: number): number {
  const normalized = value.trim().toLowerCase()
  if (!normalized) return 0
  if (normalized === needle) return exact
  if (normalized.startsWith(needle)) return prefix
  if (normalized.includes(needle)) return contains
  return 0
}

function scoreEntry(entry: FeatureSearchEntry, needle: string): number {
  let score = matchScore(entry.title, needle, TITLE_EXACT_SCORE, TITLE_PREFIX_SCORE, TITLE_CONTAINS_SCORE)
  for (const alias of entry.aliases) {
    score = Math.max(score, matchScore(alias, needle, ALIAS_EXACT_SCORE, ALIAS_PREFIX_SCORE, ALIAS_CONTAINS_SCORE))
  }
  if (entry.eyebrow.toLowerCase().includes(needle)) {
    score = Math.max(score, EYEBROW_CONTAINS_SCORE)
  }
  return score
}

/**
 * 从当前路由元数据生成当前角色的功能索引：
 * - 排除 public、动态参数、无 title、根布局路由；
 * - 仅当 meta.roles 包含当前角色时加入；
 * - hideInMenu 的静态页面保留（如通知中心、个人中心）。
 */
export function buildFeatureSearchIndex(
  routes: readonly FeatureSearchRouteRecord[],
  role: Role | null,
  aliasConfig: Readonly<Record<string, readonly string[]>> = FEATURE_SEARCH_ALIASES,
): FeatureSearchEntry[] {
  if (!role) return []
  const seen = new Set<string>()
  const entries: FeatureSearchEntry[] = []
  for (const route of routes) {
    const meta = route.meta ?? {}
    const title = meta.title?.trim() ?? ''
    if (!title || meta.public) continue
    if (!meta.roles?.includes(role)) continue
    if (route.path === '/' || route.path === '' || route.path.includes(':') || route.path.includes('*')) continue
    if (seen.has(route.path)) continue
    seen.add(route.path)
    entries.push({
      path: route.path,
      title,
      eyebrow: meta.eyebrow?.trim() ?? '',
      aliases: [...(aliasConfig[route.path] ?? [])],
    })
  }
  return entries
}

/**
 * 标题精确/前缀命中优先，其次别名/关键词与模块名；同分保持输入顺序。
 * 空查询返回可浏览的全部当前角色页面。
 */
export function searchFeatureEntries(entries: readonly FeatureSearchEntry[], query: string): FeatureSearchEntry[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...entries]
  return entries
    .map((entry, index) => ({ entry, index, score: scoreEntry(entry, needle) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ entry }) => entry)
}
