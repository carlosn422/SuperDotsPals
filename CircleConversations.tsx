import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Alert,Animated,Easing,AppState,PanResponder,ScrollView,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {Ionicons} from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {CircleMood,FREE_SIGNAL_IDS,Friend,FriendSharedMood,MOOD_REACTIONS,MOOD_TINTS,REACTION_LABELS,ReceivedSignal,SignalId,signalById,moodLabel} from './LittleSignalsData';
import {CircleStore,canSignal,familyFriend,isMoodNew,useCircle} from './CircleStore';
import {Avatar,CT,EmptyState,MoodPalThumb,OfflineBanner,cs,useReduceMotion} from './CircleComponents';
import {Emoji,EmojiStyle} from './EmojiCatalog';
import EmojiPickerSheet from './EmojiPickerSheet';
import {usePlus} from './PlusStore';
import {shortProfileName} from './FamilyWatches';
import {SignalCTA,KindnessCelebrationHost,recordKindness} from './KindnessRewards';
import {CheckinButton} from './CircleCheckin';

// Circle conversations: one thread per person, built only from existing Circle data
// (moods they shared with me, my reactions, their reactions to my moods, Little Signals). No text messages.

type ThreadItem=
 |{kind:'theirMood';key:string;at:string;mood:FriendSharedMood}
 |{kind:'myMood';key:string;at:string;moodId:string;mood:CircleMood;sharedAt?:string;emoji:string;style?:EmojiStyle;unread:boolean}
 |{kind:'signal';key:string;at:string;signal:ReceivedSignal}
 |{kind:'sentSignal';key:string;at:string;signal:SignalId}
 |{kind:'myShare';key:string;at:string;mood:CircleMood};

export type Conversation={id:string;name:string;detail?:string;friend?:Friend;mood?:CircleMood;lastAt:string;preview:string;previewColor?:string;unread:number;pinnedAt?:string;did?:string;moodAt?:string};

const now=()=>Date.now();
const isActive=(m:{expiresAt:string})=>new Date(m.expiresAt).getTime()>now();
// Everything in Circle expires after 24 hours, like shared moods.
const fresh=(at:string)=>!!at&&Date.parse(at)>now()-864e5;
const ago=(iso:string)=>{const m=Math.max(0,Math.round((now()-Date.parse(iso))/6e4));return m<1?'now':m<60?m+'m':Math.floor(m/60)+'h'};
export function markPersonRead(store:CircleStore,id:string){
 store.inbox.filter(n=>n.friendId===id&&!n.read).forEach(n=>store.markReactionRead(n.id));
 const sigs=store.signals.filter(s=>s.friendId===id&&!s.seen).map(s=>s.id);if(sigs.length)store.markSignalSeen(sigs);
 const moods=store.friendMoods.filter(m=>m.friendId===id&&isActive(m)&&isMoodNew(store,m)).map(m=>m.id);if(moods.length)store.markMoodSeen(moods);
}

export function personFor(store:CircleStore,id:string):Friend|undefined{return store.friends.find(f=>f.id===id)||familyFriend(store,id);}
// Display name without the family suffix, plus a secondary line ("Carlos's family") for family watches.
// "Mia's Apple Watch" -> "Mia", "Jordan Lee" -> "Jordan".
export const firstName=(name:string)=>shortProfileName(name).split(' ')[0]||name;

export function personName(store:CircleStore,id:string){
 const fam=store.familyNames?.[id];if(fam&&!store.friends.some(f=>f.id===id))return {name:fam.name,detail:fam.owner+"'s family"};
 return {name:store.friends.find(f=>f.id===id)?.name||store.inbox.find(n=>n.friendId===id)?.name||'Former friend',detail:undefined as string|undefined};
}

// Every activity with one person, oldest first. Friends' moods only while they're still visible (24 h rule).
export function threadItems(store:CircleStore,id:string):ThreadItem[]{
 const items:ThreadItem[]=[];
 store.friendMoods.filter(m=>m.friendId===id&&isActive(m)).forEach(m=>items.push({kind:'theirMood',key:'m'+m.id,at:m.sharedAt,mood:m}));
 const seen=new Set<string>();
 store.inbox.filter(n=>n.friendId===id).forEach(n=>{if(seen.has(n.moodId))return;seen.add(n.moodId);
  items.push({kind:'myMood',key:'r'+n.moodId,at:n.at,moodId:n.moodId,mood:n.mood,sharedAt:store.myMoods.find(m=>m.id===n.moodId)?.sharedAt,emoji:n.emoji,style:store.myMoods.find(m=>m.id===n.moodId)?.reactions.find(r=>r.friendId===n.friendId)?.style,unread:!n.read})});
 store.myMoods.forEach(m=>m.reactions.filter(r=>r.friendId===id&&!seen.has(m.id)).forEach(r=>{seen.add(m.id);
  items.push({kind:'myMood',key:'r'+m.id,at:r.at,moodId:m.id,mood:m.mood,sharedAt:m.sharedAt,emoji:r.emoji,style:r.style,unread:false})}));
 // My mood changes only appear when this person reacted to them.
 seen.forEach(mid=>{const m=store.myMoods.find(x=>x.id===mid);if(m)items.push({kind:'myShare',key:'p'+m.id,at:m.sharedAt,mood:m.mood})});
 store.signals.filter(s=>s.friendId===id).forEach(s=>items.push({kind:'signal',key:'s'+s.id,at:s.at,signal:s}));
 store.sentSignals.forEach((s,i)=>{if(s.friendIds.includes(id))items.push({kind:'sentSignal',key:'x'+s.at+i,at:s.at,signal:s.signal})});
 // The history fetch and live updates may overlap. Render each persisted event only once.
 // Distinct event IDs are deliberately kept, even when mood and timestamp match.
 const unique=new Map<string,ThreadItem>();
 items.forEach(item=>{if(!unique.has(item.key))unique.set(item.key,item)});
 const sorted=[...unique.values()].sort((a,b)=>a.at.localeCompare(b.at)||a.key.localeCompare(b.key));
 // Keep my mood change only when their reaction to it comes right after; anything else in between (like a signal) skips it.
 return sorted.filter((it,i)=>it.kind!=='myShare'||sorted[i+1]?.key==='r'+it.key.slice(1));
}

function unreadFor(store:CircleStore,id:string){
 return store.inbox.filter(n=>n.friendId===id&&!n.read&&fresh(n.at)).length+store.signals.filter(s=>s.friendId===id&&!s.seen&&fresh(s.at)).length
  +store.friendMoods.filter(m=>m.friendId===id&&isActive(m)&&isMoodNew(store,m)).length;
}
export function latestMood(store:CircleStore,id:string){return store.friendMoods.filter(m=>m.friendId===id&&isActive(m)).sort((a,b)=>b.sharedAt.localeCompare(a.sharedAt))[0];}

function previewOf(it:ThreadItem,first:string):{text:string;color?:string;at:string}{
 switch(it.kind){
  case 'theirMood':return it.mood.myReactionAt&&it.mood.myReaction?{text:'You reacted '+it.mood.myReaction+' to '+moodLabel(it.mood.mood),at:it.mood.myReactionAt}:{text:'Feeling '+moodLabel(it.mood.mood),color:MOOD_TINTS[it.mood.mood].color,at:it.at};
  case 'myMood':return {text:'Reacted '+it.emoji+' to your '+moodLabel(it.mood)+' mood',at:it.at};
  case 'signal':{const s=signalById(it.signal.signal);return {text:s.emoji+' '+s.label,at:it.at};}
  case 'sentSignal':{const s=signalById(it.signal);return {text:'You sent '+s.emoji+' '+s.label,at:it.at};}
  case 'myShare':return {text:'You felt '+moodLabel(it.mood),color:MOOD_TINTS[it.mood].color,at:it.at};
 }
}

// One row per person: friends and family profiles with any activity, plus pinned friends. Pinned first, then newest activity.
export function conversationsFor(store:CircleStore):Conversation[]{
 const ids=new Set<string>([...store.friends.filter(f=>f.pinnedAt).map(f=>f.id),...store.friendMoods.filter(isActive).map(m=>m.friendId),...store.inbox.map(n=>n.friendId),...store.signals.map(s=>s.friendId),...store.sentSignals.flatMap(s=>s.friendIds)]);
 const list:Conversation[]=[];
 ids.forEach(id=>{
  const friend=personFor(store,id);const {name,detail}=personName(store,id);
  if(!friend&&!store.inbox.some(n=>n.friendId===id))return;
  const items=threadItems(store,id).filter(it=>it.kind!=='myShare'&&fresh(it.at));
  if(!items.length&&!friend?.pinnedAt)return;
  let theirs='';let mine:{at:string;e:string}|undefined;let last:ThreadItem|undefined;
  items.forEach(it=>{
   if(it.kind==='sentSignal'){if(!mine||it.at>mine.at)mine={at:it.at,e:signalById(it.signal).emoji};return}
   if(it.kind==='theirMood'&&it.mood.myReaction&&it.mood.myReactionAt&&(!mine||it.mood.myReactionAt>mine.at))mine={at:it.mood.myReactionAt,e:it.mood.myReaction};
   if(it.at>theirs){theirs=it.at;last=it}
  });
  const p=last?previewOf(last,name):undefined;const lm=latestMood(store,id);
  const did=mine&&mine.at>=theirs?'You sent '+mine.e+' · '+ago(mine.at):theirs?'Seen · no reply':undefined;
  list.push({id,name,detail,friend,mood:lm?.mood,moodAt:lm?.sharedAt,lastAt:[theirs,mine?.at||''].sort().pop()||'',preview:p?.text||'Nothing new today',previewColor:p?.color,unread:unreadFor(store,id),pinnedAt:friend?.pinnedAt,did});
 });
 return list.sort((a,b)=>{
  if(!!a.pinnedAt!==!!b.pinnedAt)return a.pinnedAt?-1:1;
  if(a.pinnedAt&&b.pinnedAt)return a.pinnedAt.localeCompare(b.pinnedAt);
  return b.lastAt.localeCompare(a.lastAt);
 });
}

// Which conversation (and item) a notification / Today card ref points to.
export function conversationRef(store:CircleStore,ref:string):{friendId:string;focus:string}|null{
 const fm=store.friendMoods.find(m=>m.id===ref);if(fm)return isActive(fm)?{friendId:fm.friendId,focus:'m'+fm.id}:null;
 const sig=store.signals.find(s=>s.id===ref);if(sig)return {friendId:sig.friendId,focus:'s'+sig.id};
 const reactions=store.inbox.filter(n=>n.moodId===ref||n.id===ref).sort((a,b)=>Number(a.read)-Number(b.read)||b.at.localeCompare(a.at));
 if(reactions[0])return {friendId:reactions[0].friendId,focus:'r'+reactions[0].moodId};
 const mine=store.myMoods.find(m=>m.id===ref);const last=mine?.reactions.slice().sort((a,b)=>b.at.localeCompare(a.at))[0];
 if(mine&&last)return {friendId:last.friendId,focus:'r'+mine.id};
 return null;
}

function dayLabel(iso:string){
 const d=new Date(iso),t=new Date();const y=new Date();y.setDate(t.getDate()-1);
 if(d.toDateString()===t.toDateString())return 'Today';
 if(d.toDateString()===y.toDateString())return 'Yesterday';
 return d.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
}
const clock=(iso:string)=>new Date(iso).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
function rowTime(iso:string){
 if(!iso)return '';const d=new Date(iso);const days=(new Date().setHours(0,0,0,0)-new Date(iso).setHours(0,0,0,0))/864e5;
 if(days<=0)return clock(iso);if(days===1)return 'Yesterday';if(days<7)return d.toLocaleDateString(undefined,{weekday:'short'});
 return d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
}
function useTick(ms:number){const [,set]=useState(0);useEffect(()=>{const t=setInterval(()=>set(x=>x+1),ms);return()=>clearInterval(t)},[ms]);}

export function PersonAvatar({store,id,size=52}:{store:CircleStore;id:string;size?:number}){
 const mood=latestMood(store,id)?.mood;const p=personFor(store,id);
 if(mood)return <View style={{width:size,height:size,borderRadius:size/2,backgroundColor:MOOD_TINTS[mood].tint,alignItems:'center',justifyContent:'center'}}><MoodPalThumb mood={mood} size={size*0.78}/></View>;
 return <Avatar initials={p?.initials||'?'} color={p?.color||'#C9D2CE'} size={size}/>;
}


function Section({title}:{title:string}){return <Text accessibilityRole="header" style={{fontSize:17,fontWeight:'900',color:CT.ink,marginTop:6,marginBottom:2,marginLeft:4}}>{title}</Text>;}
function sectionOf(c:Conversation){
 if(c.pinnedAt)return 'Pinned';if(!c.lastAt)return 'Earlier';
 const days=(new Date().setHours(0,0,0,0)-new Date(c.lastAt).setHours(0,0,0,0))/864e5;
 return days<=0?'Today':days===1?'Yesterday':'Earlier';
}

export function MessagesInbox({onOpen,onInvite,onSend}:{onOpen:(id:string)=>void;onInvite:()=>void;onSend:()=>void}){
 const store=useCircle();useTick(60000);
 const list=conversationsFor(store);
 if(store.loading&&!list.length)return <View style={{paddingVertical:48,alignItems:'center'}}><ActivityIndicator color={CT.ink}/></View>;
 if(!store.friends.length&&!list.length)return <EmptyState mood="Joyful" title="Your circle is empty" detail="Invite close friends or family with your personal code. When they share a mood, it shows up here." action="Invite Friends" onAction={onInvite}/>;
 if(!list.length)return <EmptyState mood="Calm" title="No messages yet" detail="When someone shares a mood or reacts to yours, their conversation appears here." action="Send a Little Signal" onAction={onSend}/>;
 const fresh_=list.filter(c=>c.unread),read=list.filter(c=>!c.unread);
 const row=(c:Conversation)=>{const isNew=!!c.unread;return <TouchableOpacity key={c.id} onPress={()=>onOpen(c.id)} accessibilityRole="button"
   accessibilityLabel={c.name+(c.mood?', feeling '+moodLabel(c.mood):'')+', '+(isNew?c.preview+', new':c.did||c.preview)}
   style={[cs.card,{flexDirection:'row',alignItems:'center',gap:12,padding:14}]}>
   <View style={{opacity:isNew?1:.8}}><PersonAvatar store={store} id={c.id} size={58}/></View>
   <View style={{flex:1,gap:2}}>
    <Text numberOfLines={1} style={{fontSize:17,fontWeight:isNew?'900':'700',color:isNew?CT.ink:CT.muted}}>{firstName(c.name)}{c.detail?<Text style={{fontSize:13,fontWeight:'600'}}>{' · '+c.detail}</Text>:null}</Text>
    {c.mood?<Text numberOfLines={1} style={{fontSize:13,fontWeight:'800',color:isNew?MOOD_TINTS[c.mood].color:CT.muted}}>{isNew?'Feeling ':'Felt '}{moodLabel(c.mood)}{c.moodAt?' · '+ago(c.moodAt):''}</Text>:null}
    {isNew?<Text numberOfLines={1} style={{fontSize:13,fontWeight:'700',color:CT.ink}}>{c.preview}{c.lastAt?' · '+ago(c.lastAt):''}</Text>
     :c.did?.startsWith('You sent')?<View style={{flexDirection:'row',alignItems:'center',gap:4}}><Ionicons name="checkmark-circle" size={15} color="#2E9A6B"/><Text numberOfLines={1} style={{fontSize:13,fontWeight:'800',color:'#2E9A6B'}}>{c.did}</Text></View>
     :<Text numberOfLines={1} style={{fontSize:13,fontWeight:'600',color:CT.muted}}>{c.did||c.preview}</Text>}
   </View>
   {isNew?<View style={{width:10,height:10,borderRadius:5,backgroundColor:'#FF5A7A'}}/>:null}
   <Ionicons name="chevron-forward" size={18} color={CT.muted}/>
  </TouchableOpacity>};
 const head=(title:string,count?:number,action?:React.ReactNode)=><View style={{flexDirection:'row',alignItems:'center',marginTop:4,marginHorizontal:4}}>
  <Text accessibilityRole="header" style={{fontSize:13,fontWeight:'900',color:CT.muted,letterSpacing:.6}}>{title.toUpperCase()}</Text>
  {count?<View style={{marginLeft:6,backgroundColor:'#FF5A7A',borderRadius:10,paddingHorizontal:7,paddingVertical:1}}><Text style={{color:'#fff',fontSize:12,fontWeight:'900'}}>{count}</Text></View>:null}
  <View style={{flex:1}}/>{action}
 </View>;
 return <View style={{gap:10}}>
  {fresh_.length?<>{head('New',fresh_.length,<TouchableOpacity accessibilityRole="button" hitSlop={10} onPress={()=>{Haptics.selectionAsync().catch(()=>{});fresh_.forEach(c=>markPersonRead(store,c.id))}}><Text style={{fontSize:14,fontWeight:'900',color:'#2E9A6B'}}>Mark all read</Text></TouchableOpacity>)}{fresh_.map(row)}</>
   :<View style={[cs.card,{flexDirection:'row',alignItems:'center',gap:10,padding:14}]}><Ionicons name="checkmark-circle" size={22} color="#2E9A6B"/><Text style={{fontSize:15,fontWeight:'800',color:CT.ink}}>You're all caught up</Text></View>}
  {read.length?<>{head('Read')}{read.map(row)}</>:null}
 </View>;
}

function ConversationHeader({id,onBack,onInfo}:{id:string;onBack:()=>void;onInfo:()=>void}){
 const store=useCircle();const m=latestMood(store,id);const {name,detail}=personName(store,id);
 const known=!!personFor(store,id);
 return <View style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:6}}>
  <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Messages" hitSlop={10} style={{width:32,height:44,justifyContent:'center'}}><Ionicons name="chevron-back" size={27} color={CT.ink}/></TouchableOpacity>
  <PersonAvatar store={store} id={id} size={42}/>
  <View style={{flex:1}}>
   <Text accessibilityRole="header" numberOfLines={1} style={{fontSize:18,fontWeight:'900',color:CT.ink}}>{name}</Text>
   <Text numberOfLines={1} style={{fontSize:12,color:CT.muted,fontWeight:'600'}}>{detail||(known?(m?'Feeling '+moodLabel(m.mood):'In your circle'):'No longer in your circle')}</Text>
  </View>
  {store.friends.some(f=>f.id===id)?<TouchableOpacity onPress={onInfo} accessibilityRole="button" accessibilityLabel={'About '+name} hitSlop={10} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Ionicons name="information-circle-outline" size={27} color={CT.ink}/></TouchableOpacity>:null}
 </View>;
}

function Pop({children,trigger}:{children:React.ReactNode;trigger:string}){
 const reduce=useReduceMotion();const v=useRef(new Animated.Value(1)).current;const first=useRef(true);
 useEffect(()=>{if(first.current){first.current=false;return;}if(reduce)return;v.setValue(.6);Animated.spring(v,{toValue:1,friction:4,tension:160,useNativeDriver:true}).start();},[trigger]);
 return <Animated.View style={{transform:[{scale:v}]}}>{children}</Animated.View>;
}

const bubble={borderRadius:22,paddingHorizontal:12,paddingVertical:10,maxWidth:'100%' as const};

// The thread is drawn as a road: their stops on the left lane, mine on the right, Little Signals in the middle.
const ROAD=14,TRAIL='#DCEAE2',COL=176;
type Lane='L'|'C'|'R';
const laneOf=(it:ThreadItem):Lane=>it.kind==='theirMood'?'L':it.kind==='myMood'||it.kind==='myShare'?'R':'C';
const laneX=(w:number,l:Lane)=>w*(l==='L'?.27:l==='R'?.73:.5);
function PathLink({width,from,to,day,connect}:{width:number;from:number;to:number;day?:string;connect:boolean}){
 const h=day?56:30;const d=`M${from} 0 C${from} ${h*.6} ${to} ${h*.4} ${to} ${h}`;
 return <View style={{height:h,alignItems:'center',justifyContent:'center'}}>
  {connect&&width?<Svg width={width} height={h} style={StyleSheet.absoluteFill}><Path d={d} stroke={TRAIL} strokeWidth={ROAD} fill="none"/><Path d={d} stroke="#fff" strokeWidth={3} strokeDasharray="2 11" strokeLinecap="round" fill="none"/></Svg>:null}
  {day?<View style={{backgroundColor:'#fff',borderRadius:12,paddingHorizontal:12,paddingVertical:4,shadowColor:'#000',shadowOpacity:.05,shadowRadius:6,shadowOffset:{width:0,height:2}}}><Text style={{fontSize:12,fontWeight:'900',color:CT.muted}}>{day}</Text></View>:null}
 </View>;
}
function Mini({initials,color,size=20}:{initials:string;color:string;size?:number}){
 return <View style={{width:size+4,height:size+4,borderRadius:(size+4)/2,backgroundColor:color,borderWidth:2,borderColor:'#fff',alignItems:'center',justifyContent:'center'}}><Text style={{color:'#fff',fontSize:size*.5,fontWeight:'900'}}>{initials}</Text></View>;
}
type Who={initials:string;color:string};
function PathStop({mood,big,isNew,selected,who,onPress,onLongPress,a11y,hint}:{mood:CircleMood;big:boolean;isNew?:boolean;selected?:boolean;who:Who;onPress?:()=>void;onLongPress?:()=>void;a11y:string;hint?:string}){
 const reduce=useReduceMotion();const v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(!big||reduce)return;const a=Animated.loop(Animated.timing(v,{toValue:1,duration:2200,easing:Easing.inOut(Easing.sin),useNativeDriver:true}));a.start();return()=>a.stop()},[big,reduce]);
 const t=MOOD_TINTS[mood];const s=big?60:48;
 return <TouchableOpacity activeOpacity={.85} disabled={!onPress&&!onLongPress} onPress={onPress} onLongPress={onLongPress} delayLongPress={350}
   accessibilityRole={onPress||onLongPress?'button':undefined} accessibilityLabel={a11y} accessibilityHint={hint} accessibilityState={{selected:!!selected}}
   accessibilityActions={onLongPress?[{name:'longpress',label:'Stop sharing'}]:undefined} onAccessibilityAction={onLongPress}>
  <Animated.View style={{width:s,height:s,borderRadius:s/2,borderWidth:selected?6:4,borderColor:t.color,backgroundColor:t.tint,alignItems:'center',justifyContent:'center',
    shadowColor:t.color,shadowOpacity:.6,shadowRadius:0,shadowOffset:{width:0,height:5},transform:[{scale:v.interpolate({inputRange:[0,.5,1],outputRange:[1,1.06,1]})}]}}>
   <MoodPalThumb mood={mood} size={s*.9} animate={big&&!reduce}/>
   <View style={{position:'absolute',left:-8,bottom:-6}}><Mini {...who}/></View>
   {isNew?<View style={{position:'absolute',top:-10,right:-16,backgroundColor:'#FF5A7A',borderRadius:9,paddingHorizontal:7,paddingVertical:3,shadowColor:'#D23C5C',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:3}}}><Text style={{color:'#fff',fontSize:11,fontWeight:'900'}}>NEW</Text></View>:null}
  </Animated.View>
 </TouchableOpacity>;
}
function SignalStop({emoji,mine,lit}:{emoji:string;mine?:boolean;lit?:boolean}){
 const c=mine?{bg:CT.primarySoft,br:CT.primary,dk:'#1F7E5A'}:{bg:'#FFF1F4',br:lit?'#E76B8A':'#F4A7BA',dk:'#D77D96'};
 return <View style={{width:44,height:44,borderRadius:22,borderWidth:3,borderColor:c.br,backgroundColor:c.bg,alignItems:'center',justifyContent:'center',shadowColor:c.dk,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}}}><Text style={{fontSize:22}}>{emoji}</Text></View>;
}
function StopLabel({title,mood,time}:{title:string;mood?:CircleMood;time:string}){
 return <View style={{flexShrink:1,gap:2}}>
  <Text numberOfLines={2} style={{fontSize:15,fontWeight:'800',color:CT.ink}}>{title}{mood?<Text style={{fontWeight:'900',color:MOOD_TINTS[mood].color}}>{moodLabel(mood)}</Text>:null}</Text>
  <Text style={meta}>{time}</Text>
 </View>;
}
function ReactionChip({e,style,who,pending,a11y}:{e:string;style?:EmojiStyle;who:Who;pending?:boolean;a11y:string}){
 return <View accessible accessibilityLabel={a11y} style={{flexDirection:'row',alignItems:'center',gap:3,backgroundColor:'#fff',borderRadius:14,paddingLeft:7,paddingRight:4,paddingVertical:3,shadowColor:'#000',shadowOpacity:.08,shadowRadius:6,shadowOffset:{width:0,height:2}}}>
  <Emoji e={e} style={style} size={16}/><Mini {...who} size={14}/>{pending?<Ionicons name="time-outline" size={13} color={CT.muted}/>:null}
 </View>;
}
const meta={fontSize:11,color:CT.muted,fontWeight:'600' as const};

const UNDO_MS=8000;
type Draft={e:string;style:EmojiStyle;until:number};

function UndoPill({draft,onUndo}:{draft:Draft;onUndo:()=>void}){
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),200);return()=>clearInterval(t)},[]);
 const left=Math.max(0,draft.until-now);
 return <View style={{alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#fff',borderRadius:18,borderTopLeftRadius:6,borderWidth:1,borderColor:CT.line,paddingLeft:11,paddingRight:5,paddingVertical:5,overflow:'hidden'}}>
  <Emoji e={draft.e} style={draft.style} size={17}/>
  <Text style={{fontSize:13,fontWeight:'800',color:CT.ink}}>Sending in {Math.ceil(left/1000)}s</Text>
  <TouchableOpacity onPress={onUndo} accessibilityRole="button" accessibilityLabel="Undo reaction" hitSlop={8} style={{width:30,height:30,borderRadius:15,backgroundColor:'#FDECEF',alignItems:'center',justifyContent:'center'}}><Ionicons name="trash-outline" size={16} color={CT.danger}/></TouchableOpacity>
  <View style={{position:'absolute',left:0,bottom:0,height:3,width:(left/UNDO_MS*100)+'%' as any,backgroundColor:CT.primary}}/>
 </View>;
}

function QuickSignals({id,first,onMore}:{id:string;first:string;onMore:()=>void}){
 const store=useCircle();
 const send=(sig:SignalId)=>{
  const hourAgo=Date.now()-3600e3;
  if(store.sentSignals.filter(s=>Date.parse(s.at)>hourAgo&&s.friendIds.includes(id)).length>=3){Alert.alert('Try again a little later','You can send '+first+' 3 signals per hour.');return}
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  store.sendSignal([id],sig);recordKindness('signal',{signal:sig});
 };
 return <View style={{gap:6}}>
  <Text style={{fontSize:12,fontWeight:'800',color:CT.muted}}>Send {first} a signal</Text>
  <View style={{flexDirection:'row',justifyContent:'space-between'}}>
   {(FREE_SIGNAL_IDS as SignalId[]).slice(0,5).map(s=>{const sg=signalById(s);return <TouchableOpacity key={s} onPress={()=>send(s)} accessibilityRole="button" accessibilityLabel={'Send '+sg.label+' to '+first}
    style={{width:48,height:48,borderRadius:24,backgroundColor:'#FFF1F4',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:24}}>{sg.emoji}</Text></TouchableOpacity>})}
   <TouchableOpacity onPress={onMore} accessibilityRole="button" accessibilityLabel="More signals" style={{width:48,height:48,borderRadius:24,backgroundColor:'#F5F8F6',alignItems:'center',justifyContent:'center'}}><Ionicons name="ellipsis-horizontal" size={22} color={CT.primary}/></TouchableOpacity>
  </View>
 </View>;
}

type ThreadProps={id:string;focus?:string;onBack:()=>void;onInfo:()=>void;onSend:()=>void;fill?:boolean;padding?:number};

// Full conversation: header, thread (newest at the bottom) and the reaction bar. With `fill` it owns its scrolling.
const QUICK:[SignalId,string][]=[['thinking','Thinking of you'],['hug','A hug'],['calm','Some calm'],['gotthis','You’ve got this']];
export function ConversationScreen({id,onBack,onInfo,onSend,fill,padding=20}:ThreadProps){
 const store=useCircle();useTick(60000);
 const {name}=personName(store,id);const first=firstName(name);
 const items=threadItems(store,id).filter(it=>it.kind!=='myShare'&&fresh(it.at)).reverse();
 const [newKeys]=useState(()=>new Set(items.filter(it=>it.kind==='signal'?!it.signal.seen:it.kind==='theirMood'?isMoodNew(store,it.mood):it.kind==='myMood'?it.unread:false).map(it=>it.key)));
 // Opening a person marks everything from them read; anything that arrives while it's open is read too.
 const unreadKey=[...store.inbox.filter(n=>n.friendId===id&&!n.read).map(n=>n.id),...store.signals.filter(s=>s.friendId===id&&!s.seen).map(s=>s.id),...store.friendMoods.filter(m=>m.friendId===id&&isActive(m)&&isMoodNew(store,m)).map(m=>m.id)].join(',');
 useEffect(()=>{markPersonRead(store,id)},[id,unreadKey]);
 useEffect(()=>{const t=setInterval(()=>{if(AppState.currentState==='active')void store.refresh()},20000);return()=>clearInterval(t)},[id]);
 const [sent,setSent]=useState<SignalId|null>(null);
 useEffect(()=>{if(!sent)return;const t=setTimeout(()=>setSent(null),2500);return()=>clearTimeout(t)},[sent]);
 const isFriend=canSignal(store,id);const mood=latestMood(store,id);const p=personFor(store,id);
 const send=(sig:SignalId)=>{
  if(store.sentSignals.filter(s=>Date.parse(s.at)>now()-3600e3&&s.friendIds.includes(id)).length>=3){Alert.alert('Try again a little later','You can send '+first+' 3 signals per hour.');return}
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  store.sendSignal([id],sig);recordKindness('signal',{signal:sig});setSent(sig);
 };
 const kicker=(s:string)=><Text accessibilityRole="header" style={{fontSize:13,fontWeight:'900',color:CT.muted,letterSpacing:.6,marginHorizontal:4}}>{s.toUpperCase()}</Text>;
 const circle=(e:string,bg:string)=><View style={{width:30,height:30,borderRadius:15,backgroundColor:bg,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:15}}>{e}</Text></View>;
 const now_=<View style={[cs.card,{alignItems:'center',paddingVertical:20,gap:4}]}>
  {mood?<View style={{width:116,height:116,borderRadius:58,borderWidth:5,borderColor:MOOD_TINTS[mood.mood].color,backgroundColor:MOOD_TINTS[mood.mood].tint,alignItems:'center',justifyContent:'center'}}><MoodPalThumb mood={mood.mood} size={100}/></View>
   :<Avatar initials={p?.initials||first[0]||'?'} color={p?.color||'#C9D2CE'} size={96}/>}
  <Text style={{fontSize:22,fontWeight:'900',color:CT.ink,marginTop:8,textAlign:'center'}}>{mood?<>{first} feels <Text style={{color:MOOD_TINTS[mood.mood].color}}>{moodLabel(mood.mood)}</Text></>:first}</Text>
  <Text style={{fontSize:13,fontWeight:'700',color:CT.muted}}>{mood?'Shared '+ago(mood.sharedAt)+(ago(mood.sharedAt)==='now'?'':' ago'):'No mood shared today'}</Text>
  {isFriend&&!familyFriend(store,id)?<CheckinButton id={id}/>:null}
 </View>;
 const grid=isFriend?<View style={{gap:8}}>
  {kicker('Send '+first)}
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>
   {QUICK.map(([s,label])=>{const sg=signalById(s);const on=sent===s;return <TouchableOpacity key={s} onPress={()=>send(s)} accessibilityRole="button" accessibilityLabel={'Send '+sg.label+' to '+first}
    style={{width:'48%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10,backgroundColor:on?'#EAF7F0':'#fff',borderRadius:20,padding:12,borderWidth:2,borderColor:on?'#2E9A6B':'transparent',shadowColor:'#3C1E64',shadowOpacity:.07,shadowRadius:8,shadowOffset:{width:0,height:3}}}>
    <View style={{width:40,height:40,borderRadius:20,backgroundColor:on?'#2E9A6B':'#FFE8EE',alignItems:'center',justifyContent:'center'}}>{on?<Ionicons name="checkmark" size={22} color="#fff"/>:<Text style={{fontSize:21}}>{sg.emoji}</Text>}</View>
    <Text numberOfLines={2} style={{flex:1,fontSize:14,fontWeight:'900',color:CT.ink}}>{on?'Sent':label}</Text>
   </TouchableOpacity>})}
  </View>
  <TouchableOpacity onPress={onSend} accessibilityRole="button" style={{alignSelf:'center',paddingVertical:4,paddingHorizontal:10}}><Text style={{fontSize:13,fontWeight:'800',color:'#7A4FD0'}}>More signals</Text></TouchableOpacity>
 </View>:null;
 const today=<View style={{gap:8}}>
  {kicker('Today')}
  <View style={[cs.card,{paddingVertical:4,paddingHorizontal:14}]}>
   {!items.length?<Text style={{paddingVertical:12,fontSize:14,fontWeight:'600',color:CT.muted}}>Nothing in the last 24 hours.</Text>:items.map((it,i)=>{
    let icon:React.ReactNode,text='',extra:React.ReactNode=null;
    if(it.kind==='theirMood'){const m=it.mood;icon=<View style={{width:30,height:30,borderRadius:15,backgroundColor:MOOD_TINTS[m.mood].tint,alignItems:'center',justifyContent:'center'}}><MoodPalThumb mood={m.mood} size={26}/></View>;text=first+' felt '+moodLabel(m.mood);
     if(m.myReaction)extra=<Text style={{fontSize:12,fontWeight:'800',color:'#2E9A6B'}}>You sent {m.myReaction}</Text>}
    else if(it.kind==='signal'){const sg=signalById(it.signal.signal);icon=circle(sg.emoji,'#FFE8EE');text=first+': '+sg.label}
    else if(it.kind==='sentSignal'){const sg=signalById(it.signal);icon=circle(sg.emoji,'#EAF7F0');text='You: '+sg.label}
    else if(it.kind==='myMood'){icon=circle(it.emoji,'#FFE8EE');text=first+' sent '+it.emoji+' to your '+moodLabel(it.mood)+' mood'}
    return <View key={it.key} accessible style={{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10,borderTopWidth:i?1:0,borderTopColor:'#F1EFF6'}}>
     {icon}<Text numberOfLines={2} style={{flex:1,fontSize:14,fontWeight:'700',color:CT.ink}}>{text}</Text>
     {newKeys.has(it.key)?<View style={{backgroundColor:'#FF5A7A',borderRadius:8,paddingHorizontal:6,paddingVertical:2}}><Text style={{color:'#fff',fontSize:10,fontWeight:'900'}}>NEW</Text></View>:null}
     {extra}<Text style={{fontSize:12,fontWeight:'700',color:CT.muted}}>{ago(it.at)}</Text>
    </View>})}
  </View>
 </View>;
 const toast=sent?<View pointerEvents="none" style={{position:'absolute',left:24,right:24,bottom:24,backgroundColor:'#25145C',borderRadius:18,paddingVertical:13,paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:10}}>
  <Text style={{fontSize:20}}>{signalById(sent).emoji}</Text><Text style={{color:'#fff',fontSize:14,fontWeight:'800'}}>Sent to {first}</Text></View>:null;
 const host=<KindnessCelebrationHost friendCount={store.friends.length}/>;
 const header=<ConversationHeader id={id} onBack={onBack} onInfo={onInfo}/>;
 const body=<>{now_}{grid}{today}</>;
 if(!fill)return <View style={{gap:14}}>{header}<OfflineBanner/>{body}{toast}{host}</View>;
 return <View style={{flex:1}}>
  <View style={{paddingHorizontal:padding-6,paddingTop:4}}>{header}</View>
  <ScrollView style={{flex:1}} contentContainerStyle={{paddingHorizontal:padding,paddingTop:8,paddingBottom:60,gap:14}} showsVerticalScrollIndicator={false}><OfflineBanner/>{body}</ScrollView>
  {toast}{host}
 </View>;
}
