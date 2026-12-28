import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox']})
for (const scheme of ['light','dark']) {
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:scheme,locale:'zh-CN'})
  const page=await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
  await page.waitForTimeout(500)
  console.log(scheme, await page.evaluate(()=>{const b=document.querySelector('.story__top .brand'); return {html:document.documentElement.className,theme:document.documentElement.dataset.theme,logoClass:b?.className,brandColor:b?getComputedStyle(b).color:null,storyBg:getComputedStyle(document.querySelector('.login__story')).backgroundColor,bodyBg:getComputedStyle(document.body).backgroundColor}}))
  await ctx.close()
}
await browser.close()
