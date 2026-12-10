import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';
const roots=['apps','packages','scripts','tests','fixtures'];
const failures=[];
function walk(root){
  for(const entry of readdirSync(root,{withFileTypes:true})){
    const path=join(root,entry.name);
    if(entry.isDirectory()){walk(path);continue;}
    if(!/\.(mjs|ts|tsx|css|html)$/.test(path))continue;
    const source=readFileSync(path,'utf8');
    const rules=[
      [/\r?\n[\t ]+\r?\n/,'whitespace-only line'],
      [/^(?:<{7}|={7}|>{7})(?: |$)/m,'merge conflict marker'],
      [/\b(?:innerHTML\s*=|dangerouslySetInnerHTML\s*=|eval\s*\()/,'unsafe DOM or evaluation primitive'],
      [/(?:sk-[a-zA-Z0-9_-]{28,}|gh[pousr]_[a-zA-Z0-9]{24,})/,'credential-shaped literal']
    ];
    for(const [pattern,message] of rules)if(pattern.test(source))failures.push(path+': '+message);
    if(/\.(mjs|tsx?)$/.test(path)){
      const parsed=ts.createSourceFile(path,source,ts.ScriptTarget.ESNext,true);
      for(const diagnostic of parsed.parseDiagnostics)failures.push(path+': '+ts.flattenDiagnosticMessageText(diagnostic.messageText,' '));
    }
  }
}
for(const root of roots)walk(root);
if(failures.length){for(const failure of failures)console.error(failure);process.exitCode=1;}
else console.log('Source lint and credential-pattern checks passed.');

