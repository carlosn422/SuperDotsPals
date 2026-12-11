import React,{useId} from 'react';
import Svg,{ClipPath,Defs,Path} from 'react-native-svg';

// MoodPals coffee cup: orange outlined cup with a handle, filled with coffee up to `level` (0...1).
const FULL={body:'#FFF6EE',line:'#C1642A',coffee:'#A9705B'};
const TOP=30,BOTTOM=76;
const BOWL='M14 24 H74 V48 C74 66 62 76 44 76 C26 76 14 66 14 48 Z';

const coffeePath=(level:number,phase=0)=>{
 const l=Math.max(0,Math.min(1,level)),top=BOTTOM-(BOTTOM-TOP)*l,amp=l>=1?0:3;
 let d=`M14 ${BOTTOM} L14 ${top}`;
 for(let x=14;x<=78;x+=4)d+=` L${x} ${top+amp*Math.sin((x-14)/60*2*Math.PI+phase)}`;
 return d+` L78 ${BOTTOM} Z`;
};

/** Pass `color` for a one-colour cup (for example white on a coloured button); leave it out for the full-colour cup. */
export function MugIcon({size=24,level=0.48,color}:{size?:number;level?:number;color?:string}){
 const id='mug'+useId().replace(/[^a-zA-Z0-9]/g,'');
 const c=color?{body:color+'38',line:color,coffee:color+'99'}:FULL;
 return <Svg width={size} height={size} viewBox="8 6 88 88">
  <Defs><ClipPath id={id}><Path d={BOWL}/></ClipPath></Defs>
  <Path d={BOWL} fill={c.body}/>
  {level>0?<Path d={coffeePath(level,level*10)} fill={c.coffee} clipPath={`url(#${id})`}/>:null}
  <Path d="M74 32 h6 a11 11 0 0 1 0 22 h-7" fill="none" stroke={c.line} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round"/>
  <Path d={BOWL} fill="none" stroke={c.line} strokeWidth={4.5} strokeLinejoin="round"/>
 </Svg>;
}
