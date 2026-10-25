// Portable identities within an export, never arbitrary filesystem paths.
export function validScrivenerPath(name){
  if(typeof name!=='string')return false;
  const parts=name.split('/');
  if(parts.length>2||parts.length===2&&!['Draft','Notes'].includes(parts[0]))return false;
  const leaf=parts.at(-1);
  return leaf.length>0&&leaf.length<=255&&/\.(txt|rtf)$/i.test(leaf)&&!/[\\/\x00-\x1f<>:"|?*]/.test(leaf)&&!/[. ]$/.test(leaf)&&!/^\.{1,2}$/.test(leaf)&&! /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(leaf);
}
export const SCRIVENER_ROLES=['part','chapter','folder','scene','characterFolder','placeFolder','character','place','note','ignore'];
export const STRUCTURE_ROLES=['part','chapter','folder'];
