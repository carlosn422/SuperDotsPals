import React,{useId} from 'react';
import Svg,{ClipPath,Defs,Path,Rect} from 'react-native-svg';

// MoodPals coffee mug: pink mug with a handle, filled with coffee up to `level` (0...1).
const FULL={body:'#F9E3DA',handle:'#D98E7A',rim:'#EFC6B8',coffee:'#A9705B',line:'#D98E7A'};
const TOP=22,BOTTOM=84;

const coffeePath=(level:number,phase=0)=>{
 const l=Math.max(0,Math.min(1,level)),top=BOTTOM-(BOTTOM-TOP)*l,amp=l>=1?0:4;
 let d=`M21 ${BOTTOM} L21 ${top}`;
 for(let x=21;x<=77;x+=4)d+=` L${x} ${top+amp*Math.sin((x-21)/54*2*Math.PI+phase)}`;
 return d+` L77 ${BOTTOM} Z`;
};

/** Pass `color` for a one-colour mug (for example white on a coloured button); leave it out for the full-colour mug. */
export function MugIcon({size=24,level=0.48,color}:{size?:number;level?:number;color?:string}){
 const id='mug'+useId().replace(/[^a-zA-Z0-9]/g,'');
 const c=color?{body:color+'38',handle:color+'99',rim:color+'59',coffee:color,line:color+'99'}:FULL;
 return <Svg width={size} height={size} viewBox="15 4 90 90">
  <Defs><ClipPath id={id}><Rect x={21} y={TOP} width={54} height={BOTTOM-TOP} rx={11}/></ClipPath></Defs>
  <Path d="M78 28 h6 a14 14 0 0 1 0 28 h-6" fill="none" stroke={c.handle} strokeWidth={8}/>
  <Rect x={18} y={11} width={60} height={76} rx={14} fill={c.body}/>
  {level>0?<Path d={coffeePath(level,level*10)} fill={c.coffee} clipPath={`url(#${id})`}/>:null}
  <Rect x={22} y={17} width={52} height={6} rx={3} fill={c.rim}/>
  <Rect x={21} y={14} width={54} height={70} rx={11} fill="none" stroke={c.line} strokeWidth={6}/>
 </Svg>;
}
