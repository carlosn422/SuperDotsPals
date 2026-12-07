import React,{useEffect,useRef,useState} from 'react';
import {View,Text,TouchableOpacity,ScrollView,StyleSheet,ActivityIndicator,Alert,Image,Modal,Animated,Easing,useWindowDimensions,Platform,Linking} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Svg,{Path,Defs,LinearGradient,Stop,Rect} from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as AppleAuthentication from 'expo-apple-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {supabase} from './supabase';
import SuperdotMascot from './SuperdotMascot';
import {appleAvailable,linkApple,signInWithApple} from './AppleAuth';
import {playClip,saveVoicePal,voicePal,type VoicePalId} from './VoiceFriend';
import {Dial,useReduceMotion} from './Onboarding';
import {DEFAULT_TARGETS,setDailyCheckin,type Targets} from './Onboarding';
import {saveDrinkGoal} from './Drinks';
import {saveHealthGoals} from './HealthDetail';
import {healthKitAvailable,requestHealthAccess,syncNativeHealth} from './HealthDataPanel';
import {configureSocialTrack,getSocialState,socialTrackSupported} from './modules/watch-link/socialTrack';
import {formatMins} from './SocialHrvInsights';
import {PLUS_MOCKUP,usePlus,type PlusPlan} from './PlusStore';
import {useIsGuest} from './Account';

// Colors from the app icon.
const C={bg:'#EAF9F1',deep:'#CFEFDF',ring:'#B5E8D0',teal:'#3AA9A1',tealDark:'#2C8A83',ink:'#2B1E45',muted:'#6E6488',line:'#CDEBDD',on:'#E3F7EE',
 mint:'#6CCBB0',lilac:'#9B8AE6',sky:'#6BB6E8',peach:'#F4A98A',pink:'#F08FA8'};
const F='Fredoka_700Bold';
type Ion=React.ComponentProps<typeof Ionicons>['name'];
type Opt={id:string;label:string;icon:Ion;color:string};
const FEEL:Opt[]=[
 {id:'stressed',label:'I often feel stressed',icon:'pulse',color:C.pink},
 {id:'scroll',label:'I scroll more than I want',icon:'phone-portrait',color:C.lilac},
 {id:'kids',label:'My children are on screens too long',icon:'people',color:C.sky},
 {id:'tired',label:'I wake up tired',icon:'bed',color:C.peach},
 {id:'bottled',label:'I keep things bottled up',icon:'cloud',color:C.mint},
];
const WANT:Opt[]=[
 {id:'stress',label:'See where my stress comes from',icon:'heart',color:C.pink},
 {id:'scroll',label:'Less doom scrolling',icon:'timer',color:C.lilac},
 {id:'kids',label:'Healthy screen time for my children',icon:'people',color:C.teal},
 {id:'diary',label:'Talk out my day (Voice Diary)',icon:'mic',color:C.peach},
 {id:'circle',label:'Support from people I love',icon:'chatbubbles',color:C.sky},
];
const HELPS:{h1:string;h2:string;sub:string;fromTag:string;from:string;fromDesc:string;fromPal:string;fromBg:string;toTag:string;to:string;toDesc:string;toPal:string;icon:Ion;color:string;title:string;line:string}[]=[
 {h1:'Less stress.',h2:'More calm.',sub:'One minute can reset your whole day.',fromTag:'Without a break',from:'Stressed',fromDesc:'It keeps building.',fromPal:'fear',fromBg:'#FFE1E8',toTag:'With MoodPals',to:'Calm again',toDesc:'One breath at a time.',toPal:'calm',icon:'heart',color:C.pink,title:'Spot stress early',line:'Your watch notices stress, and a 1‑minute breath helps you reset.'},
 {h1:'Less scrolling.',h2:'More living.',sub:'Small habits can change your entire day.',fromTag:'Without limits',from:'Doom scrolling',fromDesc:'Time slips away.',fromPal:'tired',fromBg:'#EDE5FF',toTag:'With MoodPals',to:'Time reclaimed',toDesc:"You're in control.",toPal:'joy',icon:'hourglass',color:C.lilac,title:'Set your daily limit',line:'MoodPals locks selected apps when your time is up.'},
 {h1:'Less bottling up.',h2:'More talking.',sub:'Saying it out loud really helps.',fromTag:'Keeping it in',from:'Bottled up',fromDesc:'It weighs on you.',fromPal:'anger',fromBg:'#FFEBDD',toTag:'With MoodPals',to:'Talked it out',toDesc:'Lighter already.',toPal:'calm',icon:'call',color:C.teal,title:'Call your Pal',line:'Talk it out, and your Voice Diary writes it down for you.'},
];
type Step='splash'|'welcome'|'intro'|'feel'|'want'|'cheer'|'helps'|'hrv'|'ai'|'privacy'|'goals'|'remind'|'health'|'save'|'letsgo'|'plans';
const ALL:Step[]=['splash','welcome','intro','feel','want','cheer','helps','hrv','ai','privacy','goals','remind','health','save','letsgo','plans'];
// Shown after the plan is saved, so they need a signed-in account.
const AFTER:Step[]=['letsgo','plans'];
type Saved={step:Step;feel:string[];want:string[];t:Targets;remind:boolean;health:boolean;pending?:boolean};
const KEY='moodpals-intro-v1';
// Recorded greetings in each Pal's call voice, so the demo works before sign-in and offline.
const DEMO:{pal:VoicePalId;text:string;clip:number}[]=[
 {pal:'maya',text:"Hi! I'm Maya. I'm so happy you're here. I can't wait to start chatting with you.",clip:require('./assets/voice/demo/maya.m4a')},
 {pal:'max',text:"Hey, I'm Max! Rough day or great day, I'm always here to listen.",clip:require('./assets/voice/demo/max.m4a')},
 {pal:'lily',text:"Hi, I'm Lily. Whenever you need to talk, I've got you. We'll take it one breath at a time.",clip:require('./assets/voice/demo/lily.m4a')},
];
const EMPTY:Saved={step:'splash',feel:[],want:[],t:DEFAULT_TARGETS,remind:false,health:false};
export const clearIntro=()=>AsyncStorage.removeItem(KEY).catch(()=>{});

function Tile({icon,color,size=40,glyph=22}:{icon:Ion;color:string;size?:number;glyph?:number}){
 return <View style={{width:size,height:size,borderRadius:size*.32,backgroundColor:color,alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={glyph} color="#fff"/></View>;
}
function Tag({icon,color,text,style}:{icon:Ion;color:string;text:string;style?:any}){
 return <View style={[s.tag,style]}><Tile icon={icon} color={color} size={26} glyph={15}/><Text style={s.tagText}>{text}</Text></View>;
}
function Row({icon,color,text,done}:{icon:Ion;color:string;text:string;done?:boolean}){
 return <View style={s.row}><Tile icon={icon} color={color} size={40} glyph={21}/><Text style={s.rowText}>{text}</Text>{done?<Ionicons name="checkmark-circle" size={26} color={C.teal} style={{marginRight:4}}/>:null}</View>;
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
 const steps=signedIn?ALL.filter(x=>x!=='welcome'&&x!=='splash'):ALL.filter(x=>!AFTER.includes(x));
 const [d,setD]=useState<Saved|null>(null),[busy,setBusy]=useState(false),[appleOk,setAppleOk]=useState(false),[edit,setEdit]=useState<GoalKey|null>(null),[page,setPage]=useState(0),[other,setOther]=useState(false);
 const fade=useRef(new Animated.Value(1)).current;const {width,height}=useWindowDimensions();const reduce=useReduceMotion();const prog=useRef(new Animated.Value(0)).current;
 const helpsRef=useRef<ScrollView>(null),touched=useRef(0);
 const [demo,setDemo]=useState(-1),[heard,setHeard]=useState(false),[myPal,setMyPal]=useState<VoicePalId|null>(null),demoStop=useRef(()=>{}),demoRun=useRef(0);
 const stopDemo=()=>{demoRun.current++;demoStop.current();demoStop.current=()=>{};setDemo(-1)};
 const playDemo=async(k:number,run:number)=>{if(run!==demoRun.current)return;if(k>=DEMO.length){setDemo(-1);return}setDemo(k);demoStop.current=await playClip(DEMO[k].clip,()=>{void playDemo(k+1,run)})};
 useEffect(()=>{void appleAvailable().then(setAppleOk)},[]);
 useEffect(()=>{void AsyncStorage.getItem(KEY).then(v=>{let x=EMPTY;try{if(v)x={...EMPTY,...JSON.parse(v)}}catch{}
  if(!steps.includes(x.step)||x.step==='welcome')x={...x,step:steps[0]};setD(x)}).catch(()=>setD(EMPTY))},[]);
 // Answers live on the phone until sign-in, so leaving the app resumes on the same screen.
 const update=(p:Partial<Saved>)=>setD(x=>{const n={...(x||EMPTY),...p};void AsyncStorage.setItem(KEY,JSON.stringify(n)).catch(()=>{});return n});
 useEffect(()=>{if(signedIn&&d?.pending)void finish(d)},[signedIn,!!d]);
 // Tapping a Pal replays its greeting and makes that voice the one used on Pal calls.
 const pickPal=async(k:number)=>{setHeard(true);stopDemo();const run=demoRun.current;setDemo(k);setMyPal(DEMO[k].pal);void saveVoicePal(DEMO[k].pal);demoStop.current=await playClip(DEMO[k].clip,()=>{if(run===demoRun.current)setDemo(-1)})};
 useEffect(()=>{if(d?.step!=='ai'&&demo>=0)stopDemo()},[d?.step]);
 useEffect(()=>()=>{demoRun.current++;demoStop.current()},[]);
 // Habit cards slide on their own; a swipe pauses them for a few seconds.
 useEffect(()=>{if(d?.step!=='helps')return;const t=setInterval(()=>{if(Date.now()-touched.current<5000)return;setPage(p=>{const n=(p+1)%HELPS.length;helpsRef.current?.scrollTo({x:n*(width-44),animated:true});return n})},3200);return()=>clearInterval(t)},[d?.step,width]);
 useEffect(()=>{if(!d)return;const f=(Math.max(0,steps.indexOf(d.step))+1)/steps.length;if(reduce)prog.setValue(f);else Animated.timing(prog,{toValue:f,duration:350,easing:Easing.out(Easing.ease),useNativeDriver:false}).start()},[d?.step,steps.length,reduce]);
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
   const returning=!!p?.onboarding_completed_at;
   if(!returning){
    const goals=['stress','water','social','sleep','move','mindful'];
    const {error}=await supabase.from('profiles').update({health_goals:goals,tracking_reasons:WANT.filter(o=>x.want.includes(o.id)).map(o=>o.label),habit_goals:FEEL.filter(o=>x.feel.includes(o.id)).map(o=>o.label),baseline_preferences:x.t,onboarding_version:5,onboarding_completed_at:new Date().toISOString()}).eq('id',user.id);
    if(error)throw error;
    await saveDrinkGoal('water',x.t.water*8);
    await saveHealthGoals({sleep:x.t.sleep*60,steps:x.t.steps,mindfulness:x.t.mindfulness});
    if(socialTrackSupported){try{configureSocialTrack(getSocialState()?.enabled??false,x.t.social_goal)}catch{}}
    if(x.remind)await setDailyCheckin(user.id,true,20);
   }
   if(myPal)void saveVoicePal(myPal).catch(()=>{});
   if(x.health&&healthKitAvailable())void syncNativeHealth().catch(()=>{});
   void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
   // Answers are on the account now; drop them from the device draft so the next person never sees them.
   if(returning){await clearIntro();done?.()}else{update({...EMPTY,pending:false});go(steps.indexOf('letsgo'))}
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
 // Not forced: "Maybe later" keeps the plan on a private guest account they can link to Apple later.
 async function later(){
  setBusy(true);update({pending:true});
  const {error}=await supabase.auth.signInAnonymously().catch((e:any)=>({error:e}));
  if(error){update({pending:false});setBusy(false);Alert.alert('Could not continue',error.message||'Please try again.')}
 }
 const end=async()=>{await clearIntro();done?.()};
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
 const title=(t:string,green?:string,_center?:boolean)=><Text accessibilityRole="header" lineBreakStrategyIOS="push-out" style={s.title}>{t}{green?<Text style={{color:C.teal}}>{green}</Text>:null}</Text>;
 const ring=(child:React.ReactNode,size=230,bg=C.ring)=><View style={{width:size,height:size,borderRadius:size/2,backgroundColor:bg,alignItems:'center',justifyContent:'center',alignSelf:'center'}}>{child}</View>;
 const icon=require('./assets/branding/app-icon.png');

 const body=()=>{switch(step){
  case 'splash':return null;
  case 'welcome':return <View style={s.center}>
   {ring(<Image source={icon} style={{width:230,height:230,borderRadius:115}} accessibilityIgnoresInvertColors/>)}
   {title('Welcome to ','MoodPals',true)}
   <Text lineBreakStrategyIOS="push-out" style={s.sub}>Your iPhone and Apple Watch pal for calmer days.</Text>
   <View style={{flexDirection:'row',gap:10,alignSelf:'stretch',marginTop:6}}>
    {([['pulse',C.pink,'Stress'],['timer',C.lilac,'Screen Time'],['mic',C.peach,'Voice Diary']] as const).map(([n,c,l])=><View key={l} style={s.feat}><Tile icon={n} color={c} size={44} glyph={24}/><Text style={s.featText}>{l}</Text></View>)}
   </View>
  </View>;
  case 'intro':return <>
   <View>{ring(<View style={s.watch}><Image source={require('./assets/onboarding/watch-choice.png')} style={{width:150,height:183,borderRadius:30}}/></View>,250)}
    <Tag icon="pulse" color={C.pink} text="Stress: Calm" style={{position:'absolute',left:0,top:18}}/>
    <Tag icon="phone-portrait" color={C.lilac} text="20 min left" style={{position:'absolute',right:0,bottom:22}}/></View>
   {title('Made for your iPhone\nand Apple Watch.')}
   <View style={{gap:10}}><Row icon="pulse" color={C.pink} text="Spot stress early from your watch"/><Row icon="timer" color={C.lilac} text="Set daily limits and scroll less"/><Row icon="mic" color={C.peach} text="Talk out your day with your Pal"/></View></>;
  case 'feel':return <>{title('Which of these\nsound like you?')}<View style={{gap:10}}>{FEEL.map(o=><Choice key={o.id} o={o} on={d.feel.includes(o.id)} onPress={()=>toggle('feel',o.id)}/>)}</View></>;
  case 'want':return <>{title('What should MoodPals\nhelp you with?')}<View style={{gap:10}}>{WANT.map(o=><Choice key={o.id} o={o} on={d.want.includes(o.id)} onPress={()=>toggle('want',o.id)}/>)}</View></>;
  case 'cheer':return <>
   <View>{ring(<SuperdotMascot id="joy" size={200}/>,260)}
    {([['leaf',C.mint,{left:10,top:16}],['water',C.sky,{right:12,top:30}],['moon',C.lilac,{left:22,bottom:30}],['mic',C.peach,{right:24,bottom:24}]] as const).map(([n,c,pos])=><View key={n} style={[{position:'absolute'},pos]}><Tile icon={n} color={c} size={44}/></View>)}</View>
   {title("You're not alone.\nWe've got you.")}<Text lineBreakStrategyIOS="push-out" style={s.sub}>Here's a quick look at how MoodPals helps.</Text>
   <View style={{gap:8}}><View style={s.tags}><Tag icon="pulse" color={C.pink} text="Stress checks"/><Tag icon="timer" color={C.lilac} text="Screen limits"/></View><View style={s.tags}><Tag icon="mic" color={C.peach} text="Voice Diary"/><Tag icon="people" color={C.sky} text="Family"/></View></View></>;
  case 'helps':{const w=width-44,cw=(w-12)/2,ch=Math.max(250,Math.min(400,height-520)),ms=Math.round(Math.min(cw*1.1,ch-92)),cur=HELPS[page]??HELPS[0];return <>
   <View style={{alignItems:'center',gap:6}}><Text accessibilityRole="header" style={[s.title,{textAlign:'center',fontSize:32,lineHeight:37}]}>{cur.h1}{'\n'}{cur.h2}</Text><Text lineBreakStrategyIOS="push-out" style={s.sub}>{cur.sub}</Text></View>
   <ScrollView ref={helpsRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScrollBeginDrag={()=>{touched.current=Date.now()}} onMomentumScrollEnd={e=>{touched.current=Math.max(touched.current,Date.now()-2000);setPage(Math.round(e.nativeEvent.contentOffset.x/w))}} style={{width:w,flexGrow:0}}>
    {HELPS.map((h,k)=><View key={h.from} style={{width:w,gap:14}}>
     <View style={{flexDirection:'row',gap:12}}>
      <HelpCard tag={h.fromTag} title={h.from} desc={h.fromDesc} pal={h.fromPal} bg={h.fromBg} size={ms} height={ch} delay={0} live={k===page} reduce={reduce}/>
      <HelpCard tag={h.toTag} title={h.to} desc={h.toDesc} pal={h.toPal} bg={C.ring} size={ms} height={ch} delay={140} live={k===page} reduce={reduce}/>
     </View>
     <View style={s.helpLine}><Tile icon={h.icon} color={h.color} size={48} glyph={26}/><View style={{flex:1,gap:2}}><Text style={s.helpTitle}>{h.title}</Text><Text style={s.helpText}>{h.line}</Text></View></View>
    </View>)}
   </ScrollView>
   <View style={s.dots}>{HELPS.map((_,n)=><View key={n} style={[s.dot,n===page&&s.dotOn]}/>)}</View></>;}
  case 'hrv':return <>
   <View style={{alignItems:'center'}}><Tile icon="heart" color={C.pink} size={88} glyph={48}/></View>
   <Svg width="100%" height={56} viewBox="0 0 250 60" preserveAspectRatio="none"><Path d="M0 34 H60 L70 34 L78 10 L88 54 L96 34 H140 L150 34 L156 18 L166 50 L174 34 H250" stroke={C.teal} strokeWidth={3} fill="none" strokeLinejoin="round"/></Svg>
   {title('This is your ','Mood.',true)}
   <Text lineBreakStrategyIOS="push-out" style={s.sub}>Your Pal reads it from your heart (HRV){'\n'}on your Apple Watch. Feeling different?{'\n'}Change it anytime.</Text>
   <View style={{flexDirection:'row',gap:10}}>
    <View style={[s.ba,{height:170,backgroundColor:C.ring}]}><Text style={s.baText}>Higher HRV</Text><SuperdotMascot id="calm" size={104} animate={false}/><Text style={s.baSub}>Calmer</Text></View>
    <View style={[s.ba,{height:170,backgroundColor:'#FFE1E8'}]}><Text style={s.baText}>Lower HRV</Text><SuperdotMascot id="fear" size={104} animate={false}/><Text style={s.baSub}>More stress</Text></View>
   </View>
   <View style={[s.tags,{justifyContent:'center'}]}><Tag icon="create" color={C.lilac} text="Change it anytime"/><Tag icon="people" color={C.sky} text="Your Circle sees it"/></View>
   <Text style={s.tiny}>MoodPals isn't a medical device and doesn't diagnose.</Text></>;
  case 'ai':return <>
   <View style={{gap:10,marginTop:4}}>
    {DEMO.map((m,k)=>{const p=voicePal(m.pal),on=demo===k,mine=myPal===m.pal;return <TouchableOpacity key={m.pal} accessibilityRole="button" accessibilityLabel={`${p.name}'s voice${mine?', your Pal':''}. Play and choose`} onPress={()=>void pickPal(k)} style={{flexDirection:'row',alignItems:'flex-end',gap:8,opacity:demo<0||on||k<demo?1:.45}}>
     <Image source={p.photo} style={[s.demoFace,on&&{borderColor:C.teal}]}/>
     <View style={[s.bubble,{flex:1},on&&{borderWidth:2,borderColor:C.teal}]}><Text style={s.demoName}>{p.name}{on?'  ·  speaking':mine?'  ·  your Pal':''}</Text><Text style={s.bubbleText}>{m.text}</Text></View>
     {mine?<Ionicons name="checkmark-circle" size={22} color={C.teal} style={{position:'absolute',right:-4,top:-6}}/>:null}
    </TouchableOpacity>})}
    <Text style={[s.tiny,{marginTop:-2}]}>Tap a Pal to pick the voice you like.</Text>
    <Nudge on={!heard} reduce={reduce}><TouchableOpacity accessibilityRole="button" accessibilityLabel={demo>=0?'Stop the Pal voices':'Hear the Pal voices'} onPress={()=>{setHeard(true);if(demo>=0)stopDemo();else{const run=++demoRun.current;void playDemo(0,run)}}} style={s.demoBtn}>
     <Tile icon={demo>=0?'stop':'play'} color={C.teal} size={34} glyph={18}/><Text style={s.demoBtnText}>{demo>=0?'Stop':'Hear your Pals'}</Text>
    </TouchableOpacity></Nudge>
   </View>
   {title('Talk to your ','Pal.')}
   <Text lineBreakStrategyIOS="push-out" style={s.sub}>Chat or call your Pal to understand your stress and talk out your day. It looks at your recent moods and health trends to give kind tips.</Text>
   <View style={s.tags}><Tag icon="chatbubbles" color={C.sky} text="Chat"/><Tag icon="call" color={C.mint} text="Voice calls"/><Tag icon="book" color={C.peach} text="Voice Diary"/></View></>;
  case 'privacy':return <>
   <View style={{height:190,alignItems:'center',justifyContent:'center'}}>{ring(<Tile icon="shield-checkmark" color={C.teal} size={84} glyph={44}/>,170)}
    <View style={{position:'absolute',left:44,top:18}}><Tile icon="heart" color={C.pink} size={50} glyph={26}/></View>
    <View style={{position:'absolute',right:44,bottom:14}}><Tile icon="cloud" color={C.sky} size={50} glyph={26}/></View></View>
   {title('Privacy ','first.')}
   <View style={{gap:10}}>
    <Row icon="lock-closed" color={C.teal} text="Your data is private to your account. We never sell it."/>
    <Row icon="sparkles" color={C.lilac} text="Your Pal only reads your moods and trends when you chat or call."/>
    <Row icon="heart" color={C.pink} text="Apple Health is only read with your OK."/>
    <Row icon="trash" color={C.peach} text="Delete your account and data anytime in Settings."/>
   </View>
   <Text style={[s.tiny,{textDecorationLine:'underline'}]} onPress={()=>void Linking.openURL('https://moodpals.com/privacy')}>Read our Privacy Policy</Text></>;
  case 'goals':return <>{title('Here are your\ndaily goals.')}<Text lineBreakStrategyIOS="push-out" style={s.sub}>We picked these from your answers.{'\n'}Tap any to change it.</Text>
   <View style={s.grid}>
    {GOALS.map(g=><TouchableOpacity key={g.k} accessibilityRole="button" accessibilityLabel={`${g.label}, ${g.fmt(d.t[g.k])}. Change`} onPress={()=>setEdit(g.k)} style={s.goal}>
     <Tile icon={g.icon} color={g.color} size={44} glyph={24}/><View style={{flex:1}}/><Text style={s.goalLabel}>{g.label}</Text><View style={s.goalRow}><Text style={s.goalValue}>{g.fmt(d.t[g.k])}</Text><Ionicons name="chevron-forward" size={18} color={C.teal}/></View></TouchableOpacity>)}
    <View style={s.goal}><Tile icon="people" color={C.teal} size={44} glyph={24}/><View style={{flex:1}}/><Text style={s.goalLabel}>Children's screen time</Text><Text style={[s.goalValue,{fontSize:16}]}>Set in Family</Text></View>
   </View></>;
  case 'remind':return <>
   <View>{ring(<View style={s.watch}><Image source={require('./assets/onboarding/watch-breathe.png')} style={{width:150,height:183,borderRadius:30}}/></View>,250)}
    <View style={s.toast}><Tile icon="notifications" color={C.teal} size={26} glyph={15}/><Text style={s.toastText}>Time for a 1-min breath</Text></View>
    <Tag icon="water" color={C.sky} text="Drink some water" style={{position:'absolute',left:0,bottom:20}}/></View>
   {title('Want a nudge when\nstress is high?')}<Text lineBreakStrategyIOS="push-out" style={s.sub}>We'll remind you to breathe,{'\n'}drink water and check in.</Text>
   <View style={s.tags}><Tag icon="leaf" color={C.mint} text="Breathe"/><Tag icon="water" color={C.sky} text="Water"/><Tag icon="happy" color={C.peach} text="Check-in"/></View></>;
  case 'health':return <>
   <View>{ring(ring(<Tile icon="fitness" color={C.teal} size={84} glyph={40}/>,160,'#C2EBD8'),250)}
    <View style={{position:'absolute',left:30,top:20}}><Tile icon="heart" color={C.pink} size={44}/></View>
    <View style={{position:'absolute',right:36,bottom:24}}><Tile icon="moon" color={C.lilac} size={44}/></View></View>
   {title('Connect\n','Apple Health.')}<Text lineBreakStrategyIOS="push-out" style={s.sub}>MoodPals reads these from Apple Health{'\n'}to show your stress. You choose what{'\n'}to share on the next screen.</Text>
   <View style={{gap:8}}><View style={s.tags}><Tag icon="pulse" color={C.pink} text="HRV"/><Tag icon="heart" color={C.pink} text="Heart rate"/></View><View style={s.tags}><Tag icon="moon" color={C.lilac} text="Sleep"/><Tag icon="walk" color={C.peach} text="Steps"/></View></View></>;
  case 'letsgo':return <LetsGo/>;
  case 'plans':return null;
  case 'save':return <>
   {ring(<Image source={icon} style={{width:220,height:220,borderRadius:110}}/>)}
   {title(signedIn?'Your plan is ready!':'Your plan is ready!',undefined,true)}
   {!signedIn?<Text lineBreakStrategyIOS="push-out" style={s.sub}>Sign in with Apple to keep it on all your devices, or start now and sign in later.</Text>:null}
   <View style={{gap:10}}>{([['watch',C.pink,'Stress checks on your watch'],['flag',C.peach,'6 daily goals'],...(d.remind?[['notifications',C.lilac,'Reminders on']]:[])] as [Ion,string,string][]).map(([n,c,t])=><Row key={t} icon={n} color={c} text={t} done/>)}</View></>;
 }};
 const g=edit?GOALS.find(x=>x.k===edit)!:null;
 const foot=()=>{
  if(busy&&step!=='health')return <View style={[s.primary,{backgroundColor:C.tealDark}]}><ActivityIndicator color="#fff"/></View>;
  switch(step){
   case 'splash':return null;
   case 'welcome':return <><TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}><Text style={s.primaryText}>Start</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={()=>void apple()} style={s.linkRow}><Text style={s.link}>Already a member? <Text style={{color:C.teal}}>{appleOk?' Sign in with Apple':'Sign in'}</Text></Text></TouchableOpacity>
    {onLinkDevice||onEmail?<TouchableOpacity accessibilityRole="button" onPress={()=>setOther(true)} hitSlop={8} style={[s.alt,{alignSelf:'center',minHeight:30}]}><Text style={s.altText}>Other ways to sign in</Text><Ionicons name="chevron-up" size={14} color={C.teal}/></TouchableOpacity>:null}</>;
   case 'remind':return <><TouchableOpacity accessibilityRole="button" onPress={()=>void remind()} style={s.primary}><Text style={s.primaryText}>Turn on reminders</Text></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" onPress={()=>{update({remind:false});next()}} style={s.linkRow}><Text style={s.link}>Not now</Text></TouchableOpacity></>;
   // Apple requires the Health explainer to always lead to the permission sheet, so there is no Skip.
   case 'health':return <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void health()} style={s.primary}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.primaryText}>{healthKitAvailable()?'Connect Apple Health':'Continue'}</Text>}</TouchableOpacity>;
   case 'save':return signedIn?<TouchableOpacity accessibilityRole="button" onPress={()=>void finish(d)} style={s.primary}><Text style={s.primaryText}>Save my plan</Text></TouchableOpacity>:<>{appleButton('up')}{appleOk?<TouchableOpacity accessibilityRole="button" onPress={()=>void later()} style={s.linkRow}><Text style={s.link}>Maybe later</Text></TouchableOpacity>:null}</>;
   case 'helps':return <PressButton label="Continue" onPress={next}/>;
   case 'letsgo':return <Pulse><TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}><Text style={s.primaryText}>Let's Go</Text></TouchableOpacity></Pulse>;
   case 'plans':return null;
   default:return <TouchableOpacity accessibilityRole="button" onPress={next} style={s.primary}><Text style={s.primaryText}>{step==='intro'?'Learn more':step==='cheer'?'Show me':step==='goals'?'Looks good':'Continue'}</Text></TouchableOpacity>;
  }};
 return <View style={s.root}>
  <Svg style={StyleSheet.absoluteFill} pointerEvents="none"><Defs><LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#F7FCF9"/><Stop offset="1" stopColor="#DDF3E7"/></LinearGradient></Defs><Rect width="100%" height="100%" fill="url(#bg)"/></Svg>
  {step==='splash'?<Splash onDone={next}/>:step==='plans'?(signedIn?<Plans onClose={()=>void end()}/>:null):<>
  {step!=='welcome'&&step!=='letsgo'?<View style={s.top}>
   {i>0?<TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={()=>go(i-1)} style={s.back}><Ionicons name="chevron-back" size={20} color={C.ink}/></TouchableOpacity>:<View style={{width:36}}/>}
   <View style={s.bar} accessibilityLabel={`Step ${i+1} of ${steps.length}`}><Animated.View style={[s.barFill,{width:prog.interpolate({inputRange:[0,1],outputRange:['0%','100%']})}]}/></View>
  </View>:null}
  <ScrollView contentContainerStyle={[s.content,step==='welcome'&&{paddingTop:70,justifyContent:'center'},step==='letsgo'&&{justifyContent:'center'}]} showsVerticalScrollIndicator={false}>
   <Animated.View style={{gap:16,opacity:fade,transform:[{translateY:fade.interpolate({inputRange:[0,1],outputRange:[12,0]})}]}}>{body()}</Animated.View>
  </ScrollView>
  <View style={s.footer}>{foot()}{step==='welcome'?<Text style={s.terms}>By continuing you agree to the Terms and Privacy Policy.</Text>:null}</View>
  </>}
  <Modal visible={other} transparent animationType="slide" onRequestClose={()=>setOther(false)}>
   <TouchableOpacity activeOpacity={1} onPress={()=>setOther(false)} style={s.backdrop}>
    <SwipeSheet onClose={()=>setOther(false)}><TouchableOpacity activeOpacity={1} style={[s.sheet,{alignItems:'stretch',gap:12}]}>
     <Text style={[s.sheetTitle,{textAlign:'center'}]}>Other ways to sign in</Text>
     {([['people',C.lilac,'Family device','Link a child\'s iPad or iPhone',onLinkDevice],['mail',C.sky,'Email','For members who signed up with email',onEmail]] as const).map(([n,c,t,sub,fn])=>fn?
      <TouchableOpacity key={t} accessibilityRole="button" onPress={()=>{setOther(false);fn()}} style={s.otherRow}>
       <Tile icon={n} color={c} size={44} glyph={22}/><View style={{flex:1}}><Text style={s.otherTitle}>{t}</Text><Text style={s.otherSub}>{sub}</Text></View><Ionicons name="chevron-forward" size={18} color={C.muted}/>
      </TouchableOpacity>:null)}
     <TouchableOpacity accessibilityRole="button" onPress={()=>setOther(false)} style={s.linkRow}><Text style={s.link}>Cancel</Text></TouchableOpacity>
    </TouchableOpacity></SwipeSheet>
   </TouchableOpacity>
  </Modal>
  <Modal visible={!!g} transparent animationType="slide" onRequestClose={()=>setEdit(null)}>
   <TouchableOpacity activeOpacity={1} onPress={()=>setEdit(null)} style={s.backdrop}>
    <SwipeSheet onClose={()=>setEdit(null)}>{g?<TouchableOpacity activeOpacity={1} style={s.sheet}>
     <Text style={s.sheetTitle}>{g.label}</Text>
     <Dial value={d.t[g.k]} min={g.min} max={g.max} step={g.step} color={g.color} label={g.label+' goal'} format={g.fmt} onChange={v=>update({t:{...d.t,[g.k]:v}})} onDrag={()=>{}}>
      <Tile icon={g.icon} color={g.color} size={72} glyph={40}/>
     </Dial>
     <TouchableOpacity accessibilityRole="button" onPress={()=>setEdit(null)} style={[s.primary,{alignSelf:'stretch'}]}><Text style={s.primaryText}>Save</Text></TouchableOpacity>
    </TouchableOpacity>:null}</SwipeSheet>
   </TouchableOpacity>
  </Modal>
 </View>;
}

function HelpCard({tag,title,desc,pal,bg,size,height,delay,live,reduce}:{tag:string;title:string;desc:string;pal:string;bg:string;size:number;height:number;delay:number;live:boolean;reduce:boolean}){
 const v=useRef(new Animated.Value(reduce?1:0)).current;
 useEffect(()=>{if(reduce){v.setValue(1);return}Animated.timing(v,{toValue:1,duration:420,delay,easing:Easing.out(Easing.cubic),useNativeDriver:true}).start()},[]);
 return <Animated.View style={[s.helpCard,{height,backgroundColor:bg,opacity:v,transform:[{translateY:v.interpolate({inputRange:[0,1],outputRange:[18,0]})}]}]}>
  <Text style={s.helpTag}>{tag.toUpperCase()}</Text>
  <View style={{flex:1,alignItems:'center',justifyContent:'center'}}><SuperdotMascot id={pal} size={size} animate={live&&!reduce}/></View>
  <Text style={s.helpCardTitle}>{title}</Text><Text style={s.helpCardDesc}>{desc}</Text>
 </Animated.View>;
}
function PressButton({label,onPress}:{label:string;onPress:()=>void}){
 const v=useRef(new Animated.Value(1)).current;
 const to=(n:number)=>Animated.spring(v,{toValue:n,speed:40,bounciness:6,useNativeDriver:true}).start();
 return <Animated.View style={{transform:[{scale:v}]}}><TouchableOpacity accessibilityRole="button" activeOpacity={.9} onPressIn={()=>to(.96)} onPressOut={()=>to(1)} onPress={()=>{void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});onPress()}} style={s.primary}><Text style={s.primaryText}>{label}</Text></TouchableOpacity></Animated.View>;
}
// The button gently grows and shrinks until it's used.
function Nudge({on,reduce,children}:{on:boolean;reduce:boolean;children:React.ReactNode}){
 const v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(!on||reduce){v.setValue(0);return}const a=Animated.loop(Animated.sequence([Animated.timing(v,{toValue:1,duration:650,easing:Easing.inOut(Easing.ease),useNativeDriver:true}),Animated.timing(v,{toValue:0,duration:650,easing:Easing.inOut(Easing.ease),useNativeDriver:true})]));a.start();return()=>a.stop()},[on,reduce]);
 return <Animated.View style={{alignSelf:'center',transform:[{scale:v.interpolate({inputRange:[0,1],outputRange:[1,1.07]})}]}}>{children}</Animated.View>;
}
function Pulse({children}:{children:React.ReactNode}){
 const v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.loop(Animated.sequence([Animated.timing(v,{toValue:1,duration:700,easing:Easing.inOut(Easing.ease),useNativeDriver:true}),Animated.timing(v,{toValue:0,duration:700,easing:Easing.inOut(Easing.ease),useNativeDriver:true})]));a.start();return()=>a.stop()},[]);
 return <Animated.View style={{transform:[{scale:v.interpolate({inputRange:[0,1],outputRange:[1,1.04]})}]}}>{children}</Animated.View>;
}
const BITS=[C.pink,C.lilac,C.sky,C.peach,C.mint,'#F7C948'];
function LetsGo(){
 const {width}=useWindowDimensions();
 const rain=useRef(new Animated.Value(0)).current,hop=useRef(new Animated.Value(0)).current;
 // One looping clock, offset per piece, so the confetti falls continuously.
 const fall=useRef(Array.from({length:16},(_,k)=>Animated.modulo(Animated.add(rain,k/16),1))).current;
 useEffect(()=>{
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});
  const a=Animated.parallel([Animated.loop(Animated.sequence([Animated.timing(hop,{toValue:1,duration:420,easing:Easing.out(Easing.quad),useNativeDriver:true}),Animated.timing(hop,{toValue:0,duration:420,easing:Easing.in(Easing.quad),useNativeDriver:true})])),
   Animated.loop(Animated.timing(rain,{toValue:1,duration:3200,easing:Easing.linear,useNativeDriver:true}))]);
  a.start();return()=>a.stop();
 },[]);
 return <View style={{alignItems:'center',gap:18}}>
  <View style={{width:270,height:270,borderRadius:135,backgroundColor:C.ring,alignItems:'center',justifyContent:'center'}}>
   <Animated.View style={{transform:[{translateY:hop.interpolate({inputRange:[0,1],outputRange:[0,-22]})}]}}><SuperdotMascot id="joy" size={210}/></Animated.View>
  </View>
  <Text accessibilityRole="header" style={[s.title,{textAlign:'center'}]}>You're all set!</Text>
  <Text lineBreakStrategyIOS="push-out" style={s.sub}>Let's feel calmer, scroll less and enjoy more balanced days, one small step at a time.</Text>
  <View pointerEvents="none" style={[StyleSheet.absoluteFill,{top:-40,height:420,overflow:'visible'}]}>
   {fall.map((f,k)=><Animated.View key={k} style={{position:'absolute',left:(k*53)%(width-60),width:12,height:k%2?12:18,borderRadius:3,backgroundColor:BITS[k%BITS.length],
    opacity:f.interpolate({inputRange:[0,.05,.8,1],outputRange:[0,1,1,0]}),transform:[{translateY:f.interpolate({inputRange:[0,1],outputRange:[-20,400]})},{rotate:f.interpolate({inputRange:[0,1],outputRange:['0deg',(k%2?'-':'')+'300deg']})}]}}/>)}
  </View>
 </View>;
}
const PERKS:{icon:Ion;color:string;text:string}[]=[
 {icon:'call',color:C.mint,text:'Talk time with your Pal every month'},
 {icon:'timer',color:C.lilac,text:'Screen Time limits for you and your children'},
 {icon:'stats-chart',color:C.sky,text:'30-day trends and insights'},
 {icon:'watch',color:C.peach,text:'Up to 4 family watches'},
 {icon:'sparkles',color:C.pink,text:'Up to 100 AI reflections each month'},
];
// The plans after onboarding and in the app; the X (top left) closes on the free plan.
export function Plans({onClose,top=Platform.OS==='ios'?60:30}:{onClose:()=>void;top?:number}){
 const {prices,purchase,restore,isPlus,plansLoaded,available}=usePlus();
 const guest=useIsGuest();
 const [plan,setPlan]=useState<PlusPlan>('annual'),[busy,setBusy]=useState(false);
 const plans=(['annual','monthly','weekly'] as PlusPlan[]).filter(p=>PLUS_MOCKUP||!plansLoaded||available.includes(p));
 // Only the yearly plan has a free trial.
 const trialOf=(p:PlusPlan)=>prices[p].trialDays??(PLUS_MOCKUP&&p==='annual'?7:undefined);
 const x=prices[plan],trial=trialOf(plan);
 async function buy(){
  setBusy(true);
  try{
   // Purchases belong to a real account, so guests link Apple first (same user, nothing lost).
   if(guest&&await appleAvailable()&&await linkApple()!=='linked')return;
   if(await purchase(plan))onClose();
  }catch(e:any){Alert.alert('Sign in with Apple',e?.message||'Please try again.')}
  finally{setBusy(false)}
 }
 return <View style={{flex:1}}>
  <ScrollView contentContainerStyle={{paddingTop:top,paddingBottom:20,gap:16}} showsVerticalScrollIndicator={false}>
   <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={onClose} style={[s.back,{marginLeft:22}]}><Ionicons name="close" size={20} color={C.ink}/></TouchableOpacity>
   <View style={{alignItems:'center',gap:8,paddingHorizontal:22}}>
    {ringView(<SuperdotMascot id="joy" size={150}/>,180)}
   </View>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={176} decelerationRate="fast" contentContainerStyle={{paddingHorizontal:22,gap:12,paddingTop:12,paddingBottom:8}}>
    {plans.map(p=>{const q=prices[p],on=plan===p;return <TouchableOpacity key={p} accessibilityRole="radio" accessibilityState={{checked:on}} accessibilityLabel={`${q.label}, ${q.price} per ${q.period}`} onPress={()=>setPlan(p)} style={[s.planCard,on&&s.planOn]}>
     {p==='annual'||p==='weekly'?<View style={s.popular}><Text style={s.popularText}>{p==='annual'?'Most Popular':'No Commitment'}</Text></View>:null}
     <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={s.planLabel}>{q.label}</Text><Ionicons name={on?'checkmark-circle':'ellipse-outline'} size={22} color={on?C.teal:'#BFD9CC'}/></View>
     <Text style={s.planSub}>{p==='weekly'?'Pay as you go':trialOf(p)?`${trialOf(p)} days free trial${q.perMonth?`, only ${q.perMonth}/month`:''}`:`per ${q.period}`}</Text><View style={{marginTop:'auto'}}><Text style={s.planPrice}>{q.price}</Text>{q.perDay?<Text style={s.planDay}>{q.perDay}/day</Text>:null}</View>
    </TouchableOpacity>})}
   </ScrollView>
   <View style={{gap:10,paddingHorizontal:22}}>{PERKS.map(b=><Row key={b.text} icon={b.icon} color={b.color} text={b.text}/>)}</View>
  </ScrollView>
  <View style={s.footer}>
   <TouchableOpacity accessibilityRole="button" disabled={busy||isPlus} onPress={()=>void buy()} style={[s.primary,(busy||isPlus)&&{opacity:.6}]}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.primaryText}>{isPlus?'You have Plus':trial?'Free Trial':'Upgrade Now'}</Text>}</TouchableOpacity>
   <Text style={s.terms}>{trial?`${trial} days free trial, then ${x.price}/${x.period}, cancel anytime`:'Cancel anytime'}</Text>
   <View style={{flexDirection:'row',justifyContent:'center',gap:18}}>
    <Text style={s.tinyLink} onPress={()=>{setBusy(true);void restore().then(ok=>{setBusy(false);if(ok)onClose();else Alert.alert('Nothing to restore','We couldn\'t find a MoodPals Plus subscription for this Apple Account.')})}}>Restore</Text>
    <Text style={s.tinyLink} onPress={()=>void Linking.openURL('https://moodpals.com/terms')}>Terms</Text>
    <Text style={s.tinyLink} onPress={()=>void Linking.openURL('https://moodpals.com/privacy')}>Privacy</Text>
   </View>
  </View>
 </View>;
}
const ringView=(child:React.ReactNode,size:number)=><View style={{width:size,height:size,borderRadius:size/2,backgroundColor:C.ring,alignItems:'center',justifyContent:'center'}}>{child}</View>;

const shadow={shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}};
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:'#F7FCF9'},
 top:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:22,paddingTop:Platform.OS==='ios'?62:32},
 back:{width:36,height:36,borderRadius:18,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',...shadow},
 bar:{flex:1,height:8,borderRadius:4,backgroundColor:C.line,overflow:'hidden'},barFill:{height:'100%',borderRadius:4,backgroundColor:C.teal},
 content:{padding:22,paddingTop:26,flexGrow:1},
 center:{alignItems:'center',gap:14},
 title:{fontFamily:F,fontSize:28,lineHeight:33,color:C.ink,textAlign:'center'},
 sub:{fontSize:16,lineHeight:23,fontWeight:'600',color:C.muted,textAlign:'center'},
 altRow:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10,minHeight:30},alt:{flexDirection:'row',alignItems:'center',gap:5},altText:{fontSize:13,fontWeight:'800',color:C.teal},sep:{color:'#B8B1CC',fontSize:14,fontWeight:'900'},
 terms:{fontSize:11,lineHeight:15,fontWeight:'600',color:'#A39DB8',textAlign:'center'},
 otherRow:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#fff',borderRadius:20,padding:12},otherTitle:{fontSize:16,fontWeight:'800',color:C.ink},otherSub:{fontSize:12,fontWeight:'600',color:C.muted,marginTop:2},
 tag:{flexDirection:'row',alignItems:'center',gap:7,backgroundColor:'#fff',borderRadius:16,padding:6,paddingRight:12,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:3}},tagText:{fontSize:13,fontWeight:'800',color:C.ink},
 tags:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:8},
 row:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#fff',borderRadius:18,padding:10,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:3}},rowText:{flex:1,fontSize:15,lineHeight:20,fontWeight:'700',color:C.ink},
 bubble:{backgroundColor:'#fff',borderRadius:20,borderBottomLeftRadius:6,padding:12,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:3}},bubbleText:{fontSize:15,lineHeight:21,fontWeight:'600',color:C.ink},
 bubbleMe:{alignSelf:'flex-end',backgroundColor:C.teal,borderBottomLeftRadius:20,borderBottomRightRadius:6,maxWidth:'80%'},bubbleMeText:{fontSize:15,fontWeight:'700',color:'#fff'},
 baSub:{fontSize:13,fontWeight:'800',color:C.muted},goalRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 planCard:{width:164,backgroundColor:'#fff',borderRadius:22,padding:14,gap:4,borderWidth:2,borderColor:'#fff',shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},planOn:{borderColor:C.teal,backgroundColor:C.on,shadowColor:'#9ED8C9'},
 popular:{position:'absolute',top:-11,left:12,backgroundColor:C.teal,borderRadius:10,paddingHorizontal:8,paddingVertical:3},popularText:{color:'#fff',fontSize:11,fontWeight:'900'},
 planLabel:{fontFamily:F,fontSize:17,color:C.ink}, planDay:{fontSize:13,fontWeight:'700',color:C.muted,marginTop:-2},planPrice:{fontFamily:F,fontSize:26,color:C.ink,marginTop:6},planSub:{fontSize:12,fontWeight:'700',color:C.muted},
 tinyLink:{fontSize:12,fontWeight:'800',color:C.teal},
 demoFace:{width:40,height:40,borderRadius:20,borderWidth:2,borderColor:'#fff'},demoName:{fontSize:12,fontWeight:'900',color:C.teal,marginBottom:2},
 demoBtn:{flexDirection:'row',alignItems:'center',gap:10,alignSelf:'center',backgroundColor:'#fff',borderRadius:22,padding:6,paddingRight:18,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:3}},demoBtnText:{fontSize:15,fontWeight:'900',color:C.ink},
 tiny:{fontSize:12,lineHeight:17,fontWeight:'600',color:'#8E86A6',textAlign:'center'},
 feat:{flex:1,backgroundColor:'#fff',borderRadius:20,paddingVertical:14,alignItems:'center',gap:8,shadowColor:C.line,shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},
 featText:{fontFamily:F,fontSize:14,color:C.ink,textAlign:'center'},
 opt:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#fff',borderRadius:20,padding:10,paddingRight:14,minHeight:62,borderWidth:2,borderColor:'#fff',...shadow},
 optOn:{borderColor:C.teal,backgroundColor:C.on},
 optText:{flex:1,fontFamily:F,fontSize:16,lineHeight:20,color:C.ink},
 helpLine:{flexDirection:'row',alignItems:'center',gap:14,backgroundColor:'#fff',borderRadius:22,padding:16},
 helpText:{fontSize:14,lineHeight:19,fontWeight:'600',color:C.muted},helpTitle:{fontSize:16,fontWeight:'800',color:C.ink},
 helpCard:{flex:1,borderRadius:24,paddingVertical:14,paddingHorizontal:10,alignItems:'center'},helpTag:{fontSize:11,fontWeight:'800',letterSpacing:.8,color:'rgba(43,30,69,.55)'},helpCardTitle:{fontSize:16,fontWeight:'800',color:C.ink,textAlign:'center'},helpCardDesc:{fontSize:13,fontWeight:'600',color:C.muted,textAlign:'center',marginTop:2},
 ba:{flex:1,borderRadius:22,padding:12,height:200,alignItems:'center',justifyContent:'space-between'},
 baText:{alignSelf:'flex-start',fontFamily:F,fontSize:15,color:C.ink},
 dots:{flexDirection:'row',gap:6,justifyContent:'center'},dot:{width:8,height:8,borderRadius:4,backgroundColor:C.line},dotOn:{width:22,backgroundColor:C.ink},
 grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:12},
 goal:{width:'48%',backgroundColor:'#fff',borderRadius:22,padding:14,gap:4,minHeight:150,...shadow},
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
