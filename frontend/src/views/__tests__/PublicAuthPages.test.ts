import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive, nextTick } from 'vue'
import AccountOpenView from '@/views/AccountOpenView.vue'
import ForgotPasswordView from '@/views/ForgotPasswordView.vue'

const query = reactive<{role?: string | string[]}>({})
vi.mock('vue-router', () => ({ useRoute: () => ({ query }) }))

const RouterLinkStub = defineComponent({
  name: 'RouterLink',
  props: { to: { type: [String, Object], required: true } },
  setup(props, { slots }) {
    return () => {
      const to = typeof props.to === 'string' ? props.to : ''
      return h('a', { href: to, 'data-to': to }, slots.default?.())
    }
  },
})

function mountPage(component: typeof AccountOpenView | typeof ForgotPasswordView) {
  return mount(component, {
    global: { stubs: { RouterLink: RouterLinkStub } },
    attachTo: document.body,
  })
}

describe('公开指引页：账号开通说明 / 忘记密码', () => {
  afterEach(() => {
    delete query.role
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it('账号开通说明：说明不开放自助注册、按角色开通方式与初始密码安全提示', () => {
    const wrapper = mountPage(AccountOpenView)
    const main = wrapper.find('main.guide-page')
    expect(main.exists()).toBe(true)
    expect(main.attributes('aria-labelledby')).toBe('account-open-title')
    expect(wrapper.find('.brand').exists()).toBe(true)

    const title = wrapper.find('#account-open-title')
    expect(title.exists()).toBe(true)
    expect(title.element.tagName).toBe('H1')
    expect(title.text()).toBe('账号开通说明')

    const text = wrapper.text()
    expect(text).toContain('本系统不开放公开自助注册')
    for (const phrase of ['不提供短信/邮箱验证码或自助找回', '先核对名单', '院系教务是线下登记/核验联络人，不是系统角色',
      '普通用户当前未开放', 'APP-01', '临时密码仅展示一次', '首次登录必须修改密码', '原密码和旧登录会话失效',
      '使用新密码重新登录', '本页面仅提供账号开通说明，不提供注册申请或提交入口。']) {
      expect(text).toContain(phrase)
    }
    expect(text).toContain('由系统管理员在“账号管理”中统一创建')
    expect(text).toContain('CSV 批量导入')
    expect(text).toContain('按角色开通方式')
    expect(text).toContain('学生')
    expect(text).toContain('先由任课教师或院系教务核对姓名、学号、班级信息')
    expect(text).toContain('再由系统管理员统一创建账号')
    expect(text).toContain('姓名、学号、班级信息')
    expect(text).toContain('教师')
    expect(text).toContain('由系统管理员创建账号并配置班级授权')
    expect(text).toContain('管理员')
    expect(text).toContain('由系统管理员开通')
    expect(text).toContain('初始账号与密码由系统管理员统一发放')
    expect(text).toContain('请勿在群聊、邮件或公共文档中传播密码')
    expect(text).toContain('登录后可在“个人中心”修改显示名和密码')
    expect(text).not.toContain('立即注册')
    expect(text).not.toContain('学校管理员或院系教务')
    expect(text).not.toContain('由管理员或院系按班级名单开通')
    expect(text).not.toContain('由管理员开通账号并配置班级授权')

    const back = wrapper.find('a.guide-btn[href="/login"]')
    expect(back.exists()).toBe(true)
    expect(back.text()).toBe('返回登录')
    const forgot = wrapper.find('a.guide-link[href="/forgot-password"]')
    expect(forgot.exists()).toBe(true)
    expect(forgot.text()).toBe('忘记密码？')
    expect(forgot.classes()).toContain('guide-link')

    // 只有说明内容，没有注册/提交表单，也不调用任何接口
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.findAll('a')).toHaveLength(3)
    wrapper.unmount()
  })

  it('忘记密码：说明未启用自助找回，给出五步有序指引且不含假输入框或发送按钮', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const wrapper = mountPage(ForgotPasswordView)
    const main = wrapper.find('main.guide-page')
    expect(main.exists()).toBe(true)
    expect(main.attributes('aria-labelledby')).toBe('forgot-password-title')
    expect(wrapper.find('.brand').exists()).toBe(true)

    const title = wrapper.find('#forgot-password-title')
    expect(title.exists()).toBe(true)
    expect(title.element.tagName).toBe('H1')
    expect(title.text()).toBe('忘记密码')

    const text = wrapper.text()
    expect(text).toContain('当前系统未启用短信或邮箱自助找回')
    expect(text).toContain('由系统管理员核验身份后重置密码并发放临时密码')
    expect(text).toContain('首次登录后须先修改密码')
    expect(text).toContain('本页面仅提供密码重置指引，不会提交任何重置请求。')

    const steps = wrapper.findAll('ol.guide-steps > li')
    expect(steps).toHaveLength(5)
    expect(steps[0].text()).toContain('确认账号类型与本人身份信息')
    expect(steps[0].text()).toContain('姓名、学号/工号、班级')
    expect(steps[1].text()).toContain('联系任课教师、院系教务或系统管理员登记')
    expect(steps[1].text()).toContain('通过校内正式渠道说明需要处理体测系统账号密码问题')
    expect(steps[2].text()).toContain('由系统管理员重置密码并发放临时密码')
    expect(steps[2].text()).toContain('一次性告知临时密码')
    expect(steps[3].text()).toContain('使用临时密码登录并修改密码')
    expect(steps[3].text()).toContain('首次登录后须先修改密码')
    expect(steps[3].text()).toContain('原密码和旧登录会话失效')
    expect(steps[4].text()).toContain('任何工作人员不会索要你的原密码')
    expect(steps[4].text()).toContain('不要把密码发给他人或发在群聊中')
    expect(text).not.toContain('暂未开放后台自助重置密码入口')
    expect(text).not.toContain('通过管理员或院系教务核验身份后重置密码')

    const back = wrapper.find('a.guide-btn[href="/login"]')
    expect(back.exists()).toBe(true)
    expect(back.text()).toBe('返回登录')
    const open = wrapper.find('a.guide-link[href="/register"]')
    expect(open.exists()).toBe(true)
    expect(open.text()).toBe('账号开通说明')
    expect(open.classes()).toContain('guide-link')

    // 不提供假邮箱/手机号输入框、发送验证码/重置链接按钮或表单
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(text).not.toContain('发送验证码')
    expect(text).not.toContain('发送重置链接')
    expect(wrapper.findAll('a')).toHaveLength(7)
    expect(wrapper.findAll('nav a').map(a => a.attributes('href'))).toEqual([
      '/forgot-password', '/forgot-password?role=student', '/forgot-password?role=teacher', '/forgot-password?role=admin',
    ])
    expect(wrapper.findAll('summary')).toHaveLength(4)
    for (const phrase of ['办理前准备', '重置后变化', '常见问题', '临时密码仅展示一次', '所有已登录会话失效', '停用账号']) {
      expect(text).toContain(phrase)
    }
    expect(fetchSpy).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    ['student', '学生', '联系任课教师或院系教务登记', '姓名、学号、班级'],
    ['teacher', '教师', '联系所在院系教务或教学负责人登记核验', '工号、所在院系'],
    ['admin', '管理员', '联系其他系统管理员或学校信息化主管部门', '不能重置当前登录账号'],
    ['GENERAL_USER', '通用', '联系任课教师、院系教务或系统管理员登记', '学号/工号'],
  ])('仅切换角色指引 %s', async (role, label, contact, identity) => {
    const wrapper = mountPage(ForgotPasswordView)
    query.role = role
    await nextTick()
    expect(wrapper.get('nav [aria-current="page"]').text()).toBe(label)
    expect(wrapper.get('li:nth-child(2)').text()).toContain(contact)
    expect(wrapper.text()).toContain(identity)
    expect(wrapper.text()).not.toContain('GENERAL_USER')
    if (role === 'teacher') expect(wrapper.text()).not.toContain('联系任课教师')
    if (role === 'admin') expect(wrapper.text()).toContain('另一名管理员在“账号管理”')
    expect(wrapper.find('form,input,textarea,button').exists()).toBe(false)
    query.role = ['admin', 'student']
    await nextTick()
    expect(wrapper.get('nav [aria-current="page"]').text()).toBe('通用')
    wrapper.unmount()
  })

  it('两页及角色切换不调用接口、不写入浏览器存储', async () => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.stubGlobal('fetch', vi.fn())
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const open = mountPage(AccountOpenView)
    const forgot = mountPage(ForgotPasswordView)
    for (const role of ['student', 'teacher', 'admin', 'unknown']) {
      query.role = role
      await nextTick()
    }
    expect(fetch).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
    open.unmount()
    forgot.unmount()
  })
})
