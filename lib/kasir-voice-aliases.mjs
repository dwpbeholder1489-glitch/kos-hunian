// Adaptive choices can rank suggestions, but a split vote must not choose a winner.
export function groupVoiceAliases(rows, local={}) {
  const groups=new Map();
  for (const row of Array.isArray(rows)?rows:[]) {
    if (typeof row?.alias!=='string' || !row.alias || row.alias.length>100 || !row.productId || !row.unit || !(Number(row.count)>0)) continue;
    if (!groups.has(row.alias)) groups.set(row.alias,new Map());
    const byChoice=groups.get(row.alias);
    const key=row.productId+'|'+row.unit;
    byChoice.set(key,{productId:row.productId,unit:row.unit,count:Number(row.count)});
  }
  const result=new Map(Object.entries(local || {}));
  for (const [alias, choices] of groups) {
    const ranked=[...choices.values()].sort((a,b)=>b.count-a.count);
    if (ranked.length===1 || ranked[0].count>ranked[1].count) result.set(alias,ranked[0]);
    else result.delete(alias);
  }
  return Object.fromEntries(result);
}
