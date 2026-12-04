import React,{useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,Alert,AppState,Image,Modal,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import {supabase} from './supabase';
import {signOutAndUnregister} from './PushRegistration';
import type {User} from '@supabase/supabase-js';
import {appleAvailable,appleCredential,hasApple,linkApple} from './AppleAuth';
import {openManageSubscriptions} from './PlusPaywall';
import {usePlus} from './PlusStore';
import {APP_THEME as T,CARD_EDGE} from './MoodMascot';

const CALM=require('./assets/mascot-animations/disgust/preview400/frame_000.png');

// Guests are Supabase anonymous users; creating an account links an email/password to the same user id, so their data and entitlements stay put.
export function useIsGuest(){
 const [guest,setGuest]=useState(false);
 useEffect(()=>{
  supabase.auth.getSession().then(({data})=>setGuest(!!data.session?.user.is_anonymous)).catch(()=>{});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>setGuest(!!s?.user.is_anonymous));
  return()=>subscription.unsubscribe();
 },[]);
 return guest;
}

// "Signed in as" card at the top of Settings: name, email, how they sign in, and their plan.
export function AccountSummary({accent,onPlus}:{accent:string;onPlus:()=>void}){
 const {isPlus}=usePlus();
 const [info,setInfo]=useState<{name:string;email:string;apple:boolean}|null>(null);
 useEffect(()=>{
  let alive=true;
  const load=async()=>{
   const {data:{user}}=await supabase.auth.getUser();
   if(!user||user.is_anonymous){if(alive)setInfo(null);return;}
   const {data}=await supabase.from('profiles').select('display_name').eq('id',user.id).maybeSingle();
   const meta=user.user_metadata||{};
   if(alive)setInfo({name:data?.display_name||meta.full_name||meta.name||'',email:user.email||'',apple:hasApple(user.identities)});
  };
  void load().catch(()=>{});
  const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{void load().catch(()=>{})});
  return()=>{alive=false;subscription.unsubscribe()};
 },[]);
 if(!info)return null;
 const title=info.name||info.email||'Your account';
 return <View accessible accessibilityLabel={'Signed in as '+title+(info.name&&info.email?', '+info.email:'')+', '+(isPlus?'Plus':'Free')+' plan'} style={a.card}>
  <View style={[a.avatar,{backgroundColor:accent+'22'}]}><Text style={[a.initial,{color:accent}]}>{(title.trim()[0]||'?').toUpperCase()}</Text></View>
  <View style={{flex:1,gap:2}}>
   <Text style={a.label}>Signed in as</Text>
   <Text numberOfLines={1} style={a.name}>{title}</Text>
   {info.name&&info.email?<Text numberOfLines={1} style={a.email}>{info.email}</Text>:null}
   <View style={{flexDirection:'row',alignItems:'center',gap:5,marginTop:2}}>
    <Ionicons name={info.apple?'logo-apple':'mail-outline'} size={12} color={T.muted}/>
    <Text style={a.method}>{info.apple?'Sign in with Apple':'Email and password'}</Text>
   </View>
  </View>
  <TouchableOpacity onPress={onPlus} accessibilityRole="button" accessibilityLabel={(isPlus?'Plus':'Free')+' plan. View plans'} hitSlop={8} style={[a.plan,isPlus?{backgroundColor:'#F1ECFF'}:{backgroundColor:'#F0F2F1'}]}>
   {isPlus?<Ionicons name="sparkles" size={12} color="#7B5CE6"/>:null}
   <Text style={[a.planText,{color:isPlus?'#7B5CE6':T.muted}]}>{isPlus?'Plus':'Free'}</Text>
  </TouchableOpacity>
 </View>;
}
const a=StyleSheet.create({
 card:{backgroundColor:'#fff',borderRadius:23,padding:16,flexDirection:'row',alignItems:'center',gap:13,borderWidth:2,borderColor:'#E9EEF0',shadowColor:'#DCE6E0',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},
 avatar:{width:46,height:46,borderRadius:23,alignItems:'center',justifyContent:'center'},
 initial:{fontSize:20,fontWeight:'900'},
 label:{fontSize:11,fontWeight:'700',color:T.muted},
 name:{fontSize:16,fontWeight:'900',color:T.ink},
 email:{fontSize:13,color:T.muted},
 method:{fontSize:11,color:T.muted,fontWeight:'600'},
 plan:{flexDirection:'row',alignItems:'center',gap:4,borderRadius:14,paddingHorizontal:11,paddingVertical:6},
 planText:{fontSize:13,fontWeight:'900'},
});

const DELETED_ITEMS=['Your MoodPals profile','Your linked family profiles and their family watches','Your mood history','Your stored health and wellness data','Your Circle memberships and group assignments','Your emoji reactions and notifications','Your linked Apple Watch connections','Your account preferences and other personal information'];

export function DeleteAccountScreen({accent,onBack}:{accent:string;onBack:()=>void}){
 const {isPlus}=usePlus();
 const [user,setUser]=useState<User|null>(null),[password,setPassword]=useState(''),[typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{void supabase.auth.getUser().then(({data})=>setUser(data.user))},[]);
 const guest=!!user?.is_anonymous,withPassword=!!user?.identities?.some(i=>i.provider==='email'),withApple=hasApple(user?.identities);
 const ready=!busy&&!!user&&(guest||(typed==='DELETE'&&((withPassword&&password.length>0)||withApple)));
 async function remove(){
  if(!ready||!user)return;
  setBusy(true);setError('');
  try{
   // Sign in again right before deleting; the server rejects sessions older than a few minutes.
   let appleAuthorizationCode:string|null=null;
   if(!guest){
    if(withPassword&&password){const {error}=await supabase.auth.signInWithPassword({email:user.email||'',password});if(error)throw Error('That password isn’t right.')}
    else{const c=await appleCredential();if(!c)return;const {error}=await supabase.auth.signInWithIdToken({provider:'apple',token:c.token,nonce:c.nonce});if(error)throw error;appleAuthorizationCode=c.code}
   }
   const {data,error}=await supabase.functions.invoke('delete-account',{body:{confirm:true,...(appleAuthorizationCode?{appleAuthorizationCode}:{})}});
   if(error||!data?.deleted){
    let msg=data?.error;
    if(!msg&&error&&'context' in error){try{msg=(await (error as any).context.json())?.error}catch{}}
    throw Error(msg||'Couldn’t delete your account. Please try again, or email hello@moodpals.com.');
   }
   await supabase.auth.signOut({scope:'local'});
   Alert.alert('Account deleted','Your MoodPals account and its data have been deleted.');
  }catch(e:any){setError(e.message||'Couldn’t delete your account.')}
  finally{setBusy(false)}
 }
 return <View style={{gap:14}}>
  <Back label="Settings" accent={accent} onPress={onBack}/>
  <Text style={[s.title,{textAlign:'left'}]}>Permanently delete your MoodPals account?</Text>
  <View style={s.card}>
   <Text style={[s.body,{textAlign:'left'}]}>Deleting your account will permanently remove:</Text>
   {DELETED_ITEMS.map(i=><Text key={i} style={[s.body,{textAlign:'left'}]}>• {i}</Text>)}
   <Text style={[s.body,{textAlign:'left',fontWeight:'800'}]}>This action cannot be undone.</Text>
  </View>
  <View style={s.card}>
   <Text style={[s.body,{textAlign:'left',fontWeight:'800'}]}>Deleting your MoodPals account does not automatically cancel your Apple subscription.</Text>
   <Text style={[s.body,{textAlign:'left'}]}>{isPlus?'You have MoodPals Plus. Cancel it through Apple if you don’t want to be charged again.':'If you ever subscribed to MoodPals Plus, manage it through Apple.'}</Text>
   <TouchableOpacity accessibilityRole="button" onPress={openManageSubscriptions}><Text style={{color:accent,fontWeight:'800'}}>Manage Subscription ›</Text></TouchableOpacity>
  </View>
  {!guest&&withPassword?<TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" placeholder="Your password" placeholderTextColor="#9690AF" editable={!busy} style={s.input} accessibilityLabel="Your password"/>:null}
  {!guest&&!withPassword&&withApple?<Text style={[s.body,{textAlign:'left'}]}>You’ll confirm with Apple when you tap Delete.</Text>:null}
  {!guest&&withPassword&&withApple?<Text style={[s.body,{textAlign:'left'}]}>Or leave the password empty to confirm with Apple instead.</Text>:null}
  {guest?null:<Text style={[s.body,{textAlign:'left',fontWeight:'700'}]}>Type DELETE to confirm.</Text>}
  {guest?null:<TextInput value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" placeholderTextColor="#9690AF" editable={!busy} style={s.input} accessibilityLabel="Type DELETE to confirm"/>}
  {error?<Text style={[s.body,{color:'#D65B79'}]}>{error}</Text>:null}
  <TouchableOpacity accessibilityRole="button" disabled={!ready} onPress={()=>guest?Alert.alert('Delete your guest data?','Your check-ins and settings on this iPhone will be erased. This can’t be undone.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void remove()}]):void remove()} style={[s.cta,{backgroundColor:'#D65B79'},!ready&&{opacity:.45}]}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.ctaText}>{guest?'Delete guest data':'Delete Account'}</Text>}</TouchableOpacity>
 </View>;
}

export function useAppleLink(){
 const [linked,setLinked]=useState(false),[available,setAvailable]=useState(false);
 const refresh=useCallback(async()=>{const {data}=await supabase.auth.getUser();setLinked(hasApple(data.user?.identities))},[]);
 useEffect(()=>{void refresh();void appleAvailable().then(setAvailable)},[refresh]);
 const link=useCallback(async()=>{
  try{if(await linkApple()==='linked'){await refresh();Alert.alert('Apple linked','You can now sign in with Apple or with your email and password. Your MoodPals data stays the same.')}}
  catch(e:any){Alert.alert('Couldn’t link Apple',e?.message||'Please try again.')}
 },[refresh]);
 return {linked,available,link};
}

function Back({label,accent,onPress}:{label:string;accent:string;onPress:()=>void}){
 return <TouchableOpacity accessibilityRole="button" style={s.back} onPress={onPress}><Ionicons name="chevron-back" size={18} color={accent}/><Text style={{color:accent,fontWeight:'800'}}>{label}</Text></TouchableOpacity>;
}

// Apple links to the current guest user, so the user id and everything saved as a guest stay the same.
function AppleContinue({onDone,disabled}:{onDone?:()=>void;disabled?:boolean}){
 const [ok,setOk]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{void appleAvailable().then(setOk)},[]);
 if(!ok)return null;
 const go=async()=>{
  if(busy||disabled)return;setBusy(true);
  try{if(await linkApple()==='linked')onDone?.()}catch(e:any){Alert.alert('Sign in with Apple',e?.message||'Something went wrong. Please try again.')}finally{setBusy(false)}
 };
 return <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={28} style={{height:54,alignSelf:'stretch',opacity:busy||disabled?.6:1}} onPress={()=>void go()}/>;
}

export function AccountRequired({accent,backLabel,onBack,onCreate,title='My Circle needs an account',body='My Circle connects you with the people you trust, so they need a way to find you. Create a free account to invite friends and share Little Signals.',icon}:{accent:string;backLabel?:string;onBack?:()=>void;onCreate:()=>void;title?:string;body?:string;icon?:React.ComponentProps<typeof Ionicons>['name']}){
 return <View style={{gap:14}}>
  {onBack&&backLabel?<Back label={backLabel} accent={accent} onPress={onBack}/>:null}
  <View style={[s.card,{alignItems:'center'}]}>
   {icon?<View style={[s.iconBubble,{backgroundColor:accent+'1F'}]}><Ionicons name={icon} size={44} color={accent}/></View>:<Image source={CALM} style={s.mascot}/>}
   <Text style={s.title}>{title}</Text>
   <Text style={s.body}>{body}</Text>
   <Text style={s.note}>Your check-ins, settings and plan stay with you.</Text>
  </View>
  <AppleContinue/>
 </View>;
}

type Step='loading'|'details'|'confirm'|'password'|'done';

export function CreateAccountScreen({accent,onBack,backLabel='Settings'}:{accent:string;onBack:()=>void;backLabel?:string}){
 const [step,setStep]=useState<Step>('loading');
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');

 useEffect(()=>{void supabase.auth.getUser().then(({data:{user}})=>{
  if(!user){setStep('details');return;}
  if(!user.is_anonymous){setStep('password');return;}
  if(user.new_email){setEmail(user.new_email);setStep('confirm');return;}
  setStep('details');
 })},[]);

 const checkConfirmed=useCallback(async(showMessage:boolean)=>{
  await supabase.auth.refreshSession().catch(()=>{});
  const {data:{user}}=await supabase.auth.getUser();
  if(user&&!user.is_anonymous){setMessage('');setStep('password');return;}
  if(showMessage)setMessage('We haven’t seen your confirmation yet. Open the link in the email, then try again.');
 },[]);

 useEffect(()=>{
  if(step!=='confirm')return;
  const sub=AppState.addEventListener('change',st=>{if(st==='active')void checkConfirmed(false)});
  return()=>sub.remove();
 },[step,checkConfirmed]);

 async function run(task:()=>Promise<void>){
  setBusy(true);setMessage('');
  try{await task()}catch(e:any){setMessage(e?.message||'Something went wrong. Please try again.')}finally{setBusy(false)}
 }

 const sendEmail=()=>run(async()=>{
  const mail=email.trim().toLowerCase();
  if(!mail.includes('@'))throw Error('Please enter a valid email address.');
  const displayName=name.trim().slice(0,100);
  const {data,error}=await supabase.auth.updateUser({email:mail,...(displayName?{data:{display_name:displayName}}:{})});
  if(error){
   if(/already|registered|exists/i.test(error.message))throw Error('This email already has a MoodPals account. Use “Sign in instead” below.');
   throw error;
  }
  if(displayName&&data.user)await supabase.from('profiles').update({display_name:displayName}).eq('id',data.user.id);
  setEmail(mail);
  setStep(data.user&&!data.user.is_anonymous?'password':'confirm');
 });

 const savePassword=()=>run(async()=>{
  if(password.length<8)throw Error('Use a password with at least 8 characters.');
  const {error}=await supabase.auth.updateUser({password});if(error)throw error;
  setPassword('');setStep('done');
 });

 const signInInstead=()=>Alert.alert('Sign in to another account?','Check-ins you made as a guest stay with this guest profile and won’t move to that account.',[
  {text:'Cancel',style:'cancel'},
  {text:'Sign in',style:'destructive',onPress:()=>void signOutAndUnregister()},
 ]);

 return <View style={{gap:14}}>
  <Back label={backLabel} accent={accent} onPress={onBack}/>
  <View style={[s.card,{alignItems:'center'}]}>
   <Image source={CALM} style={s.mascot}/>
   <Text style={s.title}>{step==='done'?'You’re all set':step==='password'?'Choose a password':step==='confirm'?'Check your inbox':'Create your account'}</Text>
   <Text style={s.body}>{step==='done'?'Your MoodPals account is ready. Everything you saved as a guest is still here.'
    :step==='password'?'Your email is confirmed. Add a password so you can sign in on other devices.'
    :step==='confirm'?`We sent a confirmation link to ${email}. Open it, then come back to MoodPals.`
    :'Keep your check-ins safe, sync across devices and use My Circle. Everything you’ve saved as a guest comes with you.'}</Text>
  </View>
  {step==='loading'?<ActivityIndicator color={accent}/>:null}
  {step==='details'?<>
   <AppleContinue disabled={busy} onDone={()=>setStep('done')}/>
  </>:null}
  {step==='password'?<TextInput style={s.input} placeholder="Password (8+ characters)" placeholderTextColor="#94A39B" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" accessibilityLabel="Password"/>:null}
  {message?<Text style={s.message}>{message}</Text>:null}
  {step==='password'||step==='confirm'||step==='done'?<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={step==='password'?savePassword:step==='confirm'?()=>void run(()=>checkConfirmed(true)):onBack} style={[s.cta,{backgroundColor:accent},busy&&{opacity:.65}]}>
   {busy?<ActivityIndicator color="#fff"/>:<Text style={s.ctaText}>{step==='password'?'Save password':step==='confirm'?'I’ve confirmed my email':`Back to ${backLabel}`}</Text>}
  </TouchableOpacity>:null}
  {step==='confirm'?<View style={{gap:4}}>
   <TouchableOpacity disabled={busy} onPress={sendEmail}><Text style={[s.link,{color:accent}]}>Resend email</Text></TouchableOpacity>
   <TouchableOpacity disabled={busy} onPress={()=>{setMessage('');setStep('details')}}><Text style={[s.link,{color:accent}]}>Use a different email</Text></TouchableOpacity>
  </View>:null}
  {step==='details'?<TouchableOpacity onPress={signInInstead}><Text style={[s.link,{color:accent}]}>Already have an account? Sign in instead</Text></TouchableOpacity>:null}
 </View>;
}

// Members who signed up with email in older versions are asked once per launch to add Apple to the same account.
export function AppleLinkPrompt(){
 const [show,setShow]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{const t=setTimeout(()=>{void (async()=>{
  const {data:{user}}=await supabase.auth.getUser();
  if(user&&!user.is_anonymous&&!hasApple(user.identities)&&await appleAvailable())setShow(true);
 })()},1500);return()=>clearTimeout(t)},[]);
 const go=async()=>{
  if(busy)return;setBusy(true);
  try{if(await linkApple()==='linked'){setShow(false);Alert.alert('Apple connected','Next time, just tap Sign in with Apple. Your MoodPals data stays the same.')}}
  catch(e:any){Alert.alert('Couldn’t connect Apple',e?.message||'Please try again.')}finally{setBusy(false)}
 };
 return <Modal visible={show} transparent animationType="slide" onRequestClose={()=>setShow(false)}>
  <View style={{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(20,30,25,.35)'}}>
   <View style={[s.card,{alignItems:'center',borderBottomLeftRadius:0,borderBottomRightRadius:0,paddingBottom:40,gap:12}]}>
    <View style={[s.iconBubble,{backgroundColor:'#E3F7EE'}]}><Ionicons name="logo-apple" size={44} color={T.ink}/></View>
    <Text style={s.title}>Sign in with Apple from now on</Text>
    <Text style={s.body}>Connect Apple to your MoodPals account. It's faster and more secure, and everything you've saved stays the same.</Text>
    <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={28} style={{height:54,alignSelf:'stretch',opacity:busy?.6:1}} onPress={()=>void go()}/>
    <TouchableOpacity accessibilityRole="button" onPress={()=>setShow(false)}><Text style={[s.link,{color:T.muted}]}>Not now</Text></TouchableOpacity>
   </View>
  </View>
 </Modal>;
}

function AppleOr(){
 const [ok,setOk]=useState(false);
 useEffect(()=>{void appleAvailable().then(setOk)},[]);
 return ok?<View style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={s.orLine}/><Text style={{color:T.muted,fontWeight:'700',fontSize:13}}>or use email</Text><View style={s.orLine}/></View>:null;
}

const s=StyleSheet.create({
 orLine:{flex:1,height:1,backgroundColor:T.border},
 iconBubble:{width:88,height:88,borderRadius:44,alignItems:'center',justifyContent:'center'},
 back:{flexDirection:'row',alignItems:'center',gap:4,marginBottom:4},
 card:{backgroundColor:T.surface,borderRadius:20,padding:18,gap:8,...CARD_EDGE},
 mascot:{width:96,height:96},
 title:{fontSize:22,fontWeight:'900',color:T.ink,textAlign:'center'},
 body:{fontSize:14,color:T.muted,textAlign:'center',lineHeight:20},
 note:{fontSize:12,color:T.primary,fontWeight:'800',textAlign:'center',marginTop:2},
 input:{backgroundColor:T.surface,borderWidth:1,borderColor:T.border,borderRadius:15,paddingHorizontal:15,paddingVertical:15,color:T.ink,fontSize:15},
 cta:{borderRadius:28,paddingVertical:16,alignItems:'center'},
 ctaText:{color:'#fff',fontSize:16,fontWeight:'900'},
 link:{fontWeight:'800',fontSize:13,textAlign:'center',padding:6},
 message:{fontSize:12,color:'#B4536E',textAlign:'center',lineHeight:18},
});
