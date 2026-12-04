import React,{useEffect,useRef,useState} from 'react';
import {View,Text,TouchableOpacity,ScrollView,StyleSheet,ActivityIndicator,Alert,Image,Modal,Animated,Easing,useWindowDimensions,Platform} from 'react-native';
import Svg,{Path,Defs,LinearGradient,Stop,Rect} from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as AppleAuthentication from 'expo-apple-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
import SuperdotMascot from './SuperdotMascot';
import {appleAvailable,signInWithApple} from './AppleAuth';
import {DEFAULT_TARGETS,setDailyCheckin,type Targets} from './Onboarding';
import {saveDrinkGoal} from './Drinks';
import {saveHealthGoals} from './HealthDetail';
import {healthKitAvailable,requestHealthAccess,syncNativeHealth} from './HealthDataPanel';
import {configureSocialTrack,getSocialState,socialTrackSupported} from './modules/watch-link/socialTrack';
import {formatMins} from './SocialHrvInsights';

// Colors from the app icon.
const C={bg:'#EAF9F1',deep:'#CFEFDF',ring:'#B5E8D0',teal:'#3AA9A1',tealDark:'#2C8A83',ink:'#2B1E45',muted:'#6E6488',line:'#CDEBDD',on:'#E3F7EE',
 mint:'#6CCBB0',lilac:'#9B8AE6',sky:'#6BB6E8',peach:'#F4A98A',pink:'#F08FA8'};
const F='Fredoka_700Bold';
type Ion=React.ComponentProps<typeof Ionicons>['name'];
type Opt={id:string;label:string;icon:Ion;color:string};
const FEEL:Opt[]=[
 {id:'stressed',label:'I often feel stressed',icon:'pulse',color:C.pink},
 {id:'scroll',label:'I scroll more than I want',icon:'phone-portrait',color:C.lilac},
 {id:'kids',label:'My kids are on screens too long',icon:'people',color:C.sky},
 {id:'tired',label:'I wake up tired',icon:'bed',color:C.peach},
 {id:'bottled',label:'I keep things bottled up',icon:'cloud',color:C.mint},
];
const WANT:Opt[]=[
 {id:'stress',label:'See where my stress comes from',icon:'heart',color:C.pink},
 {id:'scroll',label:'Less doom scrolling',icon:'timer',color:C.lilac},
 {id:'kids',label:'Healthy screen time for my kids',icon:'people',color:C.teal},
 {id:'diary',label:'Talk out my day (Voice Diary)',icon:'mic',color:C.peach},
 {id:'circle',label:'Support from people I love',icon:'chatbubbles',color:C.sky},
];
const HELPS=[
 {from:'Stressed',fromPal:'fear',fromBg:'#FFE1E8',to:'After 1 min breathing',toPal:'calm',line:'Your watch spots stress. A 1-minute breath helps you reset.'},
 {from:'Doom scrolling',fromPal:'tired',fromBg:'#EDE5FF',to:'Daily limit reached',toPal:'joy',line:'Set a daily limit and MoodPals locks the apps when time is up.'},
 {from:'Bottled up',fromPal:'anger',fromBg:'#FFEBDD',to:'Talked it out',toPal:'calm',line:'Call your Pal and talk. Your Voice Diary writes it down for you.'},
];
type Step='splash'|'welcome'|'intro'|'feel'|'want'|'cheer'|'helps'|'hrv'|'goals'|'remind'|'health'|'save';
const ALL:Step[]=['splash','welcome','intro','feel','want','cheer','helps','hrv','goals','remind','health','save'];
type Saved={step:Step;feel:string[];want:string[];t:Targets;remind:boolean;health:boolean;pending?:boolean};
const KEY='moodpals-intro-v1';
const EMPTY:Saved={step:'splash',feel:[],want:[],t:DEFAULT_TARGETS,remind:false,health:false};
export const clearIntro=()=>AsyncStorage.removeItem(KEY).catch(()=>{});

function Tile({icon,color,size=40,glyph=22}:{icon:Ion;color:string;size?:number;glyph?:number}){
 return <View style={{width:size,height:size,borderRadius:size*.32,backgroundColor:color,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={glyph} color="#fff"/></View>;
}
function Choice({o,on,onPress}:{o:Opt;on:boolean;onPress:()=>void}){
 return <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked:on}} accessibilityLabel={o.label} onPress={()=>{onPress();void Haptics.selectionAsync().catch(()=>{})}} style={[s.opt,on&&s.optOn]}>
  <Tile icon={o.icon} color={o.color}/><Text style={s.optText}>{o.label}</Text>
  <Ionicons name={on?'checkmark-circle':'ellipse-outline'} size={24} color={on?C.teal:'#BFD9CC'}/>
 </TouchableOpacity>;
}
// The opening words, like StressWatch's "Stress Less / Sleep Better", each naming one thing MoodPals does.
const FEATURES:{a:string;b:string;icon:Ion;color:string}[]=[
 {a:'Monitor',b:'Stress',icon:'pulse',color:C.pink},
 {a:'Control',b:'Screen Time',icon:'timer',color:C.lilac},
 {a:'Talk',b:'It Out',icon:'mic',color:C.peach},
 {a:'Feel',b:'Supported',icon:'people',color:C.sky},
 {a:'Live',b:'Healthier',icon:'leaf',color:C.mint},
];
function Splash({onDone}:{onDone:()=>void}){
 const [n,setN]=useState(0);const o=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  o.setValue(0);Animated.timing(o,{toValue:1,duration:260,easing:Easing.out(Easing.back(1.4)),useNativeDriver:true}).start();
  const t=setTimeout(()=>n<FEATURES.length-1?setN(n+1):onDone(),n<FEATURES.length-1?1150:1600);
  return()=>clearTimeout(t);
 },[n]);
 const f=FEATURES[n];
 return <TouchableOpacity activeOpacity={1} accessibilityRole="button" accessibilityLabel="MoodPals. Monitor stress, control screen time, talk it out, feel supported, live healthier. Tap to continue" onPress={onDone} style={{flex:1,alignItems:'center',justifyContent:'center',gap:36}}>
  <View style={{width:290,height:290,borderRadius:145,backgroundColor:C.ring,alignItems:'center',justifyContent:'center'}}>
   <View style={{width:210,height:210,borderRadius:105,backgroundColor:'#fff',opacity:.55,position:'absolute'}}/>
   <Animated.View style={{alignItems:'center',gap:14,opacity:o,transform:[{scale:o.interpolate({inputRange:[0,1],outputRange:[.85,1]})}]}}>
    <Tile icon={f.icon} color={f.color} size={64} glyph={34}/>
    <Text style={{fontFamily:F,fontSize:30,color:C.ink,textAlign:'center'}}><Text style={{color:C.teal}}>{f.a} </Text>{f.b}</Text>
   </Animated.View>
  </View>
  <View style={s.dots}>{FEATURES.map((_,k)=><View key={k} style={[s.dot,k===n&&s.dotOn]}/>)}</View>
 </TouchableOpacity>;
}
type GoalKey='water'|'social_goal'|'sleep'|'steps'|'mindfulness';
const GOALS:{k:GoalKey;label:string;icon:Ion;color:string;min:number;max:number;step:number;fmt:(v:number)=>string}[]=[
 {k:'water',label:'Water',icon:'water',color:C.sky,min:4,max:16,step:1,fmt:v=>v+' cups'},
 {k:'social_goal',label:'Social media',icon:'phone-portrait',color:C.lilac,min:15,max:240,step:15,fmt:v=>formatMins(v)+' a day'},
 {k:'sleep',label:'Sleep',icon:'moon',color:C.lilac,min:5,max:10,step:.5,fmt:v=>v+' h'},
 {k:'steps',label:'Steps',icon:'walk',color:C.peach,min:2000,max:15000,step:500,fmt:v=>v.toLocaleString()},
 {k:'mindfulness',label:'Breathe',icon:'leaf',color:C.mint,min:5,max:30,step:5,fmt:v=>v+' min'},
];

export default function Intro({signedIn,done,onLinkDevice,onEmail}:{signedIn:boolean;done?:()=>void;onLinkDevice?:()=>void;onEmail?:()=>void}){
 const steps=signedIn?ALL.filter(x=>x!=='welcome'&&x!=='splash'):ALL;
 const [d,setD]=useState<Saved|null>(null),[busy,setBusy]=useState(false),[appleOk,setAppleOk]=useState(false),[edit,setEdit]=useState<GoalKey|null>(null),[page,setPage]=useState(0);
 const fade=useRef(new Animated.Value(1)).current;const {width}=useWindowDimensions();
 useEffect(()=>{void appleAvailable().then(setAppleOk)},[]);
 useEffect(()=>{void AsyncStorage.getItem(KEY).then(v=>{let x=EMPTY;try{if(v)x={...EMPTY,...JSON.parse(v)}}catch{}
  if(!steps.includes(x.step)||x.step==='welcome')x={...x,step:steps[0]};setD(x)}).catch(()=>setD(EMPTY))},[]);
 // Answers live on the phone until sign-in, so leaving the app resumes on the same screen.
 const update=(p:Partial<Saved>)=>setD(x=>{const n={...(x||EMPTY),...p};void AsyncStorage.setItem(KEY,JSON.stringify(n)).catch(()=>{});return n});
 useEffect(()=>{if(signedIn&&d?.pending)void finish(d)},[signedIn,!!d]);
 if(!d)return <View style={[s.root,{justifyContent:'center'}]}><ActivityIndicator color={C.teal}/></View>;
 const i=Math.max(0,steps.indexOf(d.step)),step=steps[i];
 const go=(n:number)=>{const to=steps[Math.max(0,Math.min(steps.length-1,n))];
  Animated.timing(fade,{toValue:0,duration:110,useNativeDriver:true}).start(()=>{update({step:to});Animated.timing(fade,{toValue:1,duration:220,easing:Easing.out(Easing.ease),useNativeDriver:true}).start()})};
 const next=()=>go(i+1);
 const toggle=(k:'feel'|'want',id:string)=>update({[k]:d[k].includes(id)?d[k].filter(x=>x!==id):[...d[k],id]});

 async function finish(x:Saved){
  setBusy(true);
  try{
   const {data:{user}}=await supabase.auth.getUser();if(!user)throw Error('Please sign in again.');
   const {data:p}=await supabase.from('profiles').select('onboarding_completed_at').eq('id',user.id).maybeSingle();
   // A returning member who already finished setup keeps their saved goals.
   if(!p?.onboarding_completed_at){
    const goals=['stress','water','social','sleep','move','mindful'];
    const {error}=await supabase.from('profiles').update({health_goals:goals,tracking_reasons:WANT.filter(o=>x.want.includes(o.id)).map(o=>o.label),habit_goals:FEEL.filter(o=>x.feel.includes(o.id)).map(o=>o.label),baseline_preferences:x.t,onboarding_version:5,onboarding_completed_at:new Date().toISOString()}).eq('id',user.id);
    if(error)throw error;
    await saveDrinkGoal('water',x.t.water*8);
    await saveHealthGoals({sleep:x.t.sleep*60,steps:x.t.steps,mindfulness:x.t.mindfulness});
    if(socialTrackSupported){try{configureSocialTrack(getSocialState()?.enabled??false,x.t.social_goal)}catch{}}
    if(x.remind)await setDailyCheckin(user.id,true,20);
   }
   if(x.health&&healthKitAvailable())void syncNativeHealth().catch(()=>{});
   await clearIntro();
   void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
   done?.();
  }catch(e:any){update({pending:false});Alert.alert('Could not save your plan',e?.message||'Please try again.')}
  finally{setBusy(false)}
 }
 async function apple(){
  setBusy(true);update({pending:true});
  try{
   // Without Sign in with Apple (Android), the plan is kept on a private device account.
   const ok=appleOk?await signInWithApple():!(await supabase.auth.signInAnonymously()).error;
   if(!ok){update({pending:false});setBusy(false)}
  }catch(e:any){update({pending:false});setBusy(false);Alert.alert('Sign in with Apple',e?.message||'Please try again.')}
 }
 async function remind(){
  const p=await Notifications.getPermissionsAsync().catch(()=>null);
  const ok=p?.granted||(await Notifications.requestPermissionsAsync().catch(()=>null))?.granted;
  update({remind:!!ok});next();
 }
 async function health(){
  if(healthKitAvailable()){setBusy(true);try{await requestHealthAccess();update({health:true})}catch{}finally{setBusy(false)}}
  next();
 }
 const appleButton=(label:'in'|'up')=>appleOk?<AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={28} style={{height:56,width:'100%',opacity:busy?.6:1}} onPress={()=>{if(!busy)void apple()}}/>
  :<TouchableOpacity accessibilityRole="button" onPress={()=>void apple()} style={s.primary}><Text style={s.primaryText}>{label==='in'?'Continue':'Save my plan'}</Text></TouchableOpacity>;
 const title=(t:string,green?:string,center?:boolean)=><Text accessibilityRole="header" style={[s.title,center&&{textAlign:'center'}]}>{t}{green?<Text style={{color:C.teal}}>{green}</Text>:null}</Text>;
 const ring=(child:React.ReactNode,size=230,bg=C.ring)=><View style={{width:size,height:size,borderRadius:size/2,backgroundColor:bg,alignItems:'center',justifyContent:'center',alignSelf:'center'}}>{child}</View>;
 const icon=require('./assets/branding/app-icon.png');

 const body=()=>{switch(step){
  case 'splash':return null;
  case 'welcome':return <View style={s.center}>
   {ring(<Image source={icon} style={{width:230,height:230,borderRadius:115}} accessibilityIgnoresInvertColors/>)}
   {title('Welcome to ','MoodPals',true)}
   <Text style={[s.sub,{textAlign:'center'}]}>Your iPhone and Apple Watch pal for calmer days.</Text>
   <View style={{flexDirection:'row',gap:10,alignSelf:'stretch',marginTop:6}}>
    {([['pulse',C.pink,'Stress'],['timer',C.lilac,'Screen Time'],['mic',C.peach,'Voice Diary']] as const).map(([n,c,l])=><View key={l} style={s.feat}><Tile icon={n} color={c} size={44} glyph={24}/><Text style={s.featText}>{l}</Text></View>)}
   </View>
  </View>;
  case 'intro':return <>
   <View style={[s.watch,{alignSelf:'center'}]}><Image source={require('./assets/onboarding/watch-choice.png')} style={{width:170,height:207,borderRadius:34}}/></View>
   {title('Made for your iPhone and Apple Watch.')}
   <Text style={s.sub}>We help you <Text style={{color:C.teal,fontWeight:'900'}}>spot stress early</Text>, <Text style={{color:'#8A63D2',fontWeight:'900'}}>scroll less</Text> and <Text style={{color:C.teal,fontWeight:'900'}}>talk out your day</Text>.</Text></>;
  case 'feel':return <>{title('Which of these sound like you?')}<View style={{gap:10}}>{FEEL.map(o=><Choice key={o.id} o={o} on={d.feel.includes(o.id)} onPress={()=>toggle('feel',o.id)}/>)}</View></>;
  case 'want':return <>{title('What would you like MoodPals to help with?')}<View style={{gap:10}}>{WANT.map(o=><Choice key={o.id} o={o} on={d.want.includes(o.id)} onPress={()=>toggle('want',o.id)}/>)}</View></>;
  case 'cheer':return <>
   <View>{ring(<SuperdotMascot id="joy" size={200}/>,260)}
    {([['leaf',C.mint,{left:10,top:16}],['water',C.sky,{right:12,top:30}],['moon',C.lilac,{left:22,bottom:30}],['mic',C.peach,{right:24,bottom:24}]] as const).map(([n,c,pos])=><View key={n} style={[{position:'absolute'},pos]}><Tile icon={n} color={c} size={44}/></View>)}</View>
   {title("You're not alone. We've got you.")}<Text style={s.sub}>Here's a quick look at how MoodPals helps.</Text></>;
  case 'helps':{const w=width-44;return <>{title('Small habits change how your day feels.')}
   <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={e=>setPage(Math.round(e.nativeEvent.contentOffset.x/w))} style={{marginHorizontal:-2}}>
    {HELPS.map(h=><View key={h.from} style={{width:w,gap:12}}>
     <View style={{flexDirection:'row',gap:10}}>
      <View style={[s.ba,{backgroundColor:h.fromBg}]}><Text style={s.baText}>{h.from}</Text><SuperdotMascot id={h.fromPal} size={120} animate={false}/></View>
      <View style={[s.ba,{backgroundColor:C.ring}]}><Text style={s.baText}>{h.to}</Text><SuperdotMascot id={h.toPal} size={120} animate={false}/></View>
     </View>
     <Text style={[s.sub,{textAlign:'center'}]}>{h.line}</Text>
    </View>)}
   </ScrollView>
   <View style={s.dots}>{HELPS.map((_,n)=><View key={n} style={[s.dot,n===page&&s.dotOn]}/>)}</View></>;}
  case 'hrv':return <>
   <View style={{alignItems:'center',marginTop:20}}><Tile icon="heart" color={C.pink} size={96} glyph={52}/></View>
   <Svg width="100%" height={70} viewBox="0 0 250 60" preserveAspectRatio="none"><Path d="M0 34 H60 L70 34 L78 10 L88 54 L96 34 H140 L150 34 L156 18 L166 50 L174 34 H250" stroke={C.teal} strokeWidth={3} fill="none" strokeLinejoin="round"/></Svg>
   {title('This is ','HRV.',true)}
   <Text style={[s.sub,{textAlign:'center'}]}>The tiny gaps between heartbeats. When they shrink, your body is under stress. Your Apple Watch measures it for you.</Text>
   <Text style={s.tiny}>MoodPals isn't a medical device and doesn't diagnose.</Text></>;
  case 'goals':return <>{title('Here are your daily goals.')}<Text style={s.sub}>Tap any to change it.</Text>
   <View style={s.grid}>
    {GOALS.map(g=><TouchableOpacity key={g.k} accessibilityRole="button" accessibilityLabel={`${g.label}, ${g.fmt(d.t[g.k])}. Change`} onPress={()=>setEdit(g.k)} style={s.goal}>
     <Tile icon={g.icon} color={g.color} size={36} glyph={20}/><Text style={s.goalLabel}>{g.label}</Text><Text style={s.goalValue}>{g.fmt(d.t[g.k])}</Text></TouchableOpacity>)}
    <View style={s.goal}><Tile icon="people" color={C.teal} size={36} glyph={20}/><Text style={s.goalLabel}>Kids screen time</Text><Text style={s.goalValue}>In Family</Text></View>
   </View></>;
  case 'remind':return <>
   <View>{ring(<View style={s.watch}><Image source={require('./assets/onboarding/watch-breathe.png')} style={{width:150,height:183,borderRadius:30}}/></View>,250)}
    <View style={s.toast}><Tile icon="notifications" color={C.teal} size={26} glyph={15}/><Text style={s.toastText}>Time for a 1-min breath</Text></View></View>
   {title('Want a nudge when stress is high?')}<Text style={s.sub}>We'll remind you to breathe, drink water and check in.</Text></>;
  case 'health':return <>
   <View>{ring(ring(<Tile icon="lock-closed" color={C.teal} size={84} glyph={40}/>,160,'#C2EBD8'),250)}
    <View style={{position:'absolute',left:30,top:20}}><Tile icon="heart" color={C.pink} size={44}/></View>
    <View style={{position:'absolute',right:36,bottom:24}}><Tile icon="moon" color={C.lilac} size={44}/></View></View>
   {title('Your health data stays yours.')}<Text style={s.sub}>MoodPals reads HRV, sleep and steps from Apple Health to show your stress. We never sell it.</Text></>;
  case 'save':return <>
   {ring(<Image source={icon} style={{width:220,height:220,borderRadius:110}}/>)}
   {title(signedIn?'Your plan is ready!':'Your plan is ready!',undefined,true)}
   {!signedIn?<Text style={[s.sub,{textAlign:'center'}]}>Sign in to save it. Use the same Apple ID anytime to get back in.</Text>:null}
   <View style={s.card}>{['Stress checks on your watch','6 daily goals',...(d.remind?['Reminders on']:[])].map(x=><View key={x} style={{flexDirection:'row',alignItems:'center',gap:8}}><Tile icon="checkmark" color={C.teal} size={22} glyph={14}/><Text style={s.cardText}>{x}</Text></View>)}</View></>;
 }};
 const g=edit?GOALS.find(x=>x.k===edit)!:null;
 const foot=()=>{
  if(busy&&step!=='health')return <View style={[s.primary,{backgroundColor:C.tealDark}]}><ActivityIndicator color="#fff"/></View>;
  switch(step){
   case 'splash':return null;
   case 'welcome':return <><TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}><Text style={s.primaryText}>Start</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={()=>void apple()} style={s.linkRow}><Text style={s.link}>Already a member? <Text style={{color:C.teal}}>{appleOk?' Sign in with Apple':'Sign in'}</Text></Text></TouchableOpacity>
    {onLinkDevice?<TouchableOpacity accessibilityRole="button" onPress={onLinkDevice} style={s.linkRow}><Text style={s.tiny}>Using a family device? <Text style={{color:C.teal,fontWeight:'900'}}>Link it</Text></Text></TouchableOpacity>:null}
    {onEmail?<TouchableOpacity accessibilityRole="button" onPress={onEmail} style={[s.linkRow,{minHeight:28}]}><Text style={s.tiny}>Signed up with email? <Text style={{color:C.teal,fontWeight:'900'}}>Sign in</Text></Text></TouchableOpacity>:null}</>;
   case 'remind':return <><TouchableOpacity accessibilityRole="button" onPress={()=>void remind()} style={s.primary}><Text style={s.primaryText}>Turn on reminders</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={()=>{update({remind:false});next()}} style={s.linkRow}><Text style={s.link}>Not now</Text></TouchableOpacity></>;
   // Apple requires the Health explainer to always lead to the permission sheet, so there is no Skip.
   case 'health':return <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void health()} style={s.primary}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.primaryText}>{healthKitAvailable()?'Connect Apple Health':'Continue'}</Text>}</TouchableOpacity>;
   case 'save':return signedIn?<TouchableOpacity accessibilityRole="button" onPress={()=>void finish(d)} style={s.primary}><Text style={s.primaryText}>Start MoodPals</Text></TouchableOpacity>:appleButton('up');
   default:return <TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}><Text style={s.primaryText}>{step==='intro'?'Learn more':step==='cheer'?'Show me':step==='goals'?'Looks good':'Continue'}</Text></TouchableOpacity>;
  }};
 return <View style={s.root}>
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none"><Defs><LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={C.bg}/><Stop offset="1" stopColor={C.deep}/></LinearGradient></Defs><Rect width="100%" height="100%" fill="url(#bg)"/></Svg>
  {step==='splash'?<Splash onDone={next}/>:<>
  {step!=='welcome'?<View style={s.top}>
   {i>0?<TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={()=>go(i-1)} style={s.back}><Ionicons name="chevron-back" size={20} color={C.ink}/></TouchableOpacity>:<View style={{width:36}}/>}
   <View style={s.bar} accessibilityLabel={`Step ${i+1} of ${steps.length}`}><View style={[s.barFill,{width:`${Math.round((i+1)/steps.length*100)}%`}]}/></View>
  </View>:null}
  <ScrollView contentContainerStyle={[s.content,step==='welcome'&&{paddingTop:70,justifyContent:'center'}]} showsVerticalScrollIndicator={false}>
   <Animated.View style={{gap:16,opacity:fade,transform:[{translateY:fade.interpolate({inputRange:[0,1],outputRange:[12,0]})}]}}>{body()}</Animated.View>
  </ScrollView>
  <View style={s.footer}>{foot()}{step==='welcome'?<Text style={s.tiny}>By continuing you agree to the Terms and Privacy Policy.</Text>:null}</View>
  </>}
  <Modal visible={!!g} transparent animationType="slide" onRequestClose={()=>setEdit(null)}>
   <TouchableOpacity activeOpacity={1} onPress={()=>setEdit(null)} style={s.backdrop}>
    {g?<TouchableOpacity activeOpacity={1} style={s.sheet}>
     <Tile icon={g.icon} color={g.color} size={56} glyph={30}/><Text style={s.sheetTitle}>{g.label}</Text>
     <View style={{flexDirection:'row',alignItems:'center',gap:24}}>
      <TouchableOpacity accessibilityLabel={'Less '+g.label} onPress={()=>{update({t:{...d.t,[g.k]:Math.max(g.min,d.t[g.k]-g.step)}});void Haptics.selectionAsync().catch(()=>{})}} style={s.stepBtn}><Ionicons name="remove" size={26} color={C.ink}/></TouchableOpacity>
      <Text style={s.sheetValue}>{g.fmt(d.t[g.k])}</Text>
      <TouchableOpacity accessibilityLabel={'More '+g.label} onPress={()=>{update({t:{...d.t,[g.k]:Math.min(g.max,d.t[g.k]+g.step)}});void Haptics.selectionAsync().catch(()=>{})}} style={s.stepBtn}><Ionicons name="add" size={26} color={C.ink}/></TouchableOpacity>
     </View>
     <TouchableOpacity accessibilityRole="button" onPress={()=>setEdit(null)} style={[s.primary,{alignSelf:'stretch'}]}><Text style={s.primaryText}>Save</Text></TouchableOpacity>
    </TouchableOpacity>:null}
   </TouchableOpacity>
  </Modal>
 </View>;
}

const shadow={shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}};
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:C.bg},
 top:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:22,paddingTop:Platform.OS==='ios'?62:32},
 back:{width:36,height:36,borderRadius:18,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',...shadow},
 bar:{flex:1,height:8,borderRadius:4,backgroundColor:C.line,overflow:'hidden'},barFill:{height:'100%',borderRadius:4,backgroundColor:C.teal},
 content:{padding:22,paddingTop:26,flexGrow:1},
 center:{alignItems:'center',gap:14},
 title:{fontFamily:F,fontSize:28,lineHeight:33,color:C.ink},
 sub:{fontSize:16,lineHeight:23,fontWeight:'600',color:C.muted},
 tiny:{fontSize:12,lineHeight:17,fontWeight:'600',color:'#8E86A6',textAlign:'center'},
 feat:{flex:1,backgroundColor:'#fff',borderRadius:20,paddingVertical:14,alignItems:'center',gap:8,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},
 featText:{fontFamily:F,fontSize:14,color:C.ink,textAlign:'center'},
 opt:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#fff',borderRadius:20,padding:10,paddingRight:14,minHeight:62,borderWidth:2,borderColor:'#fff',...shadow},
 optOn:{borderColor:C.teal,backgroundColor:C.on},
 optText:{flex:1,fontFamily:F,fontSize:16,lineHeight:20,color:C.ink},
 ba:{flex:1,borderRadius:22,padding:12,height:200,alignItems:'center',justifyContent:'space-between'},
 baText:{alignSelf:'flex-start',fontFamily:F,fontSize:15,color:C.ink},
 dots:{flexDirection:'row',gap:6,justifyContent:'center'},dot:{width:8,height:8,borderRadius:4,backgroundColor:C.line},dotOn:{width:22,backgroundColor:C.ink},
 grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:12},
 goal:{width:'48%',backgroundColor:'#fff',borderRadius:20,padding:14,gap:6,minHeight:118,...shadow},
 goalLabel:{fontFamily:F,fontSize:15,color:C.ink},goalValue:{fontFamily:F,fontSize:20,color:C.ink},
 watch:{borderRadius:42,backgroundColor:'#1D1830',padding:9,shadowColor:'#2B1E45',shadowOpacity:.22,shadowRadius:16,shadowOffset:{width:0,height:10}},
 toast:{position:'absolute',right:4,top:6,flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#fff',borderRadius:16,padding:8,paddingRight:12,...shadow},
 toastText:{fontSize:13,fontWeight:'800',color:C.ink},
 card:{backgroundColor:'#fff',borderRadius:20,padding:14,gap:10,...shadow},cardText:{fontSize:15,fontWeight:'800',color:C.ink},
 footer:{paddingHorizontal:22,paddingBottom:34,paddingTop:8,gap:8},
 primary:{backgroundColor:C.teal,borderRadius:28,minHeight:56,alignItems:'center',justifyContent:'center',shadowColor:C.tealDark,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},
 primaryText:{color:'#fff',fontFamily:F,fontSize:18},
 linkRow:{minHeight:40,justifyContent:'center'},link:{fontSize:15,fontWeight:'800',color:C.muted,textAlign:'center'},
 backdrop:{flex:1,backgroundColor:'rgba(29,24,48,.35)',justifyContent:'flex-end'},
 sheet:{backgroundColor:C.bg,borderTopLeftRadius:30,borderTopRightRadius:30,padding:24,paddingBottom:40,alignItems:'center',gap:16},
 sheetTitle:{fontFamily:F,fontSize:22,color:C.ink},sheetValue:{fontFamily:F,fontSize:30,color:C.ink,minWidth:130,textAlign:'center'},
 stepBtn:{width:56,height:56,borderRadius:28,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',...shadow},
});
