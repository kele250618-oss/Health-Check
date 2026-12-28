import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox'],ignoreDefaultArgs:['--hide-scrollbars']})
const ctx=await browser.newContext({viewport:{width:1280,height:1000},locale:'zh-CN'})
const page=await ctx.newPage()
await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
await page.locator('.account',{hasText:'admin'}).first().click(); await page.locator('.login-submit').click(); await page.waitForURL(u=>!u.pathname.startsWith('/login')); await page.waitForTimeout(300)
await page.goto('http://127.0.0.1:5173/admin/items',{waitUntil:'networkidle'}); await page.waitForTimeout(800)
await page.locator('.topbar__theme').click(); await page.waitForTimeout(500)
await page.evaluate(()=>window.scrollTo(0,300)); await page.waitForTimeout(500)
await page.mouse.move(700,600); await page.waitForTimeout(200)
console.log('darkInfo', JSON.stringify(await page.evaluate(()=>{const s=document.querySelector('.table-shell'); const b=s.getBoundingClientRect(); return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:Math.round(b.left),right:Math.round(b.right),offsetH:s.offsetHeight,clientH:s.clientHeight,scrollW:s.scrollWidth,clientW:s.clientWidth,scrollbarColor:getComputedStyle(s).scrollbarColor,scrollbarWidth:getComputedStyle(s).scrollbarWidth}})))
await page.screenshot({path:path.join(root,'.runtime/admin-items-scroll/scrollbar-dark-before.png')})
const info=await page.evaluate(()=>{const s=document.querySelector('.table-shell'); const b=s.getBoundingClientRect(); return {bottom:Math.round(b.bottom),right:Math.round(b.right)}})
const y=info.bottom-5, x1=info.right-80, x2=info.right-300
await page.mouse.move(x1,y); await page.mouse.down(); await page.mouse.move(x2,y,{steps:12}); await page.mouse.up(); await page.waitForTimeout(400)
console.log('darkAfterDrag', JSON.stringify(await page.evaluate(()=>{const s=document.querySelector('.table-shell'); return {scrollLeft:s.scrollLeft,atEnd:s.classList.contains('table-shell--at-end')}})))
await page.screenshot({path:path.join(root,'.runtime/admin-items-scroll/scrollbar-dark-after.png')})
await browser.close()
