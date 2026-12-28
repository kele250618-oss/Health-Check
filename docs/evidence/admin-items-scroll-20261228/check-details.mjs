import { createRequire } from 'node:module'
import path from 'node:path'
const root='C:/Users/ASUS/Desktop/Health Check'
const require=createRequire(path.join(root,'tests/e2e/package.json'))
const { chromium }=require('playwright-core')
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--no-sandbox']})
const ctx=await browser.newContext({viewport:{width:1280,height:950},locale:'zh-CN'})
const page=await ctx.newPage()
await page.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'})
await page.locator('.account',{hasText:'admin'}).first().click(); await page.locator('.login-submit').click(); await page.waitForURL(u=>!u.pathname.startsWith('/login')); await page.waitForTimeout(400)
await page.goto('http://127.0.0.1:5173/admin/items',{waitUntil:'networkidle'}); await page.waitForTimeout(800)
console.log('headerCells', JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('.el-table__header th .cell')].map(c=>({t:c.textContent.trim(),w:Math.round(c.getBoundingClientRect().width),scrollW:c.scrollWidth,clientW:c.clientWidth,whiteSpace:getComputedStyle(c).whiteSpace,overflow:getComputedStyle(c).overflow,textOverflow:getComputedStyle(c).textOverflow})))))
console.log('codeCells', JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('.el-table__body .item-code')].map(c=>({t:c.textContent.trim(),w:Math.round(c.getBoundingClientRect().width),scrollW:c.scrollWidth,clientW:c.clientWidth,parentW:Math.round(c.closest('.cell').getBoundingClientRect().width),parentScrollW:c.closest('.cell').scrollWidth})))))
console.log('shellBox', JSON.stringify(await page.evaluate(()=>{const s=document.querySelector('.table-shell'); const cs=getComputedStyle(s); return {offsetH:s.offsetHeight,clientH:s.clientHeight,offsetW:s.offsetWidth,clientW:s.clientWidth,scrollW:s.scrollWidth,scrollbarWidth:cs.scrollbarWidth,scrollbarColor:cs.scrollbarColor,rect:s.getBoundingClientRect().toJSON()}})))
// hover row and fixed bg
await page.locator('.el-table__body tbody tr').first().hover(); await page.waitForTimeout(250)
console.log('hoverFixed', JSON.stringify(await page.evaluate(()=>{const td=document.querySelector('.el-table__body tbody tr td.el-table-fixed-column--right'); return {bg:getComputedStyle(td).backgroundColor,rowBg:getComputedStyle(td.parentElement).backgroundColor,cls:td.parentElement.className}})))
// scroll header fixed
await page.locator('.table-shell').evaluate(el=>{el.scrollLeft=300}); await page.waitForTimeout(300)
console.log('fixedAfterScroll', JSON.stringify(await page.evaluate(()=>{const r=(el)=>{const b=el.getBoundingClientRect(); return {x:Math.round(b.x),right:Math.round(b.right),w:Math.round(b.width)}}; const s=document.querySelector('.table-shell').getBoundingClientRect(); return {shellRight:Math.round(s.right),fixedHeader:r(document.querySelector('th.el-table-fixed-column--right')),fixedBody:r(document.querySelector('td.el-table-fixed-column--right')),scrollLeft:document.querySelector('.table-shell').scrollLeft}})))
// page 2 code cells
await page.locator('.el-pager li',{hasText:'2'}).click(); await page.waitForTimeout(400)
console.log('page2Codes', JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('.el-table__body .item-code')].map(c=>({t:c.textContent.trim(),scrollW:c.scrollWidth,clientW:c.clientWidth,cellScrollW:c.closest('.cell').scrollWidth,cellClientW:c.closest('.cell').clientWidth})))))
await page.screenshot({path:path.join(root,'.runtime/admin-items-scroll/scroll-1280-page2.png')})
// 1920 other pages width isolation
await page.setViewportSize({width:1920,height:950}); await page.waitForTimeout(500)
for (const p of ['/admin/users','/admin/rules']) {
  await page.goto('http://127.0.0.1:5173'+p,{waitUntil:'networkidle'}); await page.waitForTimeout(500)
  console.log('otherPage1920', p, JSON.stringify(await page.evaluate(()=>({pageW:Math.round(document.querySelector('.page-wrap')?.getBoundingClientRect().width||0), contentMax:getComputedStyle(document.querySelector('.content')).maxWidth, docOverflow:document.documentElement.scrollWidth-innerWidth}))))
}
await ctx.close()
// 320 width cards? quick 375 check
const ctx2=await browser.newContext({viewport:{width:375,height:812},locale:'zh-CN'})
const p2=await ctx2.newPage(); await p2.goto('http://127.0.0.1:5173/login',{waitUntil:'networkidle'}); await p2.locator('.account',{hasText:'admin'}).first().click(); await p2.locator('.login-submit').click(); await p2.waitForURL(u=>!u.pathname.startsWith('/login')); await p2.waitForTimeout(300); await p2.goto('http://127.0.0.1:5173/admin/items',{waitUntil:'networkidle'}); await p2.waitForTimeout(600)
console.log('375', JSON.stringify(await p2.evaluate(()=>({docOverflow:document.documentElement.scrollWidth-innerWidth,cards:document.querySelectorAll('.item-card').length,cardDisplay:getComputedStyle(document.querySelector('.item-card-list')).display,hintDisplay:document.querySelector('.table-scroll-hint')?getComputedStyle(document.querySelector('.table-scroll-hint')).display:null,tableDisplay:getComputedStyle(document.querySelector('.table-shell')).display}))))
await ctx2.close()
await browser.close()
