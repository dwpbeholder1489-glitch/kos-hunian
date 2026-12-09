import {knownNumber} from './finance-workspace.mjs';

export function bookDelta(value, prior) {
 const a=knownNumber(value), b=knownNumber(prior);
 return a===null||b===null||b===0?null:(a-b)/Math.abs(b);
}

// Draw negative values from a shared zero baseline; null data is never plotted as zero.
export function bookChart(rows=[]) {
 const money=['revenue','cogs','net_income'];
 const data=rows.filter(x=>/^\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(x?.month??'')).slice(-6);
 const values=data.flatMap(row=>money.map(k=>knownNumber(row[k]))).filter(x=>x!==null);
 if(!values.length)return {points:[],ticks:[],profitLine:''};
 const min=Math.min(0,...values), max=Math.max(0,...values);
 const low=min, high=max===min?max+1:max, y=(v)=>125-(v-low)/(high-low)*111;
 const step=378/Math.max(1,data.length), barSize=Math.min(19,step*.24);
 const bar=(v,x)=>v===null?null:{x,y:Math.min(y(0),y(v)),width:barSize,height:Math.abs(y(v)-y(0))};
 const points=data.map((raw,i)=>{
  const x=50+step*(i+.5),net=knownNumber(raw.net_income);
  return {month:raw.month,x,raw,revenue:bar(knownNumber(raw.revenue),x-barSize-1),cogs:bar(knownNumber(raw.cogs),x+1),profitY:net===null?null:y(net)};
 });
 const tickValues=[...new Set([low,(high+low)/2,high,...(low<0&&high>0?[0]:[])])].sort((a,b)=>b-a);
 const ticks=tickValues.map(v=>({v,y:y(v)}));
 const profitLine=points.map((p,i)=>p.profitY===null?'':`${i>0&&points[i-1].profitY!==null?'L':'M'}${p.x} ${p.profitY}`).filter(Boolean).join(' ');
 return {points,ticks,profitLine};
}
