import React,{useEffect,useMemo,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,ScrollView,Text,TouchableOpacity,View} from 'react-native';
import Svg,{Circle} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {CircleGroup,CircleMood,MOOD_TINTS,moodLabel} from './LittleSignalsData';
import {CircleStore,useCircle} from './CircleStore';
import {CT,MoodPalThumb} from './CircleComponents';
import {PersonAvatar,conversationsFor,firstName,latestMood,personName} from './CircleConversations';

const ACircle=Animated.createAnimatedComponent(Circle);
const P=48,G=46,ME=56,PAGE=12,INNER=6,GREEN='#2E9A6B';
const FILL:CircleMood[]=['Joyful','Calm','Tired'];
const chunk=<T,>(a:T[],n:number)=>{const out:T[][]=[];for(let i=0;i<a.length;i+=n)out.push(a.slice(i,i+n));return out};

function GroupDot({store,g}:{store:CircleStore;g:CircleGroup}){
 const moods=g.memberIds.map(id=>latestMood(store,id)?.mood).filter(Boolean) as CircleMood[];
 const shown=[...moods,...FILL].slice(0,g.memberIds.length>=3?3:2);
 return <View style={{width:G,height:G,borderRadius:G/2,backgroundColor:g.color+'24',alignItems:'center',justifyContent:'center'}}>
  <View style={{flexDirection:'row',marginTop:2}}>{shown.map((m,i)=><View key={i} style={{marginLeft:i?-6:0}}><MoodPalThumb mood={m} size={18}/></View>)}</View>
  <Text style={{fontSize:11,fontWeight:'900',color:g.color,marginTop:-2}}>{g.memberIds.length}</Text>
 </View>;
}

type Props={onAdd:()=>void;onOpen:(id:string)=>void;onSignal:(ids:string[])=>void;onGroup:(id:string)=>void;onGroups:()=>void};
export default function CircleRing({onAdd,onOpen,onSignal,onGroup,onGroups}:Props){
 const store=useCircle();
 const [w,setW]=useState(0);const [page,setPage]=useState(0);
 const [selecting,setSelecting]=useState(false);const [sel,setSel]=useState<Set<string>>(new Set());
 const pager=useRef<ScrollView>(null);
 const pop=useRef(new Animated.Value(0)).current,draw=useRef(new Animated.Value(0)).current,breath=useRef(new Animated.Value(0)).current;
 const {order,fresh}=useMemo(()=>{
  const conv=conversationsFor(store);const known=new Set(store.friends.map(f=>f.id));const seen=new Set<string>();const ids:string[]=[];
  const add=(id:string)=>{if(known.has(id)&&!seen.has(id)){seen.add(id);ids.push(id)}};
  conv.filter(c=>c.unread).forEach(c=>add(c.id));conv.forEach(c=>add(c.id));store.friends.forEach(f=>add(f.id));
  return {order:ids,fresh:new Set(conv.filter(c=>c.unread).map(c=>c.id))};
 },[store]);
 // Two friends with the same first name get a last initial ("Bonnie N.") so they can be told apart.
 const dupFirst=useMemo(()=>{const c=new Map<string,number>();order.forEach(id=>{const f=firstName(personName(store,id).name);c.set(f,(c.get(f)||0)+1)});return new Set([...c].filter(([,n])=>n>1).map(([f])=>f))},[order,store]);
 const first=order.length>PAGE-1?order.slice(0,PAGE-2):order;
 const pages=[first,...chunk(order.slice(first.length),PAGE)];
 const groups=store.groups.length>INNER?store.groups.slice(0,INNER-1):store.groups;
 const moreGroups=store.groups.length-groups.length;
 const me=[...store.myMoods].filter(m=>m.active&&Date.parse(m.expiresAt)>Date.now()).sort((a,b)=>b.sharedAt.localeCompare(a.sharedAt))[0]?.mood;
 const anyNew=fresh.size>0;
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceMotionEnabled().then(reduce=>{if(!live)return;
  if(reduce){pop.setValue(1);draw.setValue(1);return}
  Animated.timing(draw,{toValue:1,duration:520,easing:Easing.out(Easing.cubic),useNativeDriver:false}).start();
  Animated.timing(pop,{toValue:1,duration:1500,easing:Easing.linear,useNativeDriver:true}).start();
  if(anyNew)Animated.loop(Animated.sequence([Animated.timing(breath,{toValue:1,duration:1300,easing:Easing.inOut(Easing.sin),useNativeDriver:true}),Animated.timing(breath,{toValue:0,duration:1300,easing:Easing.inOut(Easing.sin),useNativeDriver:true})])).start();
 }).catch(()=>{pop.setValue(1);draw.setValue(1)});return()=>{live=false;breath.stopAnimation()}},[anyNew]);

 const R=Math.min(w/2-32,150),RI=R*0.54,cx=w/2,cy=R+30,H=2*R+72;
 const appear=(at:number)=>({opacity:pop.interpolate({inputRange:[at,at+0.12],outputRange:[0,1],extrapolate:'clamp'}),transform:[{scale:pop.interpolate({inputRange:[at,at+0.12,at+0.2],outputRange:[0.3,1.08,1],extrapolate:'clamp'})}]});
 const goTo=(p:number)=>{void Haptics.selectionAsync();pager.current?.scrollTo({x:p*w,animated:true});setPage(p)};
 const toggle=(k:string)=>{void Haptics.selectionAsync();setSel(s=>{const n=new Set(s);n.has(k)?n.delete(k):n.add(k);return n})};
 const check=(on:boolean,size:number)=>on?<View style={{position:'absolute',right:-3,bottom:-2,width:22,height:22,borderRadius:11,backgroundColor:GREEN,borderWidth:2,borderColor:'#fff',alignItems:'center',justifyContent:'center'}}><Ionicons name="checkmark" size={13} color="#fff"/></View>:null;
 const slot=(x:number,y:number,size:number,at:number,key:string,body:React.ReactNode,label:string,a11y:string,onPress:()=>void,onLongPress?:()=>void,glow?:string)=>{
  const on=selecting&&sel.has(key);
  return <Animated.View key={key} style={[{position:'absolute',left:x-36,top:y-size/2,width:72,alignItems:'center'},appear(at)]}>
   <TouchableOpacity accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={selecting?{selected:on}:undefined} onPress={onPress} onLongPress={onLongPress} activeOpacity={0.8} style={{alignItems:'center'}}>
    <View style={{width:size,height:size}}>
     {glow?<Animated.View pointerEvents="none" style={{position:'absolute',left:-6,top:-6,right:-6,bottom:-6,borderRadius:size,backgroundColor:glow,opacity:breath.interpolate({inputRange:[0,1],outputRange:[0.18,0.42]}),transform:[{scale:breath.interpolate({inputRange:[0,1],outputRange:[0.94,1.1]})}]}}/>:null}
     <View style={{borderRadius:999,borderWidth:on?3:glow?2.5:0,borderColor:on?GREEN:glow||'transparent',margin:on||glow?-3:0}}>{body}</View>
     {check(on,size)}
    </View>
    {label?<Text numberOfLines={1} style={{marginTop:4,fontSize:11.5,fontWeight:'800',color:CT.ink,maxWidth:72}}>{label}</Text>:null}
   </TouchableOpacity>
  </Animated.View>;
 };
 const more=(x:number,y:number,size:number,at:number,key:string,n:number,a11y:string,onPress:()=>void)=>slot(x,y,size,at,key,
  <View style={{width:size,height:size,borderRadius:size/2,backgroundColor:'#fff',borderWidth:2,borderColor:'#CFE3DA',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:size>44?16:14,fontWeight:'900',color:GREEN}}>+{n}</Text></View>,'',a11y,onPress);
 const person=(id:string,x:number,y:number,at:number)=>{
  const isNew=fresh.has(id)&&!selecting;const lm=latestMood(store,id);const full=personName(store,id).name;const parts=full.trim().split(/\s+/);const name=dupFirst.has(firstName(full))&&parts.length>1?firstName(full)+' '+parts[parts.length-1][0]+'.':firstName(full);
  return slot(x,y,P,at,'p:'+id,<PersonAvatar store={store} id={id} size={P}/>,name,name+(lm?', feeling '+moodLabel(lm.mood):'')+(isNew?', new':''),
   ()=>selecting?toggle('p:'+id):onOpen(id),undefined,isNew?(lm?MOOD_TINTS[lm.mood].color:'#FF5A7A'):undefined);
 };
 const ring=(ids:string[],p:number)=>{
  const extra=p===0&&pages.length>1?order.length-ids.length:0;const add=p===0?1:0;const n=ids.length+(extra?1:0)+add;
  const at=(i:number)=>[cx+R*Math.cos((-90+360/Math.max(n,1)*i)*Math.PI/180),cy+R*Math.sin((-90+360/Math.max(n,1)*i)*Math.PI/180)];
  const m=p===0?groups.length+(moreGroups?1:0):0;
  const gi=(i:number)=>{const a=(-90+180/Math.max(m,1)+360/Math.max(m,1)*i)*Math.PI/180;return [cx+RI*Math.cos(a),cy+RI*Math.sin(a)]};
  const circ=(r:number)=>2*Math.PI*r;
  return <View key={p} style={{width:w,height:H}}>
   <Svg width={w} height={H} style={{position:'absolute'}}>
    {(p===0?[R,RI]:[R]).map((r,i)=><ACircle key={i} cx={cx} cy={cy} r={r} stroke={i?'#F7E6EC':'#F2D6E0'} strokeWidth={1.5} fill="none" strokeDasharray={`${circ(r)}`} strokeDashoffset={draw.interpolate({inputRange:[i?0:0.1,1],outputRange:[circ(r),0],extrapolate:'clamp'})} rotation={-90} origin={`${cx},${cy}`}/>)}
   </Svg>
   <Animated.View style={[{position:'absolute',left:cx-40,top:cy-ME/2,width:80,alignItems:'center'},appear(0.22)]} accessible accessibilityLabel={'You'+(me?', feeling '+moodLabel(me):'')}>
    <View style={{width:ME,height:ME,borderRadius:ME/2,backgroundColor:me?MOOD_TINTS[me].tint:'#F1EAFF',alignItems:'center',justifyContent:'center'}}><MoodPalThumb mood={me||'Joyful'} size={ME*0.86}/></View>
    <Text numberOfLines={1} style={{marginTop:3,fontSize:11,fontWeight:'900',color:me?MOOD_TINTS[me].color:'#8A5BE0'}}>{me?'You · '+moodLabel(me):'You'}</Text>
   </Animated.View>
   {p===0?groups.map((g,i)=>{const [x,y]=gi(i);const k='g:'+g.id;return slot(x,y,G,0.34+0.04*i,k,<GroupDot store={store} g={g}/>,g.name,g.name+', group of '+g.memberIds.length,()=>selecting?toggle(k):g.memberIds.length?onSignal(g.memberIds):onAdd(),()=>onGroup(g.id))}):null}
   {p===0&&moreGroups?(()=>{const [x,y]=gi(groups.length);return more(x,y,G,0.34+0.04*groups.length,'g:more',moreGroups,moreGroups+' more groups',onGroups)})():null}
   {ids.map((id,i)=>{const [x,y]=at(i);return person(id,x,y,Math.min(0.5+0.03*i,0.86))})}
   {extra?(()=>{const [x,y]=at(ids.length);return more(x,y,P,Math.min(0.5+0.03*ids.length,0.86),'p:more',extra,extra+' more people',()=>goTo(1))})():null}
   {add?(()=>{const k=ids.length+(extra?1:0);const [x,y]=at(k);return slot(x,y,P,Math.min(0.5+0.03*k,0.86),'p:add',<View style={{width:P,height:P,borderRadius:P/2,backgroundColor:'#EEF8F2',borderWidth:2,borderStyle:'dashed',borderColor:GREEN,alignItems:'center',justifyContent:'center'}}><Ionicons name="add" size={28} color={GREEN}/></View>,'','Add a friend',()=>{void Haptics.selectionAsync();onAdd()})})():null}
   {p>0?<TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to your circle" onPress={()=>goTo(0)} hitSlop={10} style={{position:'absolute',right:4,top:0,width:34,height:34,borderRadius:17,backgroundColor:'#F3F1F4',alignItems:'center',justifyContent:'center'}}><Ionicons name="close" size={18} color={CT.ink}/></TouchableOpacity>:null}
  </View>;
 };
 const picked=()=>{const ids=new Set<string>();sel.forEach(k=>{if(k.startsWith('p:'))ids.add(k.slice(2));else store.groups.find(g=>'g:'+g.id===k)?.memberIds.forEach(m=>ids.add(m))});return [...ids]};
 const count=picked().length;
 return <View onLayout={e=>setW(e.nativeEvent.layout.width)} style={{backgroundColor:'#fff',borderRadius:26,paddingTop:12,paddingBottom:14,shadowColor:'#1E1432',shadowOpacity:0.06,shadowRadius:14,shadowOffset:{width:0,height:5}}}>
  <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:16,minHeight:24}}>
   <Text style={{flex:1,fontSize:selecting?15:11,fontWeight:'900',letterSpacing:selecting?0:1,color:selecting?CT.ink:'#7A6FA0'}}>{selecting?'Pick who to send to':'YOUR PEOPLE'}</Text>
   {order.length?<TouchableOpacity accessibilityRole="button" hitSlop={10} onPress={()=>{void Haptics.selectionAsync();setSelecting(s=>!s);setSel(new Set())}}><Text style={{fontSize:14,fontWeight:'900',color:GREEN}}>{selecting?'Cancel':'Select'}</Text></TouchableOpacity>:null}
  </View>
  {w>0?<Animated.View style={{transform:[{scale:pop.interpolate({inputRange:[0,0.3],outputRange:[0.82,1],extrapolate:'clamp'})}],opacity:pop.interpolate({inputRange:[0,0.08],outputRange:[0,1],extrapolate:'clamp'})}}>
   <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEnabled={pages.length>1} onMomentumScrollEnd={e=>setPage(Math.round(e.nativeEvent.contentOffset.x/w))}>
    {pages.map((ids,i)=>ring(ids,i))}
   </ScrollView>
  </Animated.View>:<View style={{height:300}}/>}
  {pages.length>1?<View style={{flexDirection:'row',justifyContent:'center',gap:6,marginTop:2}}>{pages.map((_,i)=><View key={i} style={{width:i===page?16:6,height:6,borderRadius:3,backgroundColor:i===page?GREEN:'#D8E4DF'}}/>)}</View>:null}
  {selecting?<TouchableOpacity accessibilityRole="button" disabled={!count} onPress={()=>{onSignal(picked());setSelecting(false);setSel(new Set())}}
   style={{marginHorizontal:16,marginTop:10,height:50,borderRadius:25,backgroundColor:count?'#4F86F7':'#C9D6F5',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8}}>
   <Ionicons name="sparkles" size={18} color="#fff"/><Text style={{color:'#fff',fontSize:16,fontWeight:'900'}}>{count?`Send a signal to ${count}`:'Tap people or groups'}</Text>
  </TouchableOpacity>:null}
 </View>;
}
