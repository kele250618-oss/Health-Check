// 小析 4 套穿搭 × 16 动作（64 帧）静态资源映射。
// Vite 在构建/测试阶段把 glob 解析为可访问 URL；与 `xiaoxiWardrobe.ts` 分离，
// 让纯配置与状态逻辑不直接依赖打包器语法。
const webpModules = import.meta.glob('../assets/mascot/xiaoxi/wardrobe/*/f*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const pngModules = import.meta.glob('../assets/mascot/xiaoxi/wardrobe/*/f*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

function normalizeModules(modules: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [path, url] of Object.entries(modules)) {
    const match = path.match(/wardrobe\/([a-z]+)\/f(\d{2})\.(?:webp|png)$/)
    if (!match) continue
    out[`${match[1]}/f${match[2]}`] = url
  }
  return out
}

/** key 形如 `sport/f00`；value 为 Vite 解析后的静态资源 URL。 */
export const XIAO_XI_WARDROBE_WEBP_MODULES: Record<string, string> = normalizeModules(webpModules)
export const XIAO_XI_WARDROBE_PNG_MODULES: Record<string, string> = normalizeModules(pngModules)