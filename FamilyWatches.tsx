import React,{useCallback,useEffect,useRef,useState} from 'react';
import {moodLabel} from './LittleSignalsData';
import {AppState,Linking,View,Text,TouchableOpacity,TextInput,ActivityIndicator,Modal,StyleSheet,ScrollView,Animated,Easing,PanResponder,Pressable,useWindowDimensions} from 'react-native';
import {CARD_EDGE} from './MoodMascot';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import {usePlus} from './PlusStore';
import {supabase} from './supabase';
import {FamilyWatchEditor,MemberWatchCard,onFamilyChildrenChanged} from './FamilyScreenBreak';
import SuperdotMascot from './SuperdotMascot';
import {requireOptionalNativeModule} from 'expo';
import {SectionHeader,WATCH_CARD,WATCH_DANGER,WATCH_HERO,WATCH_ROW,WatchColorSheet,WatchImage,WatchRow,colorName,isWatchColor} from './WatchArt';

export type FamilyProfile={id:string;name:string;createdAt:string;lastSeenAt:string|null;connected:boolean;mood:string|null;moodAt:string|null;watchColor?:string|null};
const purple='#6953CA',red='#C64F67';
// Every mounted Family Watches list reloads when any screen adds or removes a profile.
const listeners=new Set<()=>void>();
export function familyProfilesChanged(){listeners.forEach(l=>l())}
const DELETED_ITEMS=['Linked profile information','Mood history and mood events','Emoji reactions from this profile','Profile-specific notifications','Assigned Circle recipients','Watch pairing and sign-in credentials','Other data owned by this profile'];

export async function familyCall(action:string,extra:Record<string,unknown>={}){
 const {data,error}=await supabase.functions.invoke('family-profiles',{body:{action,...extra}});
 if(error||data?.error){
  let message=data?.error;
  try{message=message||(await (error as any)?.context?.json())?.error}catch{}
  throw Error(message||'Request failed. Check your connection and try again.');
 }
 return data;
}

export function useFamilyProfiles(enabled=true){
 const [profiles,setProfiles]=useState<FamilyProfile[]>([]),[slots,setSlots]=useState(1),[loading,setLoading]=useState(false),[error,setError]=useState(''),[loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{const d=await familyCall('list');setProfiles(d.profiles||[]);setSlots(d.slots||1);setLoaded(true)}
  catch(e:any){setError(e.message)}
  finally{setLoading(false)}
 },[]);
 useEffect(()=>{
  if(!enabled)return;
  void load();
  const reload=()=>{void load()};
  listeners.add(reload);
  const appState=AppState.addEventListener('change',st=>{if(st==='active')reload()});
  return()=>{listeners.delete(reload);appState.remove()};
 },[load,enabled]);
 return {profiles,slots,loading,error,load,loaded};
}

// Family Watches section shown under Connected devices.
export default function FamilyWatches({reloadKey,onAdd}:{reloadKey:number;onAdd?:()=>void}){
 const {profiles,slots,loading,error,load}=useFamilyProfiles();
 const {isPlus,showPaywall}=usePlus();
 const [managing,setManaging]=useState<FamilyProfile|null>(null),[notice,setNotice]=useState('');
 useEffect(()=>{if(reloadKey)void load()},[reloadKey,load]);
 const full=profiles.length>=slots;
 return <View style={{gap:10}}>
  <SectionHeader title="Family Watches" action="Add Family Watch" disabled={full&&(isPlus||slots>1)} onAction={()=>full?showPaywall('family'):onAdd?.()}/>
  <Text style={styles.sub}>Family Setup watches link as their own mood-only profile under your account. {profiles.length}/{slots} used.</Text>
  {notice?<Text style={[styles.sub,{color:'#2E8B57',fontWeight:'700'}]}>{notice}</Text>:null}
  {error?<Text style={[styles.sub,{color:red}]}>{error}</Text>:null}
  <View style={{gap:10}}>
   {loading&&profiles.length===0?<ActivityIndicator color={purple}/>:null}
   {!loading&&profiles.length===0&&!error?<Text style={[styles.sub,{paddingVertical:8}]}>No family watches linked yet</Text>:null}
   {profiles.map((p,i)=><WatchRow key={p.id} last={i===profiles.length-1} color={isWatchColor(p.watchColor)?p.watchColor:null} name={shortProfileName(p.name)} title={p.name} label={'Manage '+p.name}
    lines={['Linked to '+shortProfileName(p.name),'Mood-only family watch',p.connected?'':'Watch not linked',isWatchColor(p.watchColor)?'':'Choose Watch Color in Manage']} onPress={()=>{setNotice('');setManaging(p)}}/>)}
  </View>
  {managing?<FamilyWatchEditor profile={managing} onClose={()=>setManaging(null)} onDeleted={async()=>{setManaging(null);await load();familyProfilesChanged();setNotice(managing.name+' was permanently removed.')}}/>:null}
 </View>;
}

import WatchShareGroup from './WatchShareGroup';
export function ManageFamilyProfile({profile,onClose,onDeleted}:{profile:FamilyProfile;onClose:()=>void;onDeleted:()=>void|Promise<void>}){
 const [confirming,setConfirming]=useState(false),[typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [color,setColor]=useState(isWatchColor(profile.watchColor)?profile.watchColor:null),[recoloring,setRecoloring]=useState(false);
 const scroll=useRef<ScrollView>(null),renameY=useRef(0);
 const [name,setName]=useState(profile.name),[renaming,setRenaming]=useState(false),[draft,setDraft]=useState(''),[savingName,setSavingName]=useState(false),[nameError,setNameError]=useState('');
 async function saveName(){
  const next=draft.replace(/\s+/g,' ').trim();
  if(!next||savingName)return;
  setSavingName(true);setNameError('');
  try{const d=await familyCall('rename',{profileId:profile.id,name:next});setName(d?.name||next);setRenaming(false);familyProfilesChanged()}
  catch(e:any){setNameError(e.message)}
  finally{setSavingName(false)}
 }
 async function saveColor(c:NonNullable<typeof color>){await familyCall('set_color',{profileId:profile.id,color:c});setColor(c);familyProfilesChanged()}
 async function remove(){
  if(typed!=='DELETE'||busy)return;
  setBusy(true);setError('');
  try{
   const d=await familyCall('remove',{profileId:profile.id,confirm:'DELETE'});
   if(d?.deleted!==true)throw Error('Removal was not confirmed. Try again.');
   await onDeleted();
  }catch(e:any){setError(e.message)}
  finally{setBusy(false)}
 }
 return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={busy?undefined:onClose}>
  <ScrollView ref={scroll} style={{backgroundColor:'#F4FAF6'}} contentContainerStyle={{padding:20,gap:12}} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
   <TouchableOpacity disabled={busy} onPress={onClose} accessibilityRole="button" style={{flexDirection:'row',alignItems:'center',gap:2}}><Ionicons name="chevron-back" size={22} color="#1D2B33"/><Text style={{color:'#1D2B33',fontWeight:'800',fontSize:16}}>Watches</Text></TouchableOpacity>
   <View style={WATCH_HERO}><WatchImage color={color} name={shortProfileName(name)} width={130}/><Text style={styles.title}>{name}</Text></View>
   <View style={WATCH_CARD}>
    <Text style={{color:'#6E7D86',fontSize:13}}>Profile  <Text style={{color:'#1D2B33',fontWeight:'700'}}>Family watch · mood only</Text></Text>
    <Text style={{color:'#6E7D86',fontSize:13}}>Status  <Text style={{color:'#1D2B33',fontWeight:'700'}}>{profile.connected?'Linked':'Not linked'}{profile.lastSeenAt?' · last active '+new Date(profile.lastSeenAt).toLocaleDateString():''}</Text></Text>
    <Text style={{color:'#6E7D86',fontSize:13}}>Latest mood  <Text style={{color:'#1D2B33',fontWeight:'700'}}>{profile.mood?moodLabel(profile.mood)+' · '+new Date(profile.moodAt||'').toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'None yet'}</Text></Text>
    <Text style={{color:'#6E7D86',fontSize:12,lineHeight:17}}>No heart rate, HRV, sleep, activity or other Health data is collected.</Text>
   </View>
   <WatchShareGroup kind="family" id={profile.id}/>
   {!renaming?<TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>{setDraft(shortProfileName(name));setNameError('');setRenaming(true)}} style={WATCH_ROW}><Ionicons name="pencil-outline" size={20} color="#34B37E" style={{width:36,height:36,borderRadius:18,backgroundColor:'#E4F6EA',textAlign:'center',lineHeight:36,overflow:'hidden'}}/><Text style={{flex:1,fontWeight:'800',color:'#1D2B33'}}>Name</Text><Text style={{color:'#6E7D86'}}>{shortProfileName(name)}</Text><Ionicons name="chevron-forward" size={17} color="#6E7D86"/></TouchableOpacity>:
   <View style={styles.card} onLayout={e=>{renameY.current=e.nativeEvent.layout.y}}>
    <Text style={[styles.sub,{fontWeight:'700'}]}>Name shown in your profile switcher and to your Circle</Text>
    <TextInput value={draft} onChangeText={setDraft} maxLength={40} autoFocus autoCapitalize="words" returnKeyType="done" onSubmitEditing={()=>void saveName()} onFocus={()=>setTimeout(()=>scroll.current?.scrollTo({y:Math.max(0,renameY.current-16),animated:true}),300)} editable={!savingName} placeholder="Tristan" style={styles.input} accessibilityLabel="Watch name"/>
    {nameError?<Text style={[styles.sub,{color:red}]}>{nameError}</Text>:null}
    <TouchableOpacity accessibilityRole="button" disabled={!draft.trim()||savingName} style={[styles.button,{opacity:draft.trim()&&!savingName?1:0.45}]} onPress={()=>void saveName()}>
     {savingName?<ActivityIndicator color="white"/>:<Text style={styles.buttonText}>Save Name</Text>}
    </TouchableOpacity>
    <TouchableOpacity disabled={savingName} onPress={()=>{setRenaming(false);setNameError('')}}><Text style={{color:purple,fontWeight:'800',textAlign:'center'}}>Cancel</Text></TouchableOpacity>
   </View>}
   {profile.connected?<TouchableOpacity accessibilityRole="button" onPress={()=>setRecoloring(true)} style={WATCH_ROW}><Ionicons name="color-palette-outline" size={20} color="#34B37E" style={{width:36,height:36,borderRadius:18,backgroundColor:'#E4F6EA',textAlign:'center',lineHeight:36,overflow:'hidden'}}/><Text style={{flex:1,fontWeight:'800',color:'#1D2B33'}}>Watch color</Text><Text style={{color:'#6E7D86'}}>{color?colorName(color):'Choose'}</Text><Ionicons name="chevron-forward" size={17} color="#6E7D86"/></TouchableOpacity>:null}
   <WatchColorSheet visible={recoloring} name={shortProfileName(name)} initial={color} onSave={saveColor} onClose={()=>setRecoloring(false)}/>
   {!confirming?<TouchableOpacity accessibilityRole="button" onPress={()=>setConfirming(true)} style={WATCH_DANGER}><Ionicons name="trash-outline" size={18} color={red}/><Text style={{color:red,fontWeight:'900',fontSize:15}}>Remove Family Watch</Text></TouchableOpacity>:
   <View style={[styles.card,{borderColor:'#F1C7D0'}]}>
    <Text style={{fontWeight:'900',color:red}}>Permanently remove {name}?</Text>
    <Text style={styles.sub}>The watch is signed out first. Then this MoodPals data is permanently deleted:</Text>
    {DELETED_ITEMS.map(i=><Text key={i} style={styles.sub}>• {i}</Text>)}
    <Text style={styles.sub}>Your account, your own data, your other family watches and your Circle friends' accounts are not affected. Copies in MoodPals database backups can't be removed immediately and are erased when those backups expire. Purchases and subscriptions stay with your account.</Text>
    <Text style={[styles.sub,{fontWeight:'700'}]}>Type DELETE to confirm.</Text>
    <TextInput value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" editable={!busy} style={styles.input} accessibilityLabel="Type DELETE to confirm"/>
    {error?<Text style={[styles.sub,{color:red}]}>{error}</Text>:null}
    <TouchableOpacity disabled={typed!=='DELETE'||busy} style={[styles.button,{backgroundColor:red,opacity:typed==='DELETE'&&!busy?1:0.45}]} onPress={()=>void remove()}>
     {busy?<ActivityIndicator color="white"/>:<Text style={styles.buttonText}>Permanently Remove</Text>}
    </TouchableOpacity>
    <TouchableOpacity disabled={busy} onPress={()=>{setConfirming(false);setTyped('');setError('')}}><Text style={{color:purple,fontWeight:'800',textAlign:'center'}}>Cancel</Text></TouchableOpacity>
   </View>}
  </ScrollView>
 </Modal>;
}

function ProfileSelector({focused,profiles,selected,lastLinked,onPick,open,setOpen,onAdd,full}:{focused:boolean;profiles:FamilyProfile[];selected:string|null;lastLinked:string|null;onPick:(id:string|null)=>void;open:boolean;setOpen:(o:boolean)=>void;onAdd?:()=>void;full:boolean}){
 const many=profiles.length>1;
 const linked=profiles.find(p=>p.id===selected)||profiles.find(p=>p.id===lastLinked)||profiles[0];
 const anchor=useRef<View>(null),[top,setTop]=useState(0);
 const show=()=>{anchor.current?.measureInWindow((_x,y,_w,h)=>{setTop(y+h+6);setOpen(true)})};
 const swipe=useRef(PanResponder.create({
  onMoveShouldSetPanResponderCapture:(_e,g)=>g.dy>8&&Math.abs(g.dy)>Math.abs(g.dx)*1.5,
  onPanResponderTerminationRequest:()=>false,
  onPanResponderRelease:(_e,g)=>{if(g.dy>24)setTimeout(()=>showRef.current(),350)},
 })).current;
 const showRef=useRef(show);showRef.current=show;
 const seg=(id:string|null,name:string,label:string)=>{
  const on=selected===id;
  return <TouchableOpacity key={id||'you'} onPress={()=>onPick(id)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:on}} style={[sel.seg,id===null&&{flexShrink:0},on&&sel.segOn]}>
   <ScrollOnceText text={name} active={on&&focused} style={[sel.segText,on&&{color:'white'}]}/>
  </TouchableOpacity>;
 };
 return <>
  <View ref={anchor} collapsable={false} {...(many?swipe.panHandlers:{})} style={sel.bar}>
   {seg(null,'You','You, my profile')}
   {seg(linked.id,shortProfileName(linked.name),shortProfileName(linked.name)+(linked.id.startsWith('m:')?', family member':', mood-only family watch'))}
   {many?<TouchableOpacity onPress={show} accessibilityRole="button" accessibilityLabel="Show all profiles" hitSlop={{top:8,bottom:8,left:4,right:8}} style={sel.arrow}>
    <Ionicons name="chevron-down" size={18} color="#271C49"/>
   </TouchableOpacity>:null}
  </View>
  {many?<ProfileList visible={open} top={top} profiles={profiles} selected={selected} onClose={()=>setOpen(false)} onPick={id=>{setOpen(false);onPick(id)}} onAdd={onAdd} full={full}/>:null}
 </>;
}

// Names wider than their slot scroll to the end once when selected (and each time Today is shown), hold 3s, then return to the start.
function ScrollOnceText({text,active,style}:{text:string;active:boolean;style:any}){
 const [w,setW]=useState(0),[cw,setCw]=useState(0);
 const x=useRef(new Animated.Value(0)).current;
 const over=w-cw;
 useEffect(()=>{
  x.stopAnimation();x.setValue(0);
  if(!active||over<=1||cw===0)return;
  const run=Animated.sequence([Animated.delay(500),Animated.timing(x,{toValue:-over,duration:Math.max(800,over*28),easing:Easing.linear,useNativeDriver:true}),Animated.delay(3000),Animated.timing(x,{toValue:0,duration:350,easing:Easing.out(Easing.cubic),useNativeDriver:true})]);
  run.start();
  return()=>run.stop();
 },[active,text,over>1,cw]);
 return <View style={{flexShrink:1,overflow:"hidden",height:22,width:w||undefined,minWidth:w?0:24}} onLayout={e=>setCw(e.nativeEvent.layout.width)} accessible={false}>
  <Animated.View style={{position:'absolute',left:0,top:0,width:4000,flexDirection:'row',transform:[{translateX:x}]}}>
   <Text onLayout={e=>setW(Math.ceil(e.nativeEvent.layout.width))} style={[style,{lineHeight:22}]}>{text}</Text>
  </Animated.View>
 </View>;
}

function ProfileList({visible,top,profiles,selected,onClose,onPick,onAdd,full}:{visible:boolean;top:number;profiles:FamilyProfile[];selected:string|null;onClose:()=>void;onPick:(id:string|null)=>void;onAdd?:()=>void;full:boolean}){
 const {height}=useWindowDimensions();
 const y=useRef(new Animated.Value(-24)).current,fade=useRef(new Animated.Value(0)).current;
 const closing=useRef(false),[mounted,setMounted]=useState(false);
 useEffect(()=>{
  if(!visible){if(mounted)dismissRef.current();return;}
  closing.current=false;setMounted(true);y.setValue(-24);fade.setValue(0);
  Animated.parallel([Animated.timing(y,{toValue:0,duration:240,easing:Easing.out(Easing.cubic),useNativeDriver:true}),Animated.timing(fade,{toValue:1,duration:240,useNativeDriver:true})]).start();
 },[visible]);
 const dismiss=(after?:()=>void)=>{
  if(closing.current)return;closing.current=true;
  Animated.parallel([Animated.timing(y,{toValue:-24,duration:200,easing:Easing.in(Easing.cubic),useNativeDriver:true}),Animated.timing(fade,{toValue:0,duration:200,useNativeDriver:true})]).start(()=>{setMounted(false);onClose();after?.()});
 };
 const dismissRef=useRef(dismiss);dismissRef.current=dismiss;
 const pan=useRef(PanResponder.create({
  onMoveShouldSetPanResponderCapture:(_e,g)=>g.dy<-8&&Math.abs(g.dy)>Math.abs(g.dx),
  onPanResponderTerminationRequest:()=>false,
  onPanResponderMove:(_e,g)=>{if(g.dy<0&&!closing.current)y.setValue(Math.max(g.dy,-80))},
  onPanResponderRelease:(_e,g)=>{if(g.dy<-40||g.vy<-0.6)dismissRef.current();else Animated.spring(y,{toValue:0,bounciness:0,useNativeDriver:true}).start()},
  onPanResponderTerminate:()=>{if(!closing.current)Animated.spring(y,{toValue:0,bounciness:0,useNativeDriver:true}).start()},
 })).current;
 const rows=profiles.map(p=>({id:p.id as string|null,name:shortProfileName(p.name),sub:p.id.startsWith('m:')?'Family member · No watch':'Family member · Mood-only watch'}));
 return <Modal visible={mounted} transparent animationType="none" onRequestClose={()=>dismiss()}>
  <Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:'rgba(22,16,44,0.25)',opacity:fade}]}>
   <Pressable style={{flex:1}} accessibilityRole="button" accessibilityLabel="Close profile list" onPress={()=>dismiss()}/>
  </Animated.View>
  <Animated.View {...pan.panHandlers} accessibilityViewIsModal style={[sel.panel,{top,maxHeight:Math.max(220,height-top-40),opacity:fade,transform:[{translateY:y}]}]}>
   <Text style={styles.title} accessibilityRole="header">Switch Profile</Text>
   <ScrollView style={{marginTop:8}} contentContainerStyle={{gap:6}} bounces={false}>
    {rows.map(r=>{const on=r.id===selected;return <TouchableOpacity key={r.id||'you'} onPress={()=>dismiss(()=>onPick(r.id))} accessibilityRole="button" accessibilityLabel={r.name+', '+r.sub} accessibilityState={{selected:on}} style={[sel.row,on&&sel.rowOn]}>
     <View style={{flex:1}}><Text numberOfLines={2} style={sel.rowName}>{r.name}</Text><Text numberOfLines={2} style={styles.sub}>{r.sub}</Text></View>
     {on?<Ionicons name="checkmark-circle" size={22} color={purple}/>:null}
    </TouchableOpacity>})}
    {onAdd?<TouchableOpacity onPress={()=>dismiss(onAdd)} disabled={full} accessibilityRole="button" style={[sel.add,full&&{opacity:0.5}]}>
     <Text style={{color:purple,fontWeight:'800'}}>+ Add a Family Member</Text>
    </TouchableOpacity>:null}
   </ScrollView>
  </Animated.View>
 </Modal>;
}

const sel=StyleSheet.create({
 bar:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',maxWidth:'100%',backgroundColor:'white',borderRadius:22,borderWidth:1,borderColor:'#E6E0F2',padding:4},
 seg:{flexShrink:1,minWidth:0,flexDirection:'row',alignItems:'center',minHeight:36,paddingHorizontal:16,borderRadius:18},
 segOn:{backgroundColor:purple},
 segText:{fontWeight:'800',fontSize:15,color:'#271C49'},
 arrow:{flexShrink:0,width:32,height:36,alignItems:'center',justifyContent:'center'},
 panel:{position:'absolute',left:16,right:16,backgroundColor:'white',borderRadius:24,padding:16,shadowColor:'#1E2A26',shadowOpacity:0.15,shadowRadius:18,shadowOffset:{width:0,height:6},elevation:10},
 row:{flexDirection:'row',alignItems:'center',gap:10,minHeight:56,paddingHorizontal:14,paddingVertical:8,borderRadius:16,backgroundColor:'#F7F5FB'},
 rowOn:{backgroundColor:'#EEE9FB'},
 rowName:{fontWeight:'800',fontSize:15,color:'#271C49'},
 add:{minHeight:48,borderRadius:16,backgroundColor:'#EEE9FB',alignItems:'center',justifyContent:'center',marginTop:4},
});

const styles=StyleSheet.create({familyAction:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7,backgroundColor:'#F1EEFB',borderRadius:16,paddingVertical:12},familyActionText:{fontWeight:'800',fontSize:14,color:purple},title:{fontWeight:'900',fontSize:20,color:'#251C45'},sub:{fontSize:12,lineHeight:19,color:'#807694'},button:{backgroundColor:purple,borderRadius:14,padding:14,alignItems:'center'},buttonText:{color:'white',fontWeight:'900'},card:{backgroundColor:'white',borderRadius:16,padding:15,gap:8,...CARD_EDGE},chip:{borderWidth:1,borderColor:'#E2DCEC',borderRadius:18,paddingHorizontal:14,paddingVertical:8,backgroundColor:'white'},input:{borderWidth:1,borderColor:'#E2DCEC',borderRadius:12,padding:12,fontWeight:'800',letterSpacing:2,color:'#271C49'}});

export const MASCOT_ID:Record<string,string>={joyful:'joy',calm:'disgust',disgust:'disgust',sad:'sadness',angry:'anger',anxious:'fear',tired:'tired'};
type MoodRow={mood:string;occurred_at:string};

// Today switcher: "Me" shows the normal Today screen; a family watch shows its moods read-only.
type ReactionRow={id:string;mood:string;shared_at:string;reactor_name:string;emoji:string;reacted_at:string};
const SELECTED_KEY='moodpals.familySelectedProfile';
export function shortProfileName(name:string){return name.replace(/[’']s\s+Apple\s+Watch$/i,'').replace(/\s*Apple\s+Watch$/i,'').trim()||name}

export function FamilySwitcher({children,disabled=false,onAdd,focused=true,onChat,onSignal,onScreenBreak}:{children:React.ReactNode;disabled?:boolean;onAdd?:()=>void;focused?:boolean;onChat?:(id:string)=>void;onSignal?:(id:string)=>void;onScreenBreak?:(id:string)=>void}){
 const {profiles,slots,load,loaded}=useFamilyProfiles(!disabled);
 const {isPlus,showPaywall}=usePlus();
 const [selected,setSelectedState]=useState<string|null>(null),[moods,setMoods]=useState<MoodRow[]>([]),[reactions,setReactions]=useState<ReactionRow[]>([]),[tick,setTick]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [saved,setSaved]=useState<string|null|undefined>(undefined),[lastLinked,setLastLinked]=useState<string|null>(null),[listOpen,setListOpen]=useState(false);
 const [members,setMembers]=useState<{id:string;name:string}[]>([]);
 useEffect(()=>{
  if(disabled)return;
  // Members without a watch appear in the switcher too; their entries are prefixed with "m:".
  const fetch=()=>{void supabase.from('family_children').select('id,name').is('profile_user_id',null).order('created_at').then(({data})=>{if(data)setMembers(data as {id:string;name:string}[])})};
  fetch();
  const off=onFamilyChildrenChanged(fetch);
  const sub=AppState.addEventListener('change',st=>{if(st==='active')fetch()});
  return()=>{off();sub.remove()};
 },[disabled]);
 const entries:FamilyProfile[]=[...profiles,...members.map(m=>({id:'m:'+m.id,name:m.name,createdAt:'',lastSeenAt:null,connected:false,mood:null,moodAt:null}))];
 const profile=entries.find(p=>p.id===selected)||null;
 const setSelected=(id:string|null)=>{setSelectedState(id);if(id)setLastLinked(id);void (id?AsyncStorage.setItem(SELECTED_KEY,id):AsyncStorage.removeItem(SELECTED_KEY))};
 useEffect(()=>{void AsyncStorage.getItem(SELECTED_KEY).then(v=>setSaved(v))},[]);
 useEffect(()=>{if(saved&&entries.some(p=>p.id===saved)){setSelectedState(saved);setLastLinked(saved);setSaved(null)}},[profiles,members,saved]);
 useEffect(()=>{if(loaded&&selected&&!entries.some(p=>p.id===selected))setSelected(null)},[profiles,members,selected,loaded]);
 useEffect(()=>{
  if(!selected||selected.startsWith('m:'))return;
  let live=true;setLoading(true);setError('');
  void Promise.all([
   supabase.rpc('family_profile_moods',{p_profile:selected,p_limit:200}),
   supabase.rpc('family_profile_reactions',{p_profile:selected,p_limit:100})]).then(([m,r])=>{
   if(!live)return;
   if(m.error||r.error)setError('Unable to load moods and reactions.');
   else{setMoods((m.data as MoodRow[])||[]);setReactions((r.data as ReactionRow[])||[])}
   setLoading(false);
  });
  return()=>{live=false};
 },[selected,tick]);
 useEffect(()=>{const sub=AppState.addEventListener('change',st=>{if(st==='active')setTick(t=>t+1)});return()=>sub.remove()},[]);
 if(disabled||entries.length===0)return <>{children}</>;
 const latest=moods[0];
 const pick=(id:string|null)=>{setSelected(id);if(id)void load()};
 const plus=isPlus||slots>1,full=profiles.length>=slots;
 const add=onAdd?()=>{setListOpen(false);onAdd()}:undefined;
 return <View style={{gap:14}}>
  <ProfileSelector focused={focused} profiles={entries} selected={selected} lastLinked={lastLinked} onPick={pick} open={listOpen} setOpen={setListOpen} onAdd={add} full={false}/>
  {!profile?children:profile.id.startsWith('m:')?<View style={{gap:12}}>
   <View style={[styles.card,{alignItems:'center',gap:6}]}>
    <View style={{width:84,height:84,borderRadius:42,backgroundColor:'#EEE9FB',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:36,fontWeight:'900',color:purple}}>{profile.name.slice(0,1).toUpperCase()}</Text></View>
    <Text style={styles.title}>{profile.name}</Text>
    <Text style={styles.sub}>Family member · No watch assigned</Text>
   </View>
   {onScreenBreak?<TouchableOpacity accessibilityRole="button" onPress={()=>onScreenBreak(profile.id)} style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,minHeight:56,borderRadius:28,backgroundColor:purple}}><Ionicons name="hourglass-outline" size={20} color="#fff"/><Text style={{color:'#fff',fontSize:17,fontWeight:'900'}}>Screen Break</Text></TouchableOpacity>:null}
   <MemberWatchCard childId={profile.id.slice(2)}/>
  </View>:<View style={{gap:12}}>
   <View style={[styles.card,{alignItems:'center'}]}>
    {latest?<SuperdotMascot id={MASCOT_ID[latest.mood.toLowerCase()]||'joy'} size={130}/>:null}
    <Text style={styles.title}>{latest?latest.mood:'No mood yet'}</Text>
    <Text style={styles.sub}>{profile.name}{latest?' · '+new Date(latest.occurred_at).toLocaleString():''}</Text>
    <Text style={styles.sub}>View only · Mood-only family watch</Text>
   </View>
   {loading?<ActivityIndicator color={purple}/>:null}
   {error?<Text style={[styles.sub,{color:red}]}>{error}</Text>:null}
   {onSignal||onChat?<View style={{flexDirection:'row',gap:10}}>
    {onSignal?<TouchableOpacity accessibilityRole="button" onPress={()=>onSignal(profile.id)} style={styles.familyAction}><Ionicons name="heart-outline" size={18} color={purple}/><Text style={styles.familyActionText}>Little Signal</Text></TouchableOpacity>:null}
    {onChat?<TouchableOpacity accessibilityRole="button" onPress={()=>onChat(profile.id)} style={styles.familyAction}><Ionicons name="chatbubble-ellipses-outline" size={18} color={purple}/><Text style={styles.familyActionText}>Open Chat</Text></TouchableOpacity>:null}
   </View>:null}
   {onScreenBreak?<TouchableOpacity accessibilityRole="button" onPress={()=>onScreenBreak(profile.id)} style={styles.familyAction}><Ionicons name="hourglass-outline" size={18} color={purple}/><Text style={styles.familyActionText}>Screen Break</Text></TouchableOpacity>:null}
   <FamilyLocation profileId={profile.id} name={shortProfileName(profile.name)} tick={tick}/>
   <MemberWatchCard profileId={profile.id}/>
  </View>}
 </View>;
}

// Native map only exists in builds that include expo-maps; older dev builds skip the map.
const Maps:typeof import('expo-maps')|null=requireOptionalNativeModule('ExpoMaps')?require('expo-maps'):null;
type WatchLocation={latitude:number;longitude:number;recorded_at:string};
function updatedLabel(at:string){
 const d=new Date(at),now=new Date(),time=d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 const day=(x:Date)=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
 const diff=Math.round((day(now)-day(d))/86400000);
 if(diff===0)return 'Today '+time;
 if(diff===1)return 'Yesterday '+time;
 return d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})+', '+time;
}
function FamilyLocation({profileId,name,tick}:{profileId:string;name:string;tick:number}){
 const [loc,setLoc]=useState<WatchLocation|null|undefined>(undefined);
 useEffect(()=>{
  let live=true;
  void supabase.rpc('family_watch_location',{p_profile:profileId}).then(({data,error})=>{
   if(live)setLoc(error?null:((data as WatchLocation[])||[])[0]||null);
  });
  return()=>{live=false};
 },[profileId,tick]);
 if(loc===undefined)return null;
 const note='Location from '+name+"'s last mood change or when the app was opened.";
 const openInMaps=()=>{if(loc)void Linking.openURL('https://maps.apple.com/?ll='+loc.latitude+','+loc.longitude+'&q='+encodeURIComponent(name)).catch(()=>{})};
 return <View style={[styles.card,{gap:10}]}>
  {loc&&Maps?<View style={{height:220,borderRadius:16,overflow:'hidden'}}>
   <Maps.AppleMaps.View style={{flex:1}}
    cameraPosition={{coordinates:{latitude:loc.latitude,longitude:loc.longitude},zoom:15}}
    markers={[{id:profileId,coordinates:{latitude:loc.latitude,longitude:loc.longitude},title:name,tintColor:purple}]}
    onMapClick={openInMaps} onMarkerClick={openInMaps}/>
  </View>:null}
  {loc?<Text style={[styles.sub,{fontWeight:'700',color:'#2E2A44'}]}>Last updated {updatedLabel(loc.recorded_at)}</Text>
   :<Text style={[styles.sub,{fontWeight:'700',color:'#2E2A44'}]}>No location yet</Text>}
  <Text style={styles.sub}>{note}{loc&&Maps?' Tap the map for the address and directions.':''}</Text>
 </View>;
}
