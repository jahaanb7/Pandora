import assert from 'node:assert/strict';
const luminance = hex => hex.match(/[a-f\d]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
for (const [name,fg,bg,min] of [
  ['body','#202d35','#e4ecf1',7], ['small accent','#8f3d12','#e4ecf1',4.5],
  ['large verdict','#ad4d1c','#e4ecf1',4.5], ['camera','#e4ecf1','#202d35',7],
  ['selected camera','#e4ecf1','#40515d',4.5],
]) {
  const a=luminance(fg),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  console.log(`${name}: ${ratio.toFixed(2)}:1`);assert.ok(ratio>=min,name);
}
