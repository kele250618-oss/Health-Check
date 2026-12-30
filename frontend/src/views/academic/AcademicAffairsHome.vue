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
      { label: '账号与安全', text: '登录与退出、在个人中心维护显示名、修改密码与查看账号说明。' },
      { label: '站内通知', text: '查看系统发送给当前账号的通知与公告。' },
      { label: '角色说明', text: '在本页了解当前角色可用范围与线下办理指引。' },
    ],
  },
  {
    title: '权限边界',
    icon: Lock,
    items: [
      { text: '不直接访问学生体测成绩、班级名单、免测审核、成绩发布与班级授权等校内体测业务数据。' },
      { text: '成绩录入、复核与账号治理由任课教师及系统管理员按权限处理；后续如开放院系级查询或审批能力，将先通过需求文档单独登记并配置权限。' },
      { text: '本页不调用无权接口，也不展示任何未授权统计或占位假数据；越权访问会进入「无权访问」提示页。' },
    ],
  },
  {
    title: '需要帮助',
    icon: Memo,
    items: [
      { label: '学生或教师忘记密码', text: '先引导其在登录页使用已绑定的邮箱或手机号验证码自助找回（通道可用时）；无法自助找回时，按找回密码页面的线下指引，由系统管理员核验身份后重置临时密码。' },
      { label: '院系教务账号自身忘记密码', text: '请联系其他管理员或信息化主管部门处理，不能自行重置当前账号。' },
      { label: '通知或账号异常', text: '记录发生时间与操作步骤，反馈系统管理员核查；请勿向他人透露密码或验证码。' },
    ],
  },
]
</script>

<template>
  <RoleHomeLayout
    eyebrow="院系教务端 · 角色首页"
    :title="`欢迎，${auth.user?.displayName || '院系教务'}`"
    description="院系教务账号可用于登录系统、维护个人账号信息与查看站内通知。学生体测成绩录入、复核、免测审核与班级授权由任课教师及系统管理员按权限处理，本角色不直接开放校内体测业务数据。"
    grid-label="院系教务角色功能说明"
    :sections="sections"
  />
</template>