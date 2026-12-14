import {readFileSync as read,writeFileSync as write, mkdirSync,copyFileSync as copy} from 'node:fs';
const text = name => read(name,'utf8');
mkdirSync('cloud/public/assets',{recursive:true});
for(const name of ['index.html','app.js','management.js','statement.js','style.css','receipt-fields.js','mark.svg','bulk.html','bulk-style.css','signin.html','assets/bulk.js','assets/bulk.css','assets/dm-sans-OFL.txt','assets/Univer.LICENSE.txt','assets/bulk.js.LEGAL.txt']){
 copy(name,'cloud/public/'+name);
}
copy('cloud/login.js','cloud/public/signin.js');
copy('cloud/derive.js','cloud/public/derive.js');
for(const file of ['index','signin']){
 const dest='cloud/public/'+file+'.html';
 write(dest,text(dest).replace('</head>','<script src="/derive.js"></script></head>').replace('Sign-in name','Email or staff name'));
}
write('cloud/public/statement.js',text('statement.js').replace('function restoreDialog() {','function windowsRestoreDialog() {')+'\n'+text('cloud/restore.js'));
write('cloud/public/management.js',text('management.js').replace('...data, id, active:', '...data, password:data.password ? await derive(data.username,data.password) : "", id, active:').replace('minlength="10"','minlength="12"'));
write('cloud/generated.mjs',['server.js','job-work-ledger.js','job-work-excel.js','job-work-routes.js'].map(f=>text('cloud/'+f)).join('\n'));
import {execFileSync} from 'node:child_process';
if(!process.argv.includes('--offline'))execFileSync('npm',['install','--prefix','cloud','--ignore-scripts','--no-audit','--no-fund'],{stdio:'inherit'});

const {default:app}=await import('./generated.mjs');
const denied=await app.fetch(new Request('https://test.invalid/api/state'),{});
if(denied.status!==401)throw Error('Expected a private ledger');
if(Number(process.versions.node.split('.')[0])>=22)await import('./check.mjs');
