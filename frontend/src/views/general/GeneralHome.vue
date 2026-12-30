<script setup lang="ts">
import { Collection, Lock, Memo } from '@element-plus/icons-vue'
import RoleHomeLayout from '@/components/RoleHomeLayout.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const sections = [
  {
    title: '当前可用',
    icon: Collection,
    items: [
      { label: '个人中心', text: '查看角色说明，修改显示名与密码，了解会话与安全设置。' },
      { label: '站内通知', text: '查看系统发送给当前账号的通知与公告。' },
      { label: '账号入口', text: '登录与退出、注册账号；已绑定邮箱或手机号且通道可用时，可在登录页通过验证码自助找回密码。' },
    ],
  },
  {
    title: '权限边界',
    icon: Lock,
    items: [
      { text: '不开放校内体测成绩、班级名单、教师/管理员工作台与健康档案。' },
      { text: '无权限页面会进入「无权访问」提示页并提供返回我的工作台等恢复路径，不会展示任何校内统计或占位假数据。' },
      { text: '角色由系统管理员维护，普通用户不能自行切换或提升角色权限。' },
    ],
  },
  {
    title: '需要帮助',
    icon: Memo,
    items: [
      { label: '忘记密码', text: '未绑定邮箱/手机号或验证码通道暂未配置时，请按找回密码页面的线下办理指引，联系任课教师、院系教务或系统管理员登记，由管理员核验身份后重置临时密码。' },
      { label: '账号停用或信息有误', text: '请联系系统管理员核实处理，不要重复注册多个账号。' },
      { label: '页面加载失败', text: '可先刷新重试；仍失败时记录发生时间与操作步骤并反馈管理员。请勿向他人透露密码或验证码。' },
    ],
  },
]

</script>

<template>
  <RoleHomeLayout
    eyebrow="普通用户端 · 角色首页"
    :title="`欢迎，${auth.user?.displayName || '普通用户'}`"
    description="当前账号为普通用户角色，可使用个人中心维护显示名与密码、查看站内通知并管理账号安全。校内体测成绩、班级名单与健康档案属于受保护的校内数据，普通用户账号不开放访问。"
    grid-label="普通用户角色功能说明"
    :sections="sections"
  />
</template>