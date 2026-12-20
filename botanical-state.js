// Pure helpers: saved values remain stable through undo, reload and migration.
export const DENSITIES=[65,25,30,15,12,20];
export const sizeOf=v=>Number.isFinite(v)?Math.max(.45,Math.min(1.8,v)):1;
export const seedOf=(id,x,z)=>((Math.imul(id||1,2654435761)^Math.imul(Math.round(x*1000),1597334677)^Math.round(z*1000))>>>0);
export function migrateItem(o,old=false){let type=o.type==='bonsaiClassic'?'bonsai':o.type;let variant=Number.isInteger(o.variant)&&o.variant>=0?o.variant:0;if(old&&variant===0){if(type==='maple')variant=1;if(type==='sakura')variant=3;}return {...o,type,variant,size:sizeOf(o.size),seed:Number.isInteger(o.seed)?o.seed:seedOf(o.id,o.x,o.z)};}
export function densitiesOf(d){return DENSITIES.map((v,i)=>Number.isFinite(d?.[i])?Math.max(0,Math.min(100,d[i])):v);}
