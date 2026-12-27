// Only run on the isolated copies created by rehearse_res.py.
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve,dirname,basename} from 'node:path'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
const require=createRequire(import.meta.url)
const pkg=require.resolve('@oai/artifact-tool',{paths:[resolve(dirname(process.execPath),'../node_modules'),dirname(process.argv[1])]})
const {SpreadsheetFile,FileBlob}=await import(pathToFileURL(pkg))
assert(basename(process.cwd()).startsWith('res-rehearsal-'))
assert.equal(await readFile('.synthetic','utf8'),'SYNTHETIC')
for(const role of ['甲','乙']){
 for(const n of [1,2]){
  const name=n===1?'核算':'盲评'
  const wb=await SpreadsheetFile.importXlsx(await FileBlob.load(role+'/RES-0'+n+'_独立'+name+'_'+role+'.xlsx'))
  const s=wb.worksheets.getItem((n===1?'核算':'评价')+role)
  const sig='SYNTHETIC-'+role
  const save=async tag=>{await(await SpreadsheetFile.exportXlsx(wb)).save('TEST-'+n+role+tag+'.xlsx')}
  const put=(addr,value)=>s.getRange(addr).values=[[value]]
  put('B2','仅供合成演练 · 无人工证据效力')
  for(let i=6;i<=(n===1?40:45);i++){
   const id=s.getRange('B'+i).values[0][0]
   if(n===1){
    const low=role==='乙'&&id==='C01'
    const v=low?70:80
    if(['C30','C31'].includes(id)){
     put('D'+i,id==='C30'?'缺项':'无效')
     put('T'+i,id==='C30'?'50米':'跳远')
    }else{
     s.getRange('D'+i+':AB'+i).values=[['计分',21.1,...Array(7).fill(v),v,0,0,0,0,v,low?'及格':'良好',null,165,57.5,2700,8.5,-2.2,168,0,220]]
     if(role==='乙'&&id==='S01')put('Y'+i,-1.1)
    }
    s.getRange('AC'+i+':AE'+i).values=[['SYNTHETIC',sig,45000.5]]
   }else{
    const odd=Number(id.slice(1))%2
    s.getRange('D'+i+':K'+i).values=[[role==='甲'?2:4,3,odd?5:3,role==='乙'?'否':'是','是','是','是','是']]
    s.getRange('O'+i+':P'+i).values=[[sig,45000.5]]
   }
  }
  if(role==='乙'){
   const range=s.getRange(n===1?'B6:AE40':'B6:P45')
   const rows=range.values.reverse()
   if(n===2)for(const row of rows)row[10]=null
   range.values=rows
  }
  await save('ok')
  if(role==='甲'){
   put(n===1?'AE6':'P6',process.argv[2])
   await save('future')
   put(n===1?'AE6':'P6',45000.5)
   put('B6',s.getRange('B7').values[0][0])
   put(n===1?'R8':'E8',n===1?121:6)
   put(n===1?'AD9':'O9',null)
   put('F10',null)
   put('C11','WRONG')
   if(n===1)put('R35',0)
   else put('G12',null)
   await save('bad')
  }
 }
}

