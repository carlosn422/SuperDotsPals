import React from 'react';
import {View,Text,TouchableOpacity,StyleSheet} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import SuperdotMascot from './SuperdotMascot';
import {Image as RNImage} from 'react-native';
import {APP_THEME} from './MoodMascot';
import {supabase} from './supabase';
import {usePlus} from './PlusStore';
import {useScreenTimeToday} from './SocialHrv';
import {rowAmount,useDrinkGoals} from './Drinks';
import HealthDataPanel,{HealthMiniStats,useSavedHealth} from './HealthDataPanel';
import RecoveryInsights from './RecoveryInsights';
import {InviteFriendsCard,LockedPreviewCard,PlusBadge,PlusOfferCard,UpgradePill} from './TodayUpsell';
import HealthTrendOverview from './HealthTrendOverview';
import {StressHero,EnergyCard,HrvTrendCard,HeartRateCard,HealthActionsGrid,StressTrendCard} from './StressDashboard';

const P=APP_THEME.primary,INK=APP_THEME.ink,MUTED=APP_THEME.muted;
type Props={companion:string;accent:string;onPress?:()=>void};
export function PageHero({title,highlight,detail,companion,accent,onPress,button}:{title:string;highlight:string;detail:string;companion:string;accent:string;onPress?:()=>void;button?:string}){
 const {latest,loading}=useSavedHealth();
 const hrv=latest('hrv');
 const valid=hrv&&Number.isFinite(hrv.value)&&hrv.value>=0&&!Number.isNaN(Date.parse(hrv.recorded_at));
 const updated=valid?new Date(hrv.recorded_at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):null;
 return <View style={[s.hero,{flexDirection:'column',alignItems:'stretch',gap:15}]}>
  <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
   <View style={{flex:1,gap:9,zIndex:1}}>
    <Text style={s.heroTitle}>{title}{'\n'}<Text style={{color:accent}}>{highlight}</Text></Text>
    <Text style={s.heroText}>{detail}</Text>
   </View>
   <View style={{width:118,alignItems:'center',justifyContent:'center',gap:3,backgroundColor:'rgba(255,255,255,0.7)',borderRadius:22,paddingVertical:14,paddingHorizontal:8}}>
    <Text style={{fontSize:12,fontWeight:'800',color:MUTED}}>HRV</Text>
    <Text style={{fontSize:30,fontWeight:'900',color:accent}}>{valid?Math.round(hrv.value):'—'}<Text style={{fontSize:13,fontWeight:'800'}}> ms</Text></Text>
    <Text style={{fontSize:11,color:MUTED,textAlign:'center'}}>{updated?`Last read ${updated}`:loading?'Loading Apple Health…':'No synced HRV reading'}</Text>
   </View>
  </View>
  {button?<TouchableOpacity accessibilityRole="button" onPress={onPress} style={[s.heroButton,{backgroundColor:accent}]}><Text style={{fontWeight:'900',fontSize:17,color:'#fff'}}>{button}  →</Text></TouchableOpacity>:null}
 </View>;
}
export function BrandHead(_:{companion:string}){return <View style={s.brand}><RNImage source={require('./assets/branding/moodpals-logo.png')} accessibilityRole="image" accessibilityLabel="MoodPals" style={{height:48,width:48*3}} resizeMode="contain"/></View>}
export function SectionHeading({title,detail}:{title:string;detail?:string}){return <View style={s.heading}><Text style={s.headingText}>{title}</Text>{detail?<Text style={s.headingDetail}>{detail}</Text>:null}</View>}
export function PastelCard({title,detail,emoji,tint,onPress}:{title:string;detail:string;emoji:string;tint:string;onPress?:()=>void}){return <TouchableOpacity disabled={!onPress} onPress={onPress} style={[s.action,{backgroundColor:tint}]}><Text style={s.actionEmoji}>{emoji}</Text><View style={{flex:1,gap:5}}><Text style={s.actionTitle}>{title}</Text><Text style={s.actionText}>{detail}</Text></View><Ionicons name="chevron-forward" color={P} size={16}/></TouchableOpacity>}
export function StatCard({title,value,detail,icon,tint,onPress}:{title:string;value:string;detail:string;icon:any;tint:string;onPress?:()=>void}){return <TouchableOpacity disabled={!onPress} onPress={onPress} style={s.stat}><View style={[s.statIcon,{backgroundColor:tint}]}><Ionicons name={icon} size={20} color={P}/></View><Text style={s.statTitle}>{title}</Text><Text style={s.statValue}>{value}</Text><Text style={s.statDetail}>{detail}</Text></TouchableOpacity>}
const moodGuides=[
 {mood:'Joy',id:'joy',detail:'Happy and energized'},
 {mood:'Sad',id:'sadness',detail:'Feeling a little low'},
 {mood:'Stressed',id:'anger',detail:'Frustrated or upset'},
 {mood:'Anxious',id:'fear',detail:'Worried or stressed'},
 {mood:'Calm',id:'disgust',detail:'Calm and balanced'},
] as const;
export function MeetYourMoods({onCheckin}:{onCheckin:()=>void}){
 return <View style={{backgroundColor:'#FFFFFF',borderRadius:24,padding:17,gap:11,borderWidth:1,borderColor:APP_THEME.border}}>
   <Text style={{fontSize:19,fontWeight:'900',color:INK}}>Meet your MoodPals</Text>
   <Text style={{fontSize:12,color:MUTED,lineHeight:18}}>Your MoodPal changes with how you're feeling. Check in to see the companion that matches your mood.</Text>
   <View style={{flexDirection:'row',justifyContent:'space-between',gap:2}}>
    {moodGuides.map(item=><View key={item.mood} style={{flex:1,alignItems:'center',gap:5}}>
      <SuperdotMascot id={item.id} size={55}/>
      <Text style={{fontSize:11,fontWeight:'800',color:INK}}>{item.mood}</Text>
    </View>)}
   </View>
   <TouchableOpacity onPress={onCheckin} style={{alignSelf:'flex-start',backgroundColor:APP_THEME.primarySoft,paddingHorizontal:15,paddingVertical:10,borderRadius:18}}>
    <Text style={{fontSize:12,fontWeight:'800',color:P}}>Check in with your mood  →</Text>
   </TouchableOpacity>
 </View>;
}
export function WellnessToday({companion,accent,water,caffeine,mood,onCheckin,onHealthMood,onChat,onBreathing,onActions,onCaffeine,onJournal,onAddWater,onAddCaffeine,addingWater,addingCaffeine,socialCard,screenCard,dayRow,onInvite,onPlans}:{onInvite:()=>void;onPlans:()=>void;socialCard?:React.ReactNode;screenCard?:React.ReactNode;dayRow?:React.ReactNode;companion:string;accent:string;water:number;caffeine:number;mood:string;onCheckin:()=>void;onChat:()=>void;onBreathing:()=>void;onActions:()=>void;onCaffeine:()=>void;onJournal:()=>void;onAddWater:()=>void;onAddCaffeine:()=>void;addingWater:boolean;addingCaffeine:boolean;onHealthMood?:()=>void}){
 const today=new Date();
 const {goals:drinkGoals}=useDrinkGoals(usePlus().isPlus);
 const date=today.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
 const row=(icon:any,label:string,detail:string,onPress:()=>void,quickAdd?:()=>void,adding=false)=>(
  <TouchableOpacity onPress={onPress} style={{backgroundColor:'#FFFFFF',paddingVertical:13,paddingHorizontal:13,flexDirection:'row',alignItems:'center',gap:12,borderBottomColor:'#F0EEF5',borderBottomWidth:1}}>
   <View style={{width:39,height:39,borderRadius:13,backgroundColor:label==='Water'?'#EEF5FF':label==='Caffeine'?'#FFF7E8':APP_THEME.primarySoft,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} color={label==='Water'?'#4A8CFF':label==='Caffeine'?'#F4B400':accent} size={21}/></View>
   <View style={{flex:1,gap:3}}><Text style={{fontWeight:'800',color:INK,fontSize:14}}>{label}</Text><Text style={{color:MUTED,fontSize:11}}>{detail}</Text></View>
   {quickAdd?<TouchableOpacity accessibilityRole="button" accessibilityLabel={label==='Water'?'Add 8 ounces of water':'Add one coffee, 95 milligrams'} disabled={adding} onPress={quickAdd} style={{width:38,height:38,borderRadius:19,backgroundColor:APP_THEME.primarySoft,alignItems:'center',justifyContent:'center',opacity:adding?0.5:1}}><Ionicons name={adding?'ellipsis-horizontal':'add'} color={accent} size={23}/></TouchableOpacity>:<Ionicons name="chevron-forward" color={accent} size={18}/>}
  </TouchableOpacity>
 );
 const {isPlus}=usePlus();
 return <View style={[s.page,{gap:17}]}>
  <StressHero mood={companion} onCheckin={onCheckin} onHealthMood={onHealthMood} corner={isPlus?undefined:<UpgradePill compact/>}/>
  {dayRow}
  {screenCard}
  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Breathing for Calm. Start a one-minute breathing exercise" onPress={onBreathing} activeOpacity={0.85} style={{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',borderRadius:24,padding:17,shadowColor:'#2D4A3E',shadowOpacity:0.06,shadowRadius:14,shadowOffset:{width:0,height:5},elevation:2}}>
   <View style={{width:78,height:78,borderRadius:39,borderWidth:9,borderColor:'rgba(58,170,176,0.18)',backgroundColor:'#E6F7F8',alignItems:'center',justifyContent:'center'}}><SuperdotMascot id="calm" size={48} animate={false}/></View>
   <View style={{flex:1,gap:4}}>
    <Text style={{fontSize:19,fontWeight:'800',color:INK}}>Breathing <Text style={{color:'#3AAAB0'}}>1 min</Text></Text>
    <Text style={{fontSize:14,fontWeight:'800',color:'#3AAAB0'}}>For calm</Text>
    <Text style={{fontSize:11,lineHeight:16,color:MUTED}}>A quick reset with your MoodPal.</Text>
   </View>
   <View style={{width:46,height:46,borderRadius:23,backgroundColor:APP_THEME.primary,alignItems:'center',justifyContent:'center'}}><Ionicons name="play" size={20} color="#fff" style={{marginLeft:3}}/></View>
  </TouchableOpacity>
  <EnergyCard/>
  <HrvTrendCard/>
  <LockedPreviewCard title="Mood & Stress Trends" feature="trends" body="See how your mood and stress change over 30 days."/>
  <HeartRateCard/>
  <View style={{gap:10}}>
   <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{fontWeight:'900',fontSize:19,color:INK}}>Today</Text><Text style={{color:MUTED,fontSize:12}}>{date}</Text></View>
   <View style={{borderRadius:20,overflow:'hidden',borderColor:APP_THEME.border,borderWidth:1}}>
    {row('water','Water',water+' of '+drinkGoals.water+' oz · daily goal',onActions,onAddWater,addingWater)}
    {row('cafe','Caffeine',caffeine+' mg logged today',onCaffeine,onAddCaffeine,addingCaffeine)}
    {row('book-outline','Journal','View your private reflections',onJournal)}
    {row('happy-outline','Mood',mood||'Not checked in yet',onCheckin)}
   </View>
  </View>
  {socialCard}
  <InviteFriendsCard onInvite={onInvite}/>
  <RecoveryInsights companion={companion} onChat={onChat}/>
  <PlusOfferCard onAllPlans={onPlans}/>
</View>;
}
export function WellnessActions({companion,accent,water,onWater,onCaffeine,onChat,onMood,onJournal,onBreathing,onSocial,caffeine}:{onSocial?:()=>void;companion:string;accent:string;water:number;caffeine:number;onWater:()=>void;onCaffeine:()=>void;onChat:()=>void;onMood:()=>void;onJournal:()=>void;onBreathing:()=>void}){
 const [day,setDay]=React.useState(0);
 const [pastAmounts,setPastAmounts]=React.useState({water:0,caffeine:0});
 const {goals:drinkGoals}=useDrinkGoals(usePlus().isPlus);
 const [activitySummary,setActivitySummary]=React.useState<{count:number;minutes:number;journal:number;lastJournal?:string}>({count:0,minutes:0,journal:0});
 const screenTime=useScreenTimeToday();
 React.useEffect(()=>{let active=true;(async()=>{
  const {data:{user}}=await supabase.auth.getUser();if(!user)return;
  const start=new Date();start.setDate(start.getDate()+day);start.setHours(0,0,0,0);
  const end=new Date(start);end.setDate(end.getDate()+1);
  const [{data,error},journal,last]=await Promise.all([
   supabase.from('wellness_activities').select('duration_minutes').eq('user_id',user.id).gte('occurred_at',start.toISOString()).lt('occurred_at',end.toISOString()),
   supabase.from('wellness_journal').select('id',{count:'exact',head:true}).eq('user_id',user.id).gte('occurred_at',start.toISOString()).lt('occurred_at',end.toISOString()),
   supabase.from('wellness_journal').select('occurred_at').eq('user_id',user.id).lt('occurred_at',end.toISOString()).order('occurred_at',{ascending:false}).limit(1).maybeSingle()]);
  if(error){console.warn('Loading recorded activities failed',error.message);return;}
  if(active)setActivitySummary({count:data?.length||0,minutes:(data||[]).reduce((sum,r)=>sum+Number(r.duration_minutes||0),0),journal:journal.count||0,lastJournal:last.data?.occurred_at});
 })();return()=>{active=false}},[day]);
 React.useEffect(()=>{let alive=true;if(day===0)return;
 (async()=>{try{const {data:{user}}=await supabase.auth.getUser();if(!user)return;
 const d=new Date();d.setDate(d.getDate()+day);d.setHours(0,0,0,0);
 const end=new Date(d);end.setDate(end.getDate()+1);
 const {data,error}=await supabase.from('habit_entries').select('habit,amount,unit').eq('user_id',user.id).in('habit',['water','caffeine']).gte('recorded_at',d.toISOString()).lt('recorded_at',end.toISOString()).order('recorded_at',{ascending:false}).limit(100);
 if(error)throw error;if(alive){const w=data?.find(r=>r.habit==='water'),c=data?.find(r=>r.habit==='caffeine');setPastAmounts({water:w?rowAmount(w):0,caffeine:c?rowAmount(c):0})};
 }catch(e){console.warn('Daily habit history unavailable',e)}})();return()=>{alive=false};
 },[day]);
 const shownWater=day===0?water:pastAmounts.water,shownCaffeine=day===0?caffeine:pastAmounts.caffeine;
 const dates=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i-6);return d});
 const {isPlus:plusMember}=usePlus();
 const onDay=day===0?'today':'that day';
 const lastJournal=(()=>{if(!activitySummary.lastJournal)return 'Your private reflections';const d=new Date(activitySummary.lastJournal);d.setHours(0,0,0,0);const t=new Date();t.setHours(0,0,0,0);const n=Math.round((t.getTime()-d.getTime())/864e5);return 'Last: '+(n<=0?'today':n===1?'yesterday':n+' days ago')})();
 const tile=(o:{title:string;stat:string;detail:string;tint:string;color:string;onPress:()=>void;icon?:any;pal?:string;peek?:string;plus?:boolean;play?:boolean})=>(
  <TouchableOpacity key={o.title} accessibilityRole="button" accessibilityLabel={`${o.title}. ${o.stat}. ${o.detail}`} onPress={o.onPress} activeOpacity={0.85} style={{flexBasis:'46%',flexGrow:1,minHeight:150,backgroundColor:o.tint,borderRadius:24,padding:14,overflow:'hidden'}}>
   {o.pal?<View style={{marginLeft:-4,marginTop:-4,marginBottom:4}}><SuperdotMascot id={o.pal} size={56} animate={false}/></View>:<View style={{width:50,height:50,borderRadius:25,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',marginBottom:10}}><Ionicons name={o.icon} size={25} color={o.color}/></View>}
   {o.plus?<View style={{position:'absolute',top:14,right:12}}><PlusBadge/></View>:null}
   {o.peek?<View pointerEvents="none" style={{position:'absolute',right:-8,top:38}}><SuperdotMascot id={o.peek} size={56} animate={false}/></View>:null}
   <Text style={{fontSize:16,fontWeight:'900',color:INK}} numberOfLines={1}>{o.title}</Text>
   <Text style={{fontSize:14,fontWeight:'800',color:o.color,marginTop:2}} numberOfLines={1}>{o.stat}</Text>
   <Text style={{fontSize:11,color:MUTED,marginTop:3,marginRight:o.play?46:34}} numberOfLines={2}>{o.detail}</Text>
   <View style={{position:'absolute',right:10,bottom:10,width:o.play?42:30,height:o.play?42:30,borderRadius:21,backgroundColor:o.play?APP_THEME.primary:o.color,alignItems:'center',justifyContent:'center'}}><Ionicons name={o.play?'play':'chevron-forward'} size={o.play?18:16} color="#fff" style={o.play?{marginLeft:2}:undefined}/></View>
  </TouchableOpacity>);
 return <View style={[s.page,{gap:15}]}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
   <View><Text style={{fontSize:29,fontWeight:'900',color:INK}}>Actions</Text><Text style={{color:MUTED,fontSize:12,marginTop:2}}>Actions to relieve stress and build healthy habits</Text></View>
  </View>
  <View style={{flexDirection:'row',gap:5}}>{dates.map((d,i)=><TouchableOpacity key={i} onPress={()=>setDay(i-6)} style={{flex:1,alignItems:'center',paddingVertical:11,borderRadius:17,backgroundColor:day===i-6?APP_THEME.primarySoft:'#FFFFFF',gap:4,borderWidth:day===i-6?1.5:1,borderColor:day===i-6?accent:'#ECEAF2'}}>
    <Text style={{fontSize:11,fontWeight:'700',color:MUTED}}>{['Su','Mo','Tu','We','Th','Fr','Sa'][d.getDay()]}</Text><Text style={{fontWeight:'900',fontSize:15,color:day===i-6?accent:INK}}>{d.getDate()}</Text>
   </TouchableOpacity>)}</View>
  {day!==0?<Text style={{color:MUTED,fontSize:12}}>Viewing past entries. Choose today to log new actions.</Text>:null}
  <TouchableOpacity onPress={onMood} style={{backgroundColor:'#E8F5EF',borderRadius:23,padding:18,flexDirection:'row',alignItems:'center',gap:13}}>
   <View style={{flex:1,gap:7}}><Text style={{fontSize:11,letterSpacing:1,fontWeight:'900',color:'#3B8A6A'}}>YOUR DAILY CHECK-IN</Text>
    <Text style={{fontSize:20,fontWeight:'900',color:INK}}>How are you feeling?</Text>
    <Text style={{fontSize:12,color:MUTED,lineHeight:18}}>Name the emotion, then add details only if you want to.</Text>
    <Text style={{fontSize:13,fontWeight:'800',color:accent,marginTop:3}}>Check in  →</Text></View>
   <SuperdotMascot id={companion} size={91}/>
  </TouchableOpacity>
  <View style={{gap:9}}><SectionHeading title="Body & recovery" detail="Apple Health"/><HealthActionsGrid day={day} onMindfulness={onBreathing} onChat={onChat}/></View>
  <View style={{gap:9}}><SectionHeading title="Daily essentials"/>
   <View style={{flexDirection:'row',gap:10}}>
    <TouchableOpacity onPress={day===0?onWater:undefined} disabled={day!==0} style={{flex:1,backgroundColor:'#FFFFFF',borderRadius:20,padding:16,borderWidth:1,borderColor:'#ECEAF2',gap:7}}>
     <Ionicons name="water" size={24} color="#4A8CFF"/><Text style={{fontSize:14,fontWeight:'800',color:INK}}>Water</Text>
     <Text style={{fontSize:20,fontWeight:'900',color:INK}}>{shownWater} / {drinkGoals.water} oz</Text><Text style={{fontSize:11,color:MUTED}}>{day===0?'Tap to log':'Recorded that day'}</Text>
    </TouchableOpacity>
    <TouchableOpacity onPress={day===0?onCaffeine:undefined} disabled={day!==0} style={{flex:1,backgroundColor:'#FFFFFF',borderRadius:20,padding:16,borderWidth:1,borderColor:'#ECEAF2',gap:7}}>
     <Ionicons name="cafe" size={24} color="#F4B400"/><Text style={{fontSize:14,fontWeight:'800',color:INK}}>Caffeine</Text>
     <Text style={{fontSize:20,fontWeight:'900',color:INK}}>{shownCaffeine} mg</Text><Text style={{fontSize:11,color:MUTED}}>{day===0?'Tap to log':'Recorded that day'}</Text>
    </TouchableOpacity>
   </View>
  </View>
  <View style={{gap:9}}><SectionHeading title="Mind & reflection"/>
   <View accessible accessibilityLabel={`${activitySummary.count} activities, ${activitySummary.minutes} minutes ${onDay}`} style={{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#FFFFFF',borderRadius:18,paddingVertical:10,paddingHorizontal:14,shadowColor:'#2D4A3E',shadowOpacity:0.06,shadowRadius:10,shadowOffset:{width:0,height:3},elevation:1}}>
    <View style={{width:40,height:40,borderRadius:20,borderWidth:5,borderColor:activitySummary.count?APP_THEME.primary:'#D9F0E3',alignItems:'center',justifyContent:'center'}}><Ionicons name="leaf" size={15} color={APP_THEME.primary}/></View>
    <View style={{flex:1}}><Text style={{fontSize:14,fontWeight:'900',color:INK}}>{activitySummary.count} {activitySummary.count===1?'activity':'activities'} · {activitySummary.minutes} min</Text><Text style={{fontSize:11,color:MUTED,marginTop:1}}>Recorded {onDay}</Text></View>
   </View>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>
    {onSocial?tile({title:'Screen Time',icon:'phone-portrait',tint:'#EAF1FF',color:'#5B8DEF',onPress:onSocial,stat:screenTime?screenTime.used+' today':'Set up',detail:screenTime?screenTime.detail:'Track app time & stress'}):null}
    {tile({title:'Journal',icon:'book',tint:'#F4EBFF',color:'#8A63D2',onPress:onJournal,stat:activitySummary.journal?activitySummary.journal+(activitySummary.journal===1?' entry':' entries'):'No entries',detail:lastJournal})}
    {tile({title:'Ask AI',icon:'chatbubble-ellipses',tint:'#F1ECFF',color:'#7B5CE6',onPress:onChat,plus:!plusMember,peek:'joy',stat:'Your stress',detail:'Chat with your pal'})}
    {tile({title:'Breathing',pal:'calm',tint:'#E4F6EA',color:'#2E9A6B',onPress:onBreathing,play:true,stat:'1 min calm',detail:'Box & unwind too'})}
   </View>
  </View>
 </View>;
}
export function WellnessTrends({companion,accent,period,onPeriod,mood}:{companion:string;accent:string;period:string;onPeriod:(p:'Day'|'Week'|'Month'|'Year')=>void;mood:string}){
 const [entries,setEntries]=React.useState<{mood:string;occurred_at:string}[]>([]);
 const {isPlus,showPaywall}=usePlus();
 const locked=(p:string)=>!isPlus&&(p==='Month'||p==='Year');
 const [loading,setLoading]=React.useState(true);
 React.useEffect(()=>{let active=true;(async()=>{try{const {data:{user}}=await supabase.auth.getUser();if(!user)return;const {data,error}=await supabase.from('wellness_journal').select('mood,occurred_at').eq('user_id',user.id).not('mood','is',null).order('occurred_at',{ascending:false}).limit(365);if(error)throw error;if(active)setEntries(data||[])}catch(error){console.warn('Mood trends unavailable',error)}finally{if(active)setLoading(false)}})();return()=>{active=false}},[mood]);
 const days=period==='Day'?1:period==='Week'?7:period==='Month'?30:365;
 const today=new Date();const start=new Date(today);start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
 const filtered=entries.filter(e=>new Date(e.occurred_at)>=start);
 const periods=period==='Day'?1:period==='Week'?7:period==='Month'?6:12;
 const groups=Array.from({length:periods},(_,i)=>{
  const d=new Date(start);d.setDate(start.getDate()+Math.floor(i*days/periods));
  const next=new Date(start);next.setDate(start.getDate()+Math.floor((i+1)*days/periods));
  const bucket=filtered.filter(e=>{const t=new Date(e.occurred_at);return t>=d&&t<next});
  return {label:period==='Week'?['S','M','T','W','T','F','S'][d.getDay()]:period==='Day'?'Today':String(d.getDate()),count:bucket.length};
 });
 const maxCount=Math.max(1,...groups.map(g=>g.count));
 return <View style={s.page}><PageHero title="Your stress," highlight="visualized." detail="Hourly, daily, monthly and yearly trends from your own readings." companion={companion} accent={accent}/>
 <View style={s.segment}>{(['Day','Week','Month','Year'] as const).map(p=><TouchableOpacity key={p} onPress={()=>locked(p)?showPaywall('trends'):onPeriod(p)} accessibilityLabel={p+(locked(p)?', MoodPals Plus':'')} style={[s.seg,period===p&&{backgroundColor:accent},{flexDirection:'row',justifyContent:'center',gap:4}]}>{locked(p)?<Ionicons name="lock-closed" size={10} color={MUTED}/>:null}<Text style={{color:period===p?'#fff':MUTED,fontWeight:'800',fontSize:12}}>{p}</Text></TouchableOpacity>)}</View>
 <StressTrendCard period={period as any}/>
<SectionHeading title="Mood trend"/><View style={s.white}><Text style={s.cardTitle}>How you've been feeling</Text>
 <Text style={s.big}>{loading?'Loading…':filtered.length?filtered.length+' check-ins':'No check-ins yet'}</Text>
 <Text style={s.body}>{filtered.length?'These bars show how many mood check-ins you logged, not a stress or health score.':'Start checking in to see your own mood history.'}</Text>
 <View style={s.bars}>{groups.map((g,i)=><View key={i} style={{flex:1,alignItems:'center',gap:6,justifyContent:'flex-end',height:105}}><View style={{width:'58%',minWidth:8,height:g.count?Math.max(10,Math.round(g.count/maxCount*75)):5,borderRadius:9,backgroundColor:g.count?accent:'#EDE9F4'}}/><Text style={{fontSize:11,color:MUTED}}>{g.label}</Text></View>)}</View>
 </View>
 <HealthTrendOverview period={period}/>
 <View style={[s.white,{backgroundColor:'#FFF8E9'}]}><Text style={s.celebrateTitle}>💡 Your wellness insights</Text><Text style={s.body}>These are your recorded check-ins. Any connection between sleep, activity and mood needs real synchronized data before conclusions can be drawn.</Text></View></View>;
}
export function WellnessHealth({companion,accent,onPermissions,onChat}:{companion:string;accent:string;onPermissions:()=>void;onChat:()=>void}){
 return <View style={s.page}>
 <PageHero title="Health signals" highlight="from your day." detail="Understand your activity, recovery and body signals through real readings." companion={companion} accent={accent}/>
 <HealthDataPanel/>
 <RecoveryInsights companion={companion} onChat={onChat}/>
 <TouchableOpacity onPress={onPermissions} style={[s.white,{backgroundColor:'#F1EAFE'}]}><Text style={s.cardTitle}>Privacy & health permissions  →</Text><Text style={s.body}>Choose what Apple Health shares with MoodPals. No measurements are requested until you tap Connect.</Text></TouchableOpacity>
 </View>;
}
export function WellnessSettingsIntro({companion,accent}:{companion:string;accent:string}){
 return <View style={s.page}><View style={[s.hero,{backgroundColor:APP_THEME.mint,minHeight:145}]}><View style={{flex:1,gap:8}}><Text style={s.heroTitle}>Your wellness,{'\n'}<Text style={{color:accent}}>your way.</Text></Text><Text style={s.heroText}>Your companion reflects how you feel. App colors remain calm and consistent.</Text></View></View></View>;
}
const s=StyleSheet.create({
 page:{gap:14,paddingBottom:12},brand:{flexDirection:'row',alignItems:'center',gap:7,marginBottom:4},brandWord:{fontSize:25,fontWeight:'900',color:INK},
 hero:{borderRadius:26,backgroundColor:APP_THEME.mint,padding:20,flexDirection:'row',minHeight:202,alignItems:'center',overflow:'hidden'},heroTitle:{fontSize:29,lineHeight:34,fontWeight:'900',color:INK},heroText:{fontSize:13,lineHeight:19,color:MUTED},heroButton:{alignSelf:'stretch',minHeight:56,paddingVertical:14,paddingHorizontal:16,borderRadius:15,alignItems:'center',justifyContent:'center'},
 heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:5},headingText:{fontSize:22,fontWeight:'900',color:INK},headingDetail:{fontSize:11,color:P},
 celebrate:{borderRadius:24,padding:18,flexDirection:'row',gap:10,alignItems:'center'},celebrateTitle:{fontWeight:'900',fontSize:20,color:INK,lineHeight:24},body:{color:MUTED,fontSize:12,lineHeight:18},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:10},stat:{backgroundColor:'#fff',borderRadius:21,padding:15,width:'48%',minHeight:137,gap:6},statIcon:{width:38,height:38,borderRadius:20,alignItems:'center',justifyContent:'center'},statTitle:{fontSize:12,fontWeight:'800',color:INK},statValue:{fontWeight:'900',fontSize:18,color:INK},statDetail:{fontSize:11,color:MUTED},
 chat:{borderRadius:23,padding:16,backgroundColor:'#EAE6FA',flexDirection:'row',gap:10,alignItems:'center'},
 action:{width:'48%',minHeight:135,borderRadius:21,padding:15,gap:7},actionEmoji:{fontSize:32},actionTitle:{fontSize:16,fontWeight:'900',color:INK},actionText:{fontSize:11,lineHeight:16,color:MUTED},
 segment:{flexDirection:'row',backgroundColor:'#EFEAFA',padding:5,borderRadius:25},seg:{flex:1,borderRadius:22,padding:11,alignItems:'center'},white:{backgroundColor:'#fff',borderRadius:22,padding:19,gap:9},cardTitle:{fontSize:15,fontWeight:'900',color:INK},big:{fontSize:23,fontWeight:'900',color:P},bars:{height:95,flexDirection:'row',alignItems:'flex-end',justifyContent:'space-around'},bar:{width:22,borderRadius:10},caption:{fontSize:11,color:MUTED}
});
