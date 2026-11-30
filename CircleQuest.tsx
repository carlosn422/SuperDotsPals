import React,{useEffect,useRef,useState} from 'react';
import {Animated,Easing,Text,TouchableOpacity,View} from 'react-native';
import Svg,{Defs,Ellipse,Path,RadialGradient,Rect,Stop} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {CT,MoodPalThumb,useReduceMotion} from './CircleComponents';
import {activeFriendMoods,canSignal,friendName,useCircle} from './CircleStore';
import {CircleMood,MOOD_REACTIONS,SignalId,moodLabel,signalById,timeAgo} from './LittleSignalsData';
import {recordKindness} from './KindnessRewards';

type QuestStop={key:string;friendId:string;name:string;at:string;done:boolean;mood?:CircleMood;moodId?:string;signalId?:string;signal?:SignalId;reply?:string};
const MAX_STOPS=4,MAP_H=176,COIN_W=58,PURPLE='#7B5CE6',REPLY_SIGNALS:SignalId[]=['hug','thinking'];
const COIN={gold:{top:'#FFC800',light:'#FFF3A6',side:'#C98400',rim:'#E39B00'},silver:{top:'#C9D3DC',light:'#FFFFFF',side:'#7D8A96',rim:'#8E9BA8'}};
const first=(n:string)=>n.split(/[\s·]/)[0]||n;

function useStops(){
 const store=useCircle();
 const all:QuestStop[]=[
  ...activeFriendMoods(store).map(m=>({key:'m'+m.id,friendId:m.friendId,name:first(friendName(store,m.friendId)),at:m.sharedAt,done:!!m.myReaction,mood:m.mood,moodId:m.id,reply:m.myReaction})),
  ...store.signals.filter(s=>Date.now()-Date.parse(s.at)<864e5).map(s=>{const back=store.sentSignals.find(x=>x.friendIds.includes(s.friendId)&&x.at>s.at);
   return {key:'s'+s.id,friendId:s.friendId,name:first(friendName(store,s.friendId)),at:s.at,done:!!back,signalId:s.id,signal:s.signal,reply:back?signalById(back.signal).emoji:undefined}}),
 ];
 const pending=all.filter(x=>!x.done).sort((a,b)=>a.at.localeCompare(b.at)).slice(0,MAX_STOPS);
 const done=all.filter(x=>x.done).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,MAX_STOPS-pending.length).reverse();
 return {store,stops:[...done,...pending],extra:all.length-done.length-pending.length};
}

function Coin({kind,glow}:{kind:'gold'|'silver';glow?:boolean}){
 const c=COIN[kind],id='quest-'+kind;
 return <Svg width={COIN_W} height={42} viewBox="0 0 58 42">
  <Defs><RadialGradient id={id} cx="40%" cy="30%" r="75%"><Stop offset="0" stopColor={c.light}/><Stop offset=".6" stopColor={c.top}/><Stop offset="1" stopColor={c.rim}/></RadialGradient></Defs>
  {glow?<Ellipse cx="29" cy="22" rx="29" ry="19" fill="#FFF6B0" opacity={.8}/>:null}
  <Ellipse cx="29" cy="27" rx="25" ry="11" fill={c.side}/><Rect x="4" y="18" width="50" height="9" fill={c.side}/>
  <Ellipse cx="29" cy="18" rx="25" ry="11" fill={`url(#${id})`} stroke={c.rim} strokeWidth="2"/>
 </Svg>;
}

function Floaters({play,emoji}:{play:number;emoji:string}){
 const vals=useRef([0,1,2].map(()=>new Animated.Value(0))).current;
 useEffect(()=>{if(!play)return;vals.forEach(v=>v.setValue(0));
  const a=Animated.stagger(140,vals.map(v=>Animated.timing(v,{toValue:1,duration:1300,easing:Easing.out(Easing.quad),useNativeDriver:true})));a.start();return()=>a.stop()},[play]);
 if(!play)return null;
 return <>{vals.map((v,i)=><Animated.Text key={i} style={{position:'absolute',left:14+(i-1)*14,top:-10,fontSize:16+(i%2)*4,opacity:v.interpolate({inputRange:[0,.2,.8,1],outputRange:[0,1,.8,0]}),transform:[{translateY:v.interpolate({inputRange:[0,1],outputRange:[0,-56]})}]}}>{emoji}</Animated.Text>)}</>;
}

function ReplyButton({label,color,edge,onPress,disabled,a11y}:{label:string;color:string;edge:string;onPress:()=>void;disabled?:boolean;a11y:string}){
 return <TouchableOpacity accessibilityRole="button" accessibilityLabel={a11y} disabled={disabled} onPress={onPress} activeOpacity={.85}
  style={{flex:1,minHeight:52,borderRadius:18,backgroundColor:color,borderBottomWidth:5,borderBottomColor:edge,alignItems:'center',justifyContent:'center',opacity:disabled?.45:1}}>
  <Text style={{color:'#fff',fontSize:17,fontWeight:'900'}}>{label}</Text>
 </TouchableOpacity>;
}

// Today's Circle quest: waiting moods and Little Signals become coin stops on a road; replying turns a stop gold and the pal hops on.
export function CircleQuestCard({onOpenSignals,onOpenMood,onOpenSignal,onSend,onInvite}:{onOpenSignals:()=>void;onOpenMood:(friendId:string,moodId:string)=>void;onOpenSignal:(friendId:string,signalId:string)=>void;onSend:()=>void;onInvite?:()=>void}){
 const {store,stops,extra}=useStops();
 const reduce=useReduceMotion();
 const [w,setW]=useState(0),[sel,setSel]=useState<string|null>(null),[burst,setBurst]=useState({n:0,key:'',emoji:'💚'});
 const hop=useRef(new Animated.Value(0)).current;
 const current=stops.find(x=>x.key===sel&&!x.done)||stops.find(x=>!x.done);
 const doneCount=stops.filter(x=>x.done).length,allDone=!!stops.length&&!current;
 const reactions=store.myMoods.filter(m=>m.active).reduce((n,m)=>n+m.reactions.length,0);
 useEffect(()=>{if(reduce||!current)return;hop.setValue(0);
  const a=Animated.sequence([Animated.timing(hop,{toValue:1,duration:180,easing:Easing.out(Easing.quad),useNativeDriver:true}),Animated.timing(hop,{toValue:0,duration:220,easing:Easing.bounce,useNativeDriver:true})]);a.start();return()=>a.stop()},[current?.key,reduce]);

 const nodes=stops.length+1,pad=COIN_W/2+6;
 const pt=(i:number)=>({x:nodes<2?w/2:pad+i*(w-2*pad)/(nodes-1),y:i%2?54:118});
 const road=Array.from({length:nodes},(_,i)=>pt(i)).reduce((d,p,i,a)=>i?d+` C ${(a[i-1].x+p.x)/2} ${a[i-1].y} ${(a[i-1].x+p.x)/2} ${p.y} ${p.x} ${p.y}`:`M ${p.x} ${p.y}`,'');
 const celebrate=(s:QuestStop,emoji:string)=>{Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});if(!reduce)setBurst(b=>({n:b.n+1,key:s.key,emoji}));setSel(null)};
 const react=async(s:QuestStop,emoji:string)=>{if(!s.moodId)return;const ok=await store.react(s.moodId,emoji);if(!ok)return;recordKindness('reaction',{sharedAt:s.at});store.markMoodSeen(s.moodId);celebrate(s,emoji)};
 const signalBack=(s:QuestStop,id:SignalId)=>{store.sendSignal([s.friendId],id);recordKindness('signal',{signal:id});if(s.signalId)store.markSignalSeen(s.signalId);celebrate(s,signalById(id).emoji)};
 const open=(s:QuestStop)=>s.moodId?onOpenMood(s.friendId,s.moodId):s.signalId?onOpenSignal(s.friendId,s.signalId):onOpenSignals();
 const what=(s:QuestStop)=>s.mood?'feels '+moodLabel(s.mood):'sent '+signalById(s.signal!).emoji;
 const hourAgo=Date.now()-3600e3;
 const atLimit=(id:string)=>store.sentSignals.filter(x=>Date.parse(x.at)>hourAgo&&x.friendIds.includes(id)).length>=3;

 return <View style={{backgroundColor:'#fff',borderRadius:24,borderWidth:2,borderColor:'#E5E5E5',borderBottomWidth:5,overflow:'hidden'}}>
  <View style={{backgroundColor:PURPLE,paddingHorizontal:16,paddingTop:14,paddingBottom:14,gap:8}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    <View style={{flex:1}}>
     <Text style={{color:'#E4DBFF',fontSize:12,fontWeight:'900',letterSpacing:1.2}}>TODAY'S CIRCLE QUEST</Text>
     <Text accessibilityRole="header" style={{color:'#fff',fontSize:21,fontWeight:'900'}}>{allDone?'Circle all cheered up!':stops.length?'Spread some love':'Your Circle'}</Text>
    </View>
    <TouchableOpacity onPress={onOpenSignals} accessibilityRole="button" accessibilityLabel={'See all Circle activity'+(extra>0?', '+extra+' more':'')} style={{minHeight:44,justifyContent:'center',paddingHorizontal:12,borderRadius:22,backgroundColor:'rgba(255,255,255,.2)'}}>
     <Text style={{color:'#fff',fontWeight:'900',fontSize:14}}>{extra>0?'+'+extra+' more':'See all'}</Text>
    </TouchableOpacity>
   </View>
   {stops.length?<View accessible accessibilityLabel={doneCount+' of '+stops.length+' replied'} style={{flexDirection:'row',alignItems:'center',gap:10}}>
    <View style={{flex:1,height:14,borderRadius:7,backgroundColor:'#5B3FB8',overflow:'hidden'}}><View style={{width:`${doneCount/stops.length*100}%`,height:'100%',borderRadius:7,backgroundColor:'#FFC800'}}/></View>
    <Text style={{color:'#fff',fontSize:15,fontWeight:'900'}}>{doneCount} / {stops.length}</Text>
   </View>:null}
   {reactions?<TouchableOpacity onPress={onOpenSignals} accessibilityRole="button"><Text style={{color:'#EDE7FF',fontSize:13,fontWeight:'700'}}>💛 {reactions} {reactions===1?'reaction':'reactions'} to your mood</Text></TouchableOpacity>:null}
  </View>

  {stops.length?<View onLayout={e=>setW(e.nativeEvent.layout.width)} style={{height:MAP_H,backgroundColor:'#C8EFA4'}}>
   {w?<>
    <Svg width={w} height={MAP_H} style={{position:'absolute'}}>
     <Ellipse cx={w*.12} cy={MAP_H-10} rx={60} ry={34} fill="#B2E583"/><Ellipse cx={w*.92} cy={14} rx={56} ry={30} fill="#B2E583"/>
     <Path d={road} stroke="#E9C84F" strokeWidth={34} fill="none" strokeLinecap="round"/>
     <Path d={road} stroke="#FFE680" strokeWidth={26} fill="none" strokeLinecap="round"/>
     <Path d={road} stroke="#fff" strokeWidth={3} strokeDasharray="7 9" fill="none"/>
    </Svg>
    {stops.map((s,i)=>{const p=pt(i),cur=current?.key===s.key;
     return <TouchableOpacity key={s.key} onPress={()=>s.done?open(s):(Haptics.selectionAsync().catch(()=>{}),setSel(s.key))} activeOpacity={.8}
      accessibilityRole="button" accessibilityState={{selected:cur}} accessibilityLabel={s.name+' '+what(s)+', '+timeAgo(s.at)+(s.done?', replied'+(s.reply?' '+s.reply:''):cur?', reply below':', tap to reply')}
      style={{position:'absolute',left:p.x-COIN_W/2,top:p.y-21,width:COIN_W,alignItems:'center'}}>
      <Coin kind={s.done||cur?'gold':'silver'} glow={cur}/>
      <View style={{position:'absolute',top:6,width:COIN_W,alignItems:'center'}}>
       {s.done?<Ionicons name="star" size={17} color="#fff"/>:cur?null:<Text style={{fontSize:16}}>{s.signal?signalById(s.signal).emoji:s.name.slice(0,1).toUpperCase()}</Text>}
      </View>
      {s.done?<View style={{position:'absolute',right:2,top:-8,width:22,height:22,borderRadius:11,backgroundColor:'#58CC02',borderWidth:2,borderColor:'#fff',alignItems:'center',justifyContent:'center'}}><Ionicons name="checkmark" size={13} color="#fff"/></View>:null}
      <Text numberOfLines={1} style={{fontSize:12,fontWeight:'900',color:'#1E3A1A',marginTop:1}}>{s.name}</Text>
      {burst.key===s.key?<Floaters play={burst.n} emoji={burst.emoji}/>:null}
     </TouchableOpacity>})}
    {current?(()=>{const p=pt(stops.indexOf(current));
     return <Animated.View pointerEvents="none" style={{position:'absolute',left:p.x-21,top:p.y-58,transform:[{translateY:hop.interpolate({inputRange:[0,1],outputRange:[0,-12]})}]}}>
      <MoodPalThumb mood={current.mood||'Joyful'} size={42}/>
     </Animated.View>})():null}
    {(()=>{const p=pt(stops.length);
     return <View accessible accessibilityLabel={allDone?'Quest chest opened':'Quest chest. Reply to every stop to open it'} style={{position:'absolute',left:p.x-26,top:p.y-26,width:52,alignItems:'center'}}>
      <View style={{width:46,height:40,borderRadius:10,backgroundColor:allDone?'#FFC800':'#C27A35',borderBottomWidth:4,borderBottomColor:allDone?'#C98400':'#7A3E0E',alignItems:'center',justifyContent:'center'}}>
       {allDone?<Text style={{fontSize:22}}>🎉</Text>:<Ionicons name="gift" size={22} color="#FFE17A"/>}
      </View>
     </View>})()}
   </>:null}
  </View>:null}

  <View style={{padding:14,gap:10}}>
   {current?<>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
     <View style={{flex:1}}>
      <Text style={{fontSize:17,fontWeight:'900',color:CT.ink}} numberOfLines={1}>{current.name} {what(current)}</Text>
      <Text style={{fontSize:13,color:CT.muted,fontWeight:'600'}}>{timeAgo(current.at)} · {current.mood?'cheer them on':'send one back'}</Text>
     </View>
    </View>
    <View style={{flexDirection:'row',gap:8}}>
     {current.mood?MOOD_REACTIONS[current.mood].slice(0,2).map((e,i)=><ReplyButton key={e} label={e} a11y={'React '+e+' to '+current.name} color={i?'#FF5A7A':'#34B37E'} edge={i?'#C23A5A':'#1F7A55'} onPress={()=>void react(current,e)}/>):
      REPLY_SIGNALS.map((id,i)=>{const sg=signalById(id);return <ReplyButton key={id} label={sg.emoji} a11y={sg.label+' to '+current.name} disabled={!canSignal(store,current.friendId)||atLimit(current.friendId)} color={i?'#FF5A7A':'#34B37E'} edge={i?'#C23A5A':'#1F7A55'} onPress={()=>signalBack(current,id)}/>})}
     <ReplyButton label="Chat" a11y={'Open chat with '+current.name} color="#1CB0F6" edge="#1A86BD" onPress={()=>open(current)}/>
    </View>
   </>:
   <>
    {!stops.length?<View style={{flexDirection:'row',alignItems:'center',gap:12}}>
     <View style={{width:48,height:48,borderRadius:24,backgroundColor:'#EEE8FF',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:24}}>{store.friends.length?'🫶':'👋'}</Text></View>
     <Text style={{flex:1,fontSize:15,fontWeight:'800',color:CT.ink}}>{store.friends.length?'No moods or Signals waiting':'Invite a friend to start your quest'}</Text>
    </View>:null}
    {store.friends.length||!onInvite?<ReplyButton label="💌  Send a Little Signal" a11y="Send a Little Signal" color="#34B37E" edge="#1F7A55" disabled={!store.friends.length} onPress={onSend}/>:
     <ReplyButton label="👋  Invite a friend" a11y="Invite a friend" color={PURPLE} edge="#5B3FB8" onPress={onInvite}/>}
   </>}
  </View>
 </View>;
}
