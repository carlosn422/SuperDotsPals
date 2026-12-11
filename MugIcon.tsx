import React,{useId} from 'react';
import Svg,{ClipPath,Defs,Path,Rect} from 'react-native-svg';

// MoodPals coffee mug: pink mug with a handle, filled with coffee up to `level` (0...1).
const FULL={body:'#F9E3DA',handle:'#E0A090',rim:'#EFC6B8',coffee:'#A9705B',line:'#E0A090'};
const TOP=20,BOTTOM=82;

const coffeePath=(level:number,phase=0)=>{
 const l=Math.max(0,Math.min(1,level)),top=BOTTOM-(BOTTOM-TOP)*l,amp=l>=1?0:4;
 let d=`M14 ${BOTTOM} L14 ${top}`;
 for(let x=14;x<=82;x+=4)d+=` L${x} ${top+amp*Math.sin((x-14)/68*2*Math.PI+phase)}`;
 return d+` L82 ${BOTTOM} Z`;
};

/** Pass `color` for a one-colour mug (for example white on a coloured button); leave it out for the full-colour mug. */
export function MugIcon({size=24,level=0.48,color}:{size?:number;level?:number;color?:string}){
 const id='mug'+useId().replace(/[^a-zA-Z0-9]/g,'');
 const c=color?{body:color+'38',handle:color+'99',rim:color+'59',coffee:color,line:color+'99'}:FULL;
 return <Svg width={size} height={size} viewBox="4 -6 110 110">
  <Defs><ClipPath id={id}><Rect x={14} y={TOP} width={68} height={BOTTOM-TOP} rx={10}/></ClipPath></Defs>
  <Path d="M84 26 h8 a14 14 0 0 1 0 28 h-8" fill="none" stroke={c.handle} strokeWidth={9}/>
  <Rect x={8} y={10} width={80} height={78} rx={16} fill={c.body}/>
  {level>0?<Path d={coffeePath(level,level*10)} fill={c.coffee} clipPath={`url(#${id})`}/>:null}
  <Rect x={12} y={14} width={72} height={8} rx={4} fill={c.rim}/>
  <Rect x={10} y={12} width={76} height={74} rx={14} fill="none" stroke={c.line} strokeWidth={4}/>
 </Svg>;
}
