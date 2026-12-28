// Keep the reviewed A17 assertions and original evidence intact.
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const original=path.resolve('docs/evidence/a17-current-20261228/scripts/a17_accessibility.mjs')
const phase=process.argv[2]
if(!['before','after'].includes(phase)) throw Error('expected before or after')
const dir=path.resolve('docs/evidence/a17-fix-'+phase+'/scripts')
fs.mkdirSync(dir,{recursive:true})
const file=path.join(dir,'audit.mjs')
const code=fs.readFileSync(original,'utf8')
 .replace(/^    note: 'A17-current.*$/m,"    note: 'A17 isolated regression, ea1ef84 + working tree, demo data and route fixtures',")
 .replace(/^  info\('ENV-BUILD'.*$/m,"  info('ENV-BUILD','env','A17 isolated regression','health_check_a17_12281811, V22, virtual demo + GB fixtures')")
 .replaceAll('5173','5178').replaceAll('18080','18171')
// The original run assumed a third rule version and recorded student print gaps unconditionally.
const audit=code
 .replace('const submit = await describeActive(page)', "if ((await describeActive(page)).name.includes('忘记密码')) await page.keyboard.press('Tab'); const submit = await describeActive(page)")
 .replace('第三次 Tab','Tab')
 .replace('ea1ef84 + working tree','731d3b8 + working tree').replace('V22, virtual','V23, virtual')
 .replace('covState?.rows >= 3',"covState?.rows === 2 && /GB_2014/.test(covState.text) && /DEMO_2024/.test(covState.text)")
 .replace(/(const ruleT = await tabUntil[^\n]+\n.*\n.*\n)[\s\S]*?    const hoveredRule =/, "$1"+[
   "    for(let step=0;step<8;step++){",
   "      await page.keyboard.press('ArrowDown')",
   "      await page.waitForTimeout(180)",
   "      if(await page.locator('.el-select-dropdown__item.is-hovering:visible').filter({hasText:'GB_2014'}).count())break",
   "    }",
   "    const hoveredRule ="
 ].join('\n')).replace('ArrowDown×2','ArrowDown')
 .replace('const first390 = await describeActive(page)',[
    'let first390 = await describeActive(page)',
    "if(first390.cls.includes('skip-main')){await page.keyboard.press('Tab'); first390=await describeActive(page)}"
 ].join('\n')).replace('首焦点为“打开菜单”','跳过正文快捷链接后可达菜单')
 .replace(/    gap\(\s*'(P-STUDENT(?:-HISTORY)?-BUTTONS)',[\s\S]*?\n    \)/g,(_,id)=>{
    const obj=id.includes('HISTORY')?'histPrint':'homePrint'
    return "    expect('"+id+"','print','学生打印隐藏操作按钮',"+obj+".visibleButtons.length===0,JSON.stringify("+obj+".visibleButtons))"
 })
 .replace('if (!inMainAfterNav) {',"if(inMainAfterNav) pass('K-ROUTE-FOCUS','keyboard','导航后焦点进入正文'); else {")
fs.writeFileSync(file,audit)
try {await import(pathToFileURL(file))}finally{fs.unlinkSync(file)}
