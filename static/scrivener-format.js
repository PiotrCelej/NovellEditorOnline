import {t} from './i18n.js';
const MAX_FILE=10*1024*1024;
const fail=key=>{throw new Error(t(key==='limits'?'scrivener.limits':key==='encoding'?'scrivener.encoding':'scrivener.rtfInvalid'));};
const cleanText=text=>text.replace(/\r\n?/g,'\n');

// Decode RTF as text, never as HTML. Font charsets matter for older Polish files.
export function readRTF(bytes){
  if(bytes.length>MAX_FILE)fail('limits');
  let source='';for(let i=0;i<bytes.length;i+=32768)source+=String.fromCharCode(...bytes.subarray(i,i+32768));
  if(!/^\{\\rtf1\b/.test(source))fail('invalidRTF');
  const page=Number(source.match(/\\ansicpg(\d+)/)?.[1]||1252),defaultFont=Number(source.match(/\\deff(\d+)/)?.[1]||0);
  const charsets={0:page,1:page,2:1252,77:'macintosh',128:'shift_jis',129:'euc-kr',134:'gbk',136:'big5',161:1253,162:1254,163:1258,177:1255,178:1256,186:1257,204:1251,222:'windows-874',238:1250};
  const fonts=new Map();for(const match of source.matchAll(/\{\\f(\d+)\b([^{}]*)/g)){const charset=match[2].match(/\\fcharset(\d+)/);if(charset)fonts.set(Number(match[1]),charsets[charset[1]]||page);}
  const decoders=new Map(),output=[],stack=[];let state={skip:false,hidden:false,uc:1,font:defaultFont},fallback=0,run=[],ignoredObjects=false,closed=false;
  const decoder=()=>{const code=fonts.get(state.font)||page,key=typeof code==='number'?(code===65001?'utf-8':'windows-'+code):code;if(!decoders.has(key)){try{decoders.set(key,new TextDecoder(key,{fatal:true}));}catch{fail('encoding');}}return decoders.get(key);};
  const flush=()=>{if(run.length){try{output.push(decoder().decode(new Uint8Array(run)));}catch{fail('encoding');}run=[];}};
  const emit=text=>{flush();if(!state.skip&&!state.hidden)output.push(text);};
  const character=byte=>{if(fallback){fallback--;return;}if(!state.skip&&!state.hidden)run.push(byte);};
  const destinations=new Set(['fonttbl','colortbl','stylesheet','info','pict','object','objdata','listtable','listoverridetable','revtbl','rsidtbl','generator','filetbl','datastore','themedata','colorschememapping','header','headerl','headerr','footer','footerl','footerr','fldinst','annotation','footnote','shp','shpinst','xmlnstbl']);
  const symbols={emdash:'—',endash:'–',bullet:'•',lquote:'‘',rquote:'’',ldblquote:'“',rdblquote:'”',tab:'\t',line:'\n',par:'\n',cell:'\t',row:'\n',page:'\n',sect:'\n'};
  const control=/([a-z]+)(-?\d+)? ?/iy;
  for(let i=0;i<source.length;){
    const char=source[i++];
    if(closed){if(!/\s/.test(char))fail('invalidRTF');continue;}
    if(char==='{'){flush();if(stack.length>=256)fail('limits');stack.push({...state});continue;}
    if(char==='}'){flush();if(!stack.length)fail('invalidRTF');state=stack.pop();if(!stack.length)closed=true;continue;}
    if(char==='\r'||char==='\n')continue;
    if(char!=='\\'){character(char.charCodeAt(0));continue;}
    const next=source[i++];if(next===undefined)fail('invalidRTF');
    if(next==="'"){const hex=source.slice(i,i+2);if(!/^[a-f0-9]{2}$/i.test(hex))fail('invalidRTF');character(parseInt(hex,16));i+=2;continue;}
    if(!/[a-z]/i.test(next)){
      if(next==='*'){flush();state.skip=true;}
      else if(next==='\\'||next==='{'||next==='}')character(next.charCodeAt(0));
      else if(next==='~'||next==='_'){if(fallback)fallback--;else emit(next==='~'?'\u00a0':'\u2011');}
      continue;
    }
    control.lastIndex=i-1;const match=control.exec(source);if(!match)fail('invalidRTF');i=control.lastIndex;
    const word=match[1].toLowerCase(),value=match[2]===undefined?null:Number(match[2]);flush();
    if(word==='bin'){if(!Number.isSafeInteger(value)||value<0||i+value>source.length)fail('invalidRTF');i+=value;continue;}
    if(destinations.has(word)){if(['pict','object','footnote','annotation','shp'].includes(word))ignoredObjects=true;state.skip=true;continue;}
    if(word==='uc'){if(!Number.isInteger(value)||value<0||value>32)fail('invalidRTF');state.uc=value;}
    else if(word==='u'){if(!Number.isInteger(value)||value< -32768||value>65535)fail('invalidRTF');emit(String.fromCharCode((value+65536)%65536));fallback=state.uc;}
    else if(word==='f'&&value!==null)state.font=value;
    else if(word==='v')state.hidden=value!==0;
    else if(word==='plain'){state.font=defaultFont;state.hidden=false;}
    else if(Object.hasOwn(symbols,word)){if(fallback)fallback--;else emit(symbols[word]);}
  }
  flush();if(stack.length||!closed)fail('invalidRTF');
  return {text:cleanText(output.join('')),ignoredObjects};
}


// A plain-text RTF writer: Unicode UTF-16 units, escaped syntax, real paragraphs.
// https://learn.microsoft.com/en-us/openspecs/exchange_server_protocols/ms-oxrtfex/1e44fa4c-3ea3-402c-8b21-fb19a617e43b
export function writeRTF(text){
  let body='';
  for(let i=0;i<text.length;i++){
    const char=text[i],code=text.charCodeAt(i);
    if(char==='\\'||char==='{'||char==='}')body+='\\'+char;
    else if(char==='\n')body+='\\par\n';
    else if(char==='\t')body+='\\tab ';
    else if(code>=32&&code<127)body+=char;
    else body+='\\u'+(code>32767?code-65536:code)+'?';
  }
  return new TextEncoder().encode('{\\rtf1\\ansi\\ansicpg1252\\uc1\\fromtext '+body+'}');
}
