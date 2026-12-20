export const N=97,SIZE=10,STEP=SIZE/(N-1),MIN=-.48,MAX=.9;
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function initialHeight(x,z,empty=false){return empty?.03:.03+.37*Math.exp(-((x+2.6)**2+(z+2.4)**2)/3.3)+.19*Math.exp(-((x-3.1)**2+(z+2)**2)/2.5)-.12*Math.exp(-((x-2.2)**2+(z-1.6)**2)/1.9);}
// Rounded superellipse with asymmetric, smooth natural shoreline. Same radial mapping for all systems.
export function factor(x,z){if(!x&&!z)return 1;let a=Math.atan2(z,x),c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));return Math.max(c,s)/Math.pow(c**5+s**5,1/5)*(1+.045*Math.sin(3*a+.8)+.035*Math.cos(5*a-.4));}
export function toWorld(x,z){let f=factor(x,z);return [x*f,z*f];}
export function toGrid(x,z){let f=factor(x,z);return [x/f,z/f];}
export function inside(x,z,margin=0){let [u,v]=toGrid(x,z);return Math.max(Math.abs(u),Math.abs(v))<=5-margin;}
export function fit(x,z,margin=.3){let [u,v]=toGrid(x,z),r=Math.max(Math.abs(u),Math.abs(v));if(r>5-margin){u*= (5-margin)/r;v*= (5-margin)/r;}return toWorld(u,v);}
export function sampleGrid(data,x,z){let a=clamp((x+5)/STEP,0,N-1),b=clamp((z+5)/STEP,0,N-1),i=Math.min(N-2,Math.floor(a)),j=Math.min(N-2,Math.floor(b)),u=a-i,v=b-j,k=j*N+i;return (data[k]*(1-u)+data[k+1]*u)*(1-v)+(data[k+N]*(1-u)+data[k+N+1]*u)*v;}
export function sample(data,x,z){return sampleGrid(data,...toGrid(x,z));}
export const points=Array.from({length:N*N},(_,k)=>toWorld(k%N*STEP-5,Math.floor(k/N)*STEP-5));
export function weight(d,soft=.7){return d>=1?0:Math.pow(Math.max(0,1-d*d),.35+soft*3);}
export function brushVertices(x,z,r,soft,fn){for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){let k=j*N+i,[px,pz]=points[k],d=Math.hypot(px-x,pz-z)/r;if(d<1)fn(k,weight(d,soft),px,pz);}}
export function sculpt(data,x,z,r,strength,kind,soft=.7,original=null){let old=kind==='smooth'?data.slice():data;brushVertices(x,z,r,soft,(k,w,px,pz)=>{let h=data[k];if(kind==='raise'||kind==='lower')h+=strength*w*(kind==='raise'?1:-1);else if(kind==='flat'||kind==='restore')h+=((kind==='restore'?(original?.[k]??initialHeight(px,pz)):.03)-h)*Math.min(1,strength*7*w);else if(kind==='smooth'){let avg=(old[k]+old[k-1]+old[k+1]+old[k-N]+old[k+N])/5;h+=(avg-h)*Math.min(1,strength*12*w);}data[k]=clamp(h,MIN,MAX);});}
export function migrateGrid(data){return Float32Array.from(points,([x,z])=>sampleGrid(data,x,z));}
export function paintWeights(weights,x,z,r,target,strength,soft){brushVertices(x,z,r,soft,(k,w)=>{let a=clamp(w*strength,0,1);for(let t=0;t<8;t++)weights[t][k]=weights[t][k]*(1-a)+(t===target?a:0);});}
