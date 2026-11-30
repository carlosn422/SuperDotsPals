import React,{useEffect,useId,useRef,useState} from 'react';
import {Animated,Easing,Text,TouchableOpacity,View} from 'react-native';
import Svg,{ClipPath,Defs,LinearGradient,Path,Stop} from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import {CUP_VIEWBOX,cupPath,wavePath} from './Drinks';
import {useReduceMotion} from './CircleComponents';

type Kind='water'|'caffeine';
export const DRINK_COLORS:Record<Kind,{color:string;tint:string;dark:string}>={
 water:{color:'#4A9BEA',tint:'#E1F0FD',dark:'#2F78C4'},
 caffeine:{color:'#C47F4E',tint:'#FAECE1',dark:'#9A5C32'},
};
const CHOICES:Record<Kind,{label:string;n:number}[]>={
 water:[{label:'4 oz',n:4},{label:'8 oz',n:8},{label:'12 oz',n:12},{label:'16 oz',n:16}],
 caffeine:[{label:'Americano',n:95},{label:'Latte',n:80},{label:'Espresso',n:64},{label:'Tea',n:30}],
};
const DEFAULT:Record<Kind,number>={water:8,caffeine:95};
const unit=(k:Kind,n:number)=>k==='water'?`${n} oz`:`${n} mg`;
const CUP=cupPath();

/** The drink page's glass, small, filled to today's level. The liquid sloshes in when it rises. */
export function MiniCup({kind,progress,size=44}:{kind:Kind;progress:number;size?:number}){
 const c=DRINK_COLORS[kind],reduce=useReduceMotion();
 const id=useId().replace(/[^a-zA-Z0-9]/g,''),target=Math.max(0,Math.min(1,progress));
 const anim=useRef(new Animated.Value(target)).current;
 const [level,setLevel]=useState(target);
 useEffect(()=>{const l=anim.addListener(({value})=>setLevel(value));return()=>anim.removeListener(l)},[anim]);
 useEffect(()=>{if(reduce){anim.setValue(target);return}
  Animated.timing(anim,{toValue:target,duration:700,easing:Easing.out(Easing.quad),useNativeDriver:false}).start()},[target,reduce,anim]);
 return <Svg width={size} height={size*1.1} viewBox={CUP_VIEWBOX}>
  <Defs>
   <ClipPath id={'mc'+id}><Path d={CUP}/></ClipPath>
   <LinearGradient id={'ml'+id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.color} stopOpacity={0.7}/><Stop offset="1" stopColor={c.color}/></LinearGradient>
  </Defs>
  <Path d={CUP} fill={c.color+'1F'}/>
  {level>0?<Path d={wavePath(Math.max(level,0.06),level*24)} fill={`url(#ml${id})`} clipPath={`url(#mc${id})`}/>:null}
  <Path d={CUP} fill="none" stroke={c.dark} strokeWidth={14} strokeLinejoin="round"/>
 </Svg>;
}

/** Today row: tap the cup to pour the usual amount, hold it to pick one, tap the row for the full page. */
export function DrinkQuickRow({kind,label,detail,value,goal,adding,onOpen,onAdd}:{kind:Kind;label:string;detail:string;value:number;goal:number;adding:boolean;onOpen:()=>void;onAdd:(delta:number)=>Promise<boolean>|void}){
 const c=DRINK_COLORS[kind],reduce=useReduceMotion();
 const [picking,setPicking]=useState(false);
 const [last,setLast]=useState<number|null>(null);
 const [bubble,setBubble]=useState<string|null>(null);
 const fly=useRef(new Animated.Value(0)).current,pop=useRef(new Animated.Value(1)).current;
 const undoTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(undoTimer.current)clearTimeout(undoTimer.current)},[]);
 const celebrate=(text:string,big:boolean)=>{
  setBubble(text);fly.setValue(0);
  if(reduce){setTimeout(()=>setBubble(null),1200);return}
  Animated.parallel([
   Animated.timing(fly,{toValue:1,duration:900,easing:Easing.out(Easing.quad),useNativeDriver:true}),
   Animated.sequence([Animated.timing(pop,{toValue:big?1.25:1.12,duration:120,useNativeDriver:true}),Animated.spring(pop,{toValue:1,friction:3,useNativeDriver:true})]),
  ]).start(()=>setBubble(null));
 };
 const pour=async(n:number)=>{
  if(adding)return;setPicking(false);
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});
  const ok=await onAdd(n);if(ok===false)return;
  const reached=kind==='water'&&value<goal&&value+n>=goal;
  if(reached)void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  celebrate(reached?'🎉':'+'+unit(kind,n),reached);
  setLast(n);if(undoTimer.current)clearTimeout(undoTimer.current);undoTimer.current=setTimeout(()=>setLast(null),5000);
 };
 const undo=async()=>{if(last===null||adding)return;const n=last;setLast(null);await onAdd(-n)};
 const done=kind==='water'&&value>=goal;
 return <View style={{backgroundColor:'#FFFFFF',borderBottomColor:'#F0EEF5',borderBottomWidth:1}}>
  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}. ${detail}. Open ${label}`} onPress={onOpen} activeOpacity={0.85} style={{paddingVertical:10,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12}}>
   <TouchableOpacity accessibilityRole="button" accessibilityLabel={kind==='water'?`Add ${DEFAULT.water} ounces of water`:`Add one coffee, ${DEFAULT.caffeine} milligrams`} accessibilityHint="Hold to choose an amount" disabled={adding}
    onPress={()=>void pour(DEFAULT[kind])} onLongPress={()=>{void Haptics.selectionAsync().catch(()=>{});setPicking(p=>!p)}} delayLongPress={280}
    hitSlop={6} style={{width:54,height:58,borderRadius:18,backgroundColor:c.tint,alignItems:'center',justifyContent:'center',borderBottomWidth:4,borderBottomColor:c.color+'55',opacity:adding?0.6:1}}>
    <Animated.View style={{transform:[{scale:pop}]}}><MiniCup kind={kind} progress={goal?value/goal:0} size={36}/></Animated.View>
    <View style={{position:'absolute',right:-4,top:-4,width:20,height:20,borderRadius:10,backgroundColor:c.color,borderWidth:2,borderColor:'#fff',alignItems:'center',justifyContent:'center'}}><Ionicons name="add" size={13} color="#fff"/></View>
    {bubble?<Animated.Text pointerEvents="none" style={{position:'absolute',top:-6,fontSize:13,fontWeight:'900',color:c.dark,opacity:fly.interpolate({inputRange:[0,0.7,1],outputRange:[1,1,0]}),transform:[{translateY:fly.interpolate({inputRange:[0,1],outputRange:[0,-30]})}]}}>{bubble}</Animated.Text>:null}
   </TouchableOpacity>
   <View style={{flex:1,gap:3}}>
    <Text style={{fontWeight:'800',color:'#1D2B33',fontSize:15}}>{label}</Text>
    <Text style={{color:done?'#2E9A6B':'#6E7D86',fontSize:12,fontWeight:done?'800':'400'}}>{done?`Goal reached · ${value} oz 🎉`:detail}</Text>
   </View>
   {last!==null?<TouchableOpacity accessibilityRole="button" accessibilityLabel={`Undo ${unit(kind,last)}`} onPress={()=>void undo()} style={{flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:11,paddingVertical:7,borderRadius:14,backgroundColor:'#F1F3F5'}}><Ionicons name="arrow-undo" size={13} color="#6E7D86"/><Text style={{fontSize:12,fontWeight:'800',color:'#6E7D86'}}>Undo</Text></TouchableOpacity>
    :<Ionicons name="chevron-forward" size={18} color="#B5C0C6"/>}
  </TouchableOpacity>
  {picking?<View style={{flexDirection:'row',gap:7,paddingHorizontal:13,paddingBottom:12}}>
   {CHOICES[kind].map(o=><TouchableOpacity key={o.label} accessibilityRole="button" accessibilityLabel={kind==='water'?`Add ${o.n} ounces`:`Add ${o.label}, ${o.n} milligrams`} disabled={adding} onPress={()=>void pour(o.n)}
    style={{flex:1,alignItems:'center',paddingVertical:9,borderRadius:14,backgroundColor:c.tint,borderBottomWidth:3,borderBottomColor:c.color+'66'}}>
    <Text style={{fontSize:12,fontWeight:'900',color:c.dark}} numberOfLines={1} adjustsFontSizeToFit>{o.label}</Text>
    {kind==='caffeine'?<Text style={{fontSize:10,color:'#6E7D86'}}>{o.n} mg</Text>:null}
   </TouchableOpacity>)}
  </View>:null}
 </View>;
}
