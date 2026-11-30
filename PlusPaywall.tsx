import React,{useEffect,useState} from 'react';
import {Alert,Image,Linking,Modal,ScrollView,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {APP_THEME as T,CARD_EDGE} from './MoodMascot';
import * as AppleAuthentication from 'expo-apple-authentication';
import {FEATURE_COPY,PLAN_FEATURES,PLUS_MOCKUP,PlusFeature,PlusPlan,usePlus} from './PlusStore';
import {CreateAccountScreen,useIsGuest} from './Account';
import {appleAvailable,linkApple} from './AppleAuth';

const TERMS_URL='https://moodpals.com/terms',PRIVACY_URL='https://moodpals.com/privacy';
const BENEFITS:{icon:React.ComponentProps<typeof Ionicons>['name'];text:string}[]=[
 {icon:'call',text:'15 minutes of talk time with your pal every month'},
 {icon:'stats-chart',text:'Advanced wellness trends and 30-day history'},
 {icon:'color-palette',text:'Extra customization for app and watch'},
 {icon:'people',text:'Expanded private circles'},
 {icon:'phone-portrait',text:'Screen Time & Stress: your social media time next to your stress, with daily limits'},
 {icon:'timer',text:'Family Screen Break: control your child\'s screen time from your Apple Watch'},
 {icon:'bar-chart',text:'Screen Time Insights: understand screen-time patterns by day, week, month, and year'},
 {icon:'gift',text:'14 days free: try Screen Time & Stress and Screen Break before subscribing'},
 {icon:'watch',text:'Up to 4 family watches'},
 {icon:'water',text:'Hydration goal and water reminders'},
 {icon:'sparkles',text:'Up to 100 AI reflections each month'},
];
const TERMS='Payment is charged to your Apple Account when you confirm. The subscription renews automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel any time in your Apple Account settings.';

// iOS can't present a second modal from the root while a sheet (e.g. Circle) is up, so open sheets mount a nested copy that takes over.
/** The MoodPals logo centered, with a smaller "Plus" word beside it. */
function PlusLogo(){
 return <View style={s.plusLogo} accessible accessibilityRole="image" accessibilityLabel="MoodPals Plus">
  <View style={s.plusSide}/>
  <Image source={require('./assets/branding/moodpals-logo.png')} style={{width:168,height:56}} resizeMode="contain" accessibilityIgnoresInvertColors/>
  <Text style={s.plusWord} maxFontSizeMultiplier={1.3}>Plus</Text>
 </View>;
}
export function PlusPaywallSheet({nested=false}:{nested?:boolean}){
 const {paywall,hidePaywall,purchase,restore,isPlus,prices,available,plansLoaded,nestedPaywalls,setNestedPaywalls}=usePlus();
 useEffect(()=>{if(!nested)return;setNestedPaywalls(n=>n+1);return()=>setNestedPaywalls(n=>n-1)},[nested]);
 const [plan,setPlan]=useState<PlusPlan>('annual');
 const [busy,setBusy]=useState(false);
 const guest=useIsGuest();
 const [creating,setCreating]=useState(false),[appleOk,setAppleOk]=useState(false);
 useEffect(()=>{if(paywall){setPlan('annual');setCreating(false)}},[paywall]);
 useEffect(()=>{void appleAvailable().then(setAppleOk)},[]);
 // Guests are anonymous users; linking Apple or an email keeps the same user id, so the purchase belongs to a real account.
 async function continueWithApple(){
  setBusy(true);
  try{await linkApple()}catch(e:any){Alert.alert('Sign in with Apple',e?.message||'Something went wrong. Please try again.')}finally{setBusy(false)}
 }
 const feature=FEATURE_COPY[paywall?.feature||'general'];
 async function buy(){
  setBusy(true);
  const ok=await purchase(plan);
  setBusy(false);
  if(ok){hidePaywall();Alert.alert('Welcome to Plus',PLUS_MOCKUP?'Preview only: no purchase was made.':'Your subscription is active.')}
 }
 async function onRestore(){
  setBusy(true);
  const ok=await restore();
  setBusy(false);
  Alert.alert(ok?'Purchases restored':'Nothing to restore',ok?'MoodPals Plus is active.':'We couldn\'t find a MoodPals Plus subscription for this Apple Account.');
  if(ok)hidePaywall();
 }
 return <Modal visible={!!paywall&&(nested||nestedPaywalls===0)} animationType="slide" presentationStyle="pageSheet" onRequestClose={hidePaywall}>
  <ScrollView style={{flex:1,backgroundColor:T.background}} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
   <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={hidePaywall} style={s.close}><Ionicons name="close" size={24} color={T.muted}/></TouchableOpacity>
   {creating?<View style={{alignSelf:'stretch'}}><CreateAccountScreen accent={T.primary} backLabel="MoodPals Plus" onBack={()=>setCreating(false)}/></View>:<>
   <PlusLogo/>
   <Text style={s.title}>{feature.title}</Text>
   <Text style={s.body}>{feature.body}</Text>
   <View style={s.card}>{BENEFITS.map(b=><View key={b.text} style={s.benefit}><View style={s.benefitIcon}><Ionicons name={b.icon} size={17} color={T.primary}/></View><Text style={s.benefitText}>{b.text}</Text></View>)}</View>
   <View style={{gap:10,alignSelf:'stretch'}}>{(['annual','monthly','weekly'] as PlusPlan[]).filter(p=>PLUS_MOCKUP||!plansLoaded||available.includes(p)).map(p=>{const x=prices[p],on=plan===p,top=p==='annual';return <TouchableOpacity key={p} accessibilityRole="radio" accessibilityState={{checked:on}} accessibilityLabel={`${x.label}, ${x.price} per ${x.period}${x.perDay?`, about ${x.perDay} per day`:''}${top?'. Most popular':''}`} onPress={()=>setPlan(p)} style={[s.plan,on&&s.planOn,top&&s.planTop]}>
    {top?<View style={[s.popular,on&&{backgroundColor:T.primary}]}><Text style={s.popularText}>Most Popular</Text></View>:null}
    <View style={s.planRow}>
     <Ionicons name={on?'checkmark-circle':'ellipse-outline'} size={24} color={on?T.primary:'#B8C4BE'}/>
     <View style={{flex:1}}><Text style={s.planLabel}>{x.label}</Text><Text style={s.planSub} numberOfLines={1}>{x.price}</Text></View>
     <View style={{alignItems:'flex-end'}}><Text style={s.planPrice}>{x.perDay??x.price}</Text><Text style={s.planPer}>{x.perDay?'per day':'per '+x.period}</Text></View>
    </View>
   </TouchableOpacity>})}</View>
   {guest&&!isPlus?<View style={s.account}>
    <Text style={s.accountTitle}>Create a free account to subscribe</Text>
    <Text style={s.accountBody}>Your subscription is saved to your MoodPals account, so it stays with you on every device. Everything you saved as a guest is kept.</Text>
    {appleOk?<AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={16} style={{height:52,alignSelf:'stretch',opacity:busy?0.6:1}} onPress={()=>{if(!busy)void continueWithApple()}}/>:null}
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>setCreating(true)} style={s.emailBtn}><Ionicons name="mail-outline" size={19} color={T.ink}/><Text style={s.emailText}>Continue with Email</Text></TouchableOpacity>
   </View>:<TouchableOpacity accessibilityRole="button" disabled={busy||isPlus} onPress={()=>void buy()} style={[s.cta,(busy||isPlus)&&{opacity:0.6}]}><Text style={s.ctaText}>{isPlus?'You have Plus':'Subscribe'}</Text></TouchableOpacity>}
   <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void onRestore()}><Text style={s.restore}>Restore Purchases</Text></TouchableOpacity>
   <Text style={s.terms}>{TERMS}</Text>
   <View style={{flexDirection:'row',gap:18}}><Text style={s.link} onPress={()=>void Linking.openURL(TERMS_URL)}>Terms of Use</Text><Text style={s.link} onPress={()=>void Linking.openURL(PRIVACY_URL)}>Privacy Policy</Text></View>
   {PLUS_MOCKUP?<Text style={s.mock}>Preview: prices are proposed and no purchase is made.</Text>:null}
   </>}
  </ScrollView>
 </Modal>;
}

const TRY:{feature:PlusFeature;label:string;icon:React.ComponentProps<typeof Ionicons>['name']}[]=[
 {feature:'trends',label:'Open 30-day trends',icon:'stats-chart-outline'},
 {feature:'customization',label:'Pick an extra watch colour',icon:'color-palette-outline'},
 {feature:'circles',label:'Create a second group',icon:'people-outline'},
 {feature:'reflections',label:'Get an AI reflection',icon:'sparkles-outline'},
];

// Apple's own subscription management page; MoodPals never cancels billing itself.
export function openManageSubscriptions(){void Linking.openURL('https://apps.apple.com/account/subscriptions').catch(()=>Alert.alert('Manage Subscription','Open Settings → your name → Subscriptions on this iPhone.'))}

export function PlusSettingsScreen({onBack,accent}:{onBack:()=>void;accent:string}){
 const {isPlus,plan,prices,showPaywall,restore,resetToFree}=usePlus();
 return <View style={{gap:14}}>
  <TouchableOpacity style={s.back} onPress={onBack}><Ionicons name="chevron-back" size={18} color={accent}/><Text style={{color:accent,fontWeight:'800'}}>Settings</Text></TouchableOpacity>
  <View style={[s.card,{alignItems:'center',gap:10,paddingVertical:22}]} accessible accessibilityLabel={(isPlus?'MoodPals Plus':'MoodPals Free')+'. '+(isPlus&&plan?prices[plan].label+' plan':'No account needed to upgrade')}>
   <PlusLogo/>
   <View style={[s.planChip,isPlus&&{backgroundColor:T.primary}]}><Text style={[s.planChipText,isPlus&&{color:'#fff'}]}>{isPlus?(plan?`${prices[plan].label} plan`:'Plus active'):'Free plan · no account needed to upgrade'}</Text></View>
  </View>
  <View style={s.card}>
   <View style={s.row}><Text style={[s.cell,{flex:1.6}]}/><Text style={s.head}>Free</Text><Text style={[s.head,{color:T.primary}]}>Plus</Text></View>
   {PLAN_FEATURES.map(f=><View key={f.label} style={s.row}><Text style={[s.cell,{flex:1.6}]}>{f.label}</Text><Cell v={f.free}/><Cell v={f.plus} plus/></View>)}
  </View>
  {isPlus?<TouchableOpacity accessibilityRole="button" onPress={openManageSubscriptions} style={s.cta}><Text style={s.ctaText}>Manage Subscription</Text></TouchableOpacity>:<TouchableOpacity accessibilityRole="button" onPress={()=>showPaywall('general')} style={s.cta}><Text style={s.ctaText}>Upgrade to Plus</Text></TouchableOpacity>}
  <TouchableOpacity accessibilityRole="button" onPress={()=>void restore().then(ok=>Alert.alert(ok?'Purchases restored':'Nothing to restore',ok?'MoodPals Plus is active.':'We couldn\'t find a MoodPals Plus subscription for this Apple Account.'))}><Text style={s.restore}>Restore Purchases</Text></TouchableOpacity>
  <Text style={s.terms}>Subscribing needs a free MoodPals account, so Plus stays with you on every device.</Text>
  {PLUS_MOCKUP?<View style={[s.card,{gap:4}]}>
   <Text style={s.planLabel}>Preview premium moments</Text>
   <Text style={s.planSub}>Each opens the Plus sheet the way a Free user would see it.</Text>
   {TRY.map(t=><TouchableOpacity key={t.feature} onPress={()=>showPaywall(t.feature)} style={s.tryRow}><Ionicons name={t.icon} size={19} color={accent}/><Text style={[s.cell,{flex:1}]}>{t.label}</Text><Ionicons name="lock-closed" size={14} color={T.muted}/></TouchableOpacity>)}
   {isPlus?<TouchableOpacity onPress={resetToFree} style={s.tryRow}><Ionicons name="refresh" size={19} color="#D65B79"/><Text style={[s.cell,{color:'#D65B79'}]}>Switch back to Free (preview)</Text></TouchableOpacity>:null}
  </View>:null}
 </View>;
}

function Cell({v,plus}:{v:string|boolean;plus?:boolean}){
 if(typeof v==='string')return <Text style={[s.head,{fontWeight:'700',color:plus?T.primary:T.muted,fontSize:11}]}>{v}</Text>;
 return <View style={{flex:1,alignItems:'center'}}><Ionicons name={v?'checkmark-circle':'remove'} size={18} color={v?(plus?T.primary:'#8FCBAE'):'#C3CDC8'}/></View>;
}

const s=StyleSheet.create({
 account:{alignSelf:'stretch',gap:10,backgroundColor:'#fff',borderRadius:20,padding:16,borderWidth:1,borderColor:T.border,shadowColor:'#DCE6E0',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},accountTitle:{fontSize:17,fontWeight:'900',color:T.ink,textAlign:'center'},accountBody:{fontSize:13,lineHeight:18,color:T.muted,textAlign:'center'},
 emailBtn:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,height:52,borderRadius:16,borderWidth:1.5,borderColor:T.border,backgroundColor:'#fff',shadowColor:'#DCE6E0',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},emailText:{fontSize:16,fontWeight:'800',color:T.ink},
 sheet:{padding:22,paddingBottom:44,alignItems:'center',gap:14},
 close:{alignSelf:'flex-end',padding:4},
 mascot:{width:204,height:68,marginTop:4,marginBottom:6},
 kicker:{fontSize:12,fontWeight:'900',color:T.primary,letterSpacing:1,textTransform:'uppercase'},
 title:{fontSize:26,fontWeight:'900',color:T.ink,textAlign:'center'},
 body:{fontSize:15,color:T.muted,textAlign:'center',lineHeight:21,paddingHorizontal:10},
 card:{backgroundColor:T.surface,borderRadius:20,padding:16,gap:12,alignSelf:'stretch',...CARD_EDGE},
 benefit:{flexDirection:'row',alignItems:'center',gap:12},
 benefitIcon:{width:32,height:32,borderRadius:11,backgroundColor:T.primarySoft,alignItems:'center',justifyContent:'center'},
 benefitText:{flex:1,fontSize:14,fontWeight:'700',color:T.ink},
 plan:{backgroundColor:T.surface,borderRadius:22,borderWidth:2,borderColor:T.border,overflow:'hidden'},
 planOn:{borderColor:T.primary,backgroundColor:'#F7FDF9'},planTop:{borderColor:'#8FCBAE'},
 planRow:{flexDirection:'row',alignItems:'center',gap:12,padding:15},
 popular:{backgroundColor:'#8FCBAE',paddingVertical:4,alignItems:'center'},popularText:{color:'#fff',fontSize:11,fontWeight:'900',letterSpacing:0.4},
 planLabel:{fontSize:16,fontWeight:'900',color:T.ink},
 plusLogo:{flexDirection:'row',alignItems:'center',justifyContent:'center',alignSelf:'stretch',marginTop:4,marginBottom:4},plusSide:{width:62},plusWord:{width:58,fontSize:24,fontWeight:'900',color:T.primary,letterSpacing:-0.5,marginLeft:4,marginTop:14},
 planChip:{paddingHorizontal:14,paddingVertical:7,borderRadius:16,backgroundColor:T.primarySoft},
 planChipText:{fontSize:14,fontWeight:'800',color:T.primary},
 planSub:{fontSize:13,color:T.muted,marginTop:2},
 badge:{backgroundColor:T.primary,borderRadius:10,paddingHorizontal:9,paddingVertical:4},
 ribbon:{position:'absolute',top:-11,left:14,backgroundColor:T.primary,borderRadius:10,paddingHorizontal:9,paddingVertical:4},
 ribbonText:{color:'#fff',fontSize:11,fontWeight:'900',letterSpacing:0.6},
 planPrice:{fontSize:19,fontWeight:'900',color:T.ink},
 planPer:{fontSize:12,fontWeight:'600',color:T.muted},
 badgeText:{color:'#fff',fontSize:11,fontWeight:'900'},
 cta:{alignSelf:'stretch',backgroundColor:T.primary,borderRadius:28,paddingVertical:16,alignItems:'center',shadowColor:'rgba(30,20,60,0.3)',shadowOpacity:1,shadowRadius:0,shadowOffset:{width:0,height:4}},
 ctaText:{color:'#fff',fontSize:16,fontWeight:'900'},
 restore:{color:T.primary,fontWeight:'800',fontSize:14,textAlign:'center',padding:4},
 terms:{fontSize:11,color:T.muted,textAlign:'center',lineHeight:16},
 link:{fontSize:12,color:T.ink,fontWeight:'700',textDecorationLine:'underline'},
 mock:{fontSize:11,color:'#B07A9B',fontWeight:'700',textAlign:'center'},
 back:{flexDirection:'row',alignItems:'center',gap:4,marginBottom:4},
 row:{flexDirection:'row',alignItems:'center',gap:6},
 head:{flex:1,textAlign:'center',fontSize:13,fontWeight:'900',color:T.muted},
 cell:{fontSize:13,color:T.ink,fontWeight:'600'},
 tryRow:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10,borderTopWidth:1,borderTopColor:T.border},
});
