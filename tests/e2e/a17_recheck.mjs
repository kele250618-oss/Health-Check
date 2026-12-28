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
fs.writeFileSync(file,code)
try {await import(pathToFileURL(file))}finally{fs.unlinkSync(file)}
