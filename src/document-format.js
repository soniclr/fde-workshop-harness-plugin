// Read-only, dependency-free document presentation. Never interpret raw HTML.
export function odEscape(value){return String(value??'').replace(/[&<>"'\r]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','\r':'&#13;'}[char]));}

function odLinkAt(text,start){
  const labelEnd=text.indexOf('](',start+1);
  if(labelEnd<0||text.slice(start+1,labelEnd).includes('['))return null;
  let depth=1,index=labelEnd+2;
  for(;index<text.length;index++){
    if(text[index]==='\\'){index++;continue;}
    if(text[index]==='(')depth++;
    if(text[index]===')'&&!--depth)break;
  }
  if(depth)return null;
  return {label:text.slice(start+1,labelEnd),destination:text.slice(labelEnd+2,index).trim(),end:index+1};
}
function odSafeUrl(value){
  if(!/^https?:\/\/[^\s<>"']+$/i.test(value))return null;
  try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&url.hostname?url.href:null;}catch{return null;}
}
function odInline(value,depth=0){
  const text=String(value),pieces=[];
  // Very long lines and deeply nested markup remain readable literal text.
  if(depth>8||text.length>16000)return odEscape(text);
  for(let index=0;index<text.length;){
    const char=text[index];
    if(char==='\\'&&/[\\`*{}\[\]()#+\-.!_>|]/.test(text[index+1]||'')){pieces.push(odEscape(text[index+1]));index+=2;continue;}
    if(char==='`'){
      const marker=/^`+/.exec(text.slice(index))[0],end=text.indexOf(marker,index+marker.length);
      if(end>=0){pieces.push('<code>'+odEscape(text.slice(index+marker.length,end))+'</code>');index=end+marker.length;continue;}
    }
    if(char==='!'&&text[index+1]==='['){
      const image=odLinkAt(text,index+1);
      if(image){pieces.push('<span class="od-media-placeholder">[图片'+(image.label?'：'+odEscape(image.label):'')+'，未加载]</span>');index=image.end;continue;}
    }
    if(char==='['){
      const link=odLinkAt(text,index);
      if(link){
        const url=odSafeUrl(link.destination),label=odInline(link.label,depth+1);
        pieces.push(url?'<a href="'+odEscape(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>':label+' <span class="od-link-text">('+odEscape(link.destination)+')</span>');
        index=link.end;continue;
      }
    }
    if(text.startsWith('**',index)||text.startsWith('__',index)){
      const marker=text.slice(index,index+2),end=text.indexOf(marker,index+2);
      if(end>index+2){pieces.push('<strong>'+odInline(text.slice(index+2,end),depth+1)+'</strong>');index=end+2;continue;}
    }
    pieces.push(odEscape(char));index++;
  }
  return pieces.join('');
}
function odFence(line){return /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);}
function odHeading(line){return /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line);}
function odList(line){return /^ {0,3}([-+*]|\d{1,9}[.)])[ \t]+(.+)$/.exec(line);}
function odRule(line){return /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/.test(line);}
function odTableCells(line){
  const text=line.trim(),cells=[''];let ticks=0,lastDelimiter=false;
  for(let index=0;index<text.length;index++){
    if(text[index]==='\\'&&index+1<text.length){cells[cells.length-1]+=text.slice(index,index+2);index++;lastDelimiter=false;continue;}
    if(text[index]==='`'){
      const marker=/^`+/.exec(text.slice(index))[0];
      if(!ticks)ticks=marker.length;else if(ticks===marker.length)ticks=0;
      cells[cells.length-1]+=marker;index+=marker.length-1;lastDelimiter=false;continue;
    }
    if(text[index]==='|'&&!ticks){cells.push('');lastDelimiter=true;}
    else{cells[cells.length-1]+=text[index];lastDelimiter=false;}
  }
  if(text.startsWith('|'))cells.shift();
  if(lastDelimiter)cells.pop();
  return cells.map(cell=>cell.trim());
}
function odTableStart(lines,index){
  if(index+1>=lines.length||!lines[index].includes('|'))return null;
  const headings=odTableCells(lines[index]),rules=odTableCells(lines[index+1]);
  return headings.length&&headings.length===rules.length&&rules.every(rule=>/^:?-{3,}:?$/.test(rule))?{headings,rules}:null;
}
function odBlockStart(lines,index){return odFence(lines[index])||odHeading(lines[index])||odList(lines[index])||/^ {0,3}>/.test(lines[index])||odRule(lines[index])||odTableStart(lines,index);}
function odParagraph(lines){return '<p>'+odInline(lines.join('\n')).replace(/\n/g,'<br>')+'</p>';}

export function odMarkdown(value){
  const lines=String(value??'').replace(/\r\n?/g,'\n').split('\n'),blocks=[];
  for(let index=0;index<lines.length;){
    if(!lines[index].trim()){index++;continue;}
    const fence=odFence(lines[index]),heading=odHeading(lines[index]),list=odList(lines[index]),table=odTableStart(lines,index);
    if(fence){
      const marker=fence[1],language=fence[2].trim().split(/\s+/)[0],code=[];index++;
      while(index<lines.length){
        const closing=/^ {0,3}(`+|~+)[ \t]*$/.exec(lines[index]);
        if(closing&&closing[1][0]===marker[0]&&closing[1].length>=marker.length){index++;break;}
        code.push(lines[index++]);
      }
      blocks.push('<pre class="od-code-block"><code'+(/^[\w+-]{1,32}$/.test(language)?' class="language-'+odEscape(language)+'"':'')+'>'+odEscape(code.join('\n'))+'</code></pre>');continue;
    }
    if(heading){const level=heading[1].length;blocks.push('<h'+level+'>'+odInline(heading[2].replace(/[ \t]+#+[ \t]*$/,''))+'</h'+level+'>');index++;continue;}
    if(table){
      const align=table.rules.map(rule=>rule.endsWith(':')?(rule.startsWith(':')?'center':'right'):'left'),rows=[];index+=2;
      while(index<lines.length&&lines[index].trim()&&lines[index].includes('|')){
        const cells=odTableCells(lines[index]);if(cells.length<2&&table.headings.length>1)break;
        rows.push('<tr>'+cells.map((cell,column)=>'<td class="od-align-'+(align[column]||'left')+'">'+odInline(cell)+'</td>').join('')+'</tr>');index++;
      }
      blocks.push('<div class="od-table-wrap"><table><thead><tr>'+table.headings.map((cell,column)=>'<th scope="col" class="od-align-'+align[column]+'">'+odInline(cell)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>');continue;
    }
    if(list){
      const ordered=/\d/.test(list[1]),tag=ordered?'ol':'ul',items=[],start=ordered?Number.parseInt(list[1],10):1;
      while(index<lines.length){const item=odList(lines[index]);if(!item||/\d/.test(item[1])!==ordered)break;items.push('<li>'+odInline(item[2])+'</li>');index++;}
      blocks.push('<'+tag+(ordered&&start!==1?' start="'+start+'"':'')+'>'+items.join('')+'</'+tag+'>');continue;
    }
    if(/^ {0,3}>/.test(lines[index])){
      const quote=[];
      while(index<lines.length&&/^ {0,3}>/.test(lines[index]))quote.push(lines[index++].replace(/^ {0,3}> ?/,''));
      blocks.push('<blockquote>'+odParagraph(quote)+'</blockquote>');continue;
    }
    if(odRule(lines[index])){blocks.push('<hr>');index++;continue;}
    const paragraph=[lines[index++]];
    while(index<lines.length&&lines[index].trim()&&!odBlockStart(lines,index))paragraph.push(lines[index++]);
    blocks.push(odParagraph(paragraph));
  }
  return blocks.join('\n');
}

export function odDocument(path,content){
  const original=String(content??''),extension=String(path??'').split('.').at(-1).toLowerCase();let body,kind;
  if(['md','markdown'].includes(extension)){kind='markdown';body=odMarkdown(original);}
  else if(extension==='json'){
    kind='json';let formatted=original;try{formatted=JSON.stringify(JSON.parse(original),null,2);}catch{}
    body='<pre class="od-code-block"><code>'+odEscape(formatted)+'</code></pre>';
  }else{kind=['html','htm','xml','svg','js','ts','py','css','sh','sql','yaml','yml'].includes(extension)?'code':'text';body='<pre class="od-plaintext"><code>'+odEscape(original)+'</code></pre>';}
  return '<article class="od-document od-'+kind+'">'+body+'</article><details class="od-raw"><summary>查看原始内容</summary><pre class="source-preview"><code>'+odEscape(original)+'</code></pre></details>';
}
