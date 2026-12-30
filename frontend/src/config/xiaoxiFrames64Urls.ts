// 64 帧 PNG 静态资源映射（由 Vite 在构建/测试时解析为可访问 URL）。
// 单独成文件便于 `xiaoxiFrames64.ts` 保持纯配置逻辑，也便于替换打包策略。
const frameModules = import.meta.glob('../assets/mascot/xiaoxi/frames-64/r*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})

export default frameModules