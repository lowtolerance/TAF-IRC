import {measure} from './vendor/src/term/measure.js'

// Split only at TAF display boundaries. Keep the original text for storage.
export function wrapLine(text,width,encoding='utf8'){
  const rows=[]
  if(!Number.isInteger(width)||width<1)throw RangeError('Invalid width')
  if(/^[ -~]*$/.test(text)){
    for(let i=0;i<text.length;i+=width)rows.push(text.slice(i,i+width))
    return rows.length?rows:['']
  }
  let cells=0,line=''
  for(const run of measure(text,{width:'grapheme',encoding})){
    if(cells && cells+run.cells>width){rows.push(line);line='';cells=0}
    line+=run.cells>width?'?':run.display
    cells+=Math.min(width,run.cells)
  }
  rows.push(line)
  return rows
}
