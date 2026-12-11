import React,{useState} from 'react';
import {Image,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg,{Circle,ClipPath,Defs,Path} from 'react-native-svg';
import {APP_THEME,CARD_EDGE} from './MoodMascot';
import {SheetGrabber} from './CircleComponents';
import {MugIcon} from './MugIcon';
import {PlusBadge} from './TodayUpsell';
import {CUP_VIEWBOX,cupPath,wavePath} from './Drinks';
import {MASCOT_PREVIEW_FRAMES} from './MascotPreviewAssets';
import {t,type StringKey} from './i18n';

// Previews match targets/stress-widget (StressWidget.swift, TodayWidgets.swift). Numbers are samples.
const SL='#6B5CD9',ST='#3BA986',DL='#F29E29',WA='#4A9CEB',CA='#A9705B',GREAT='#4DBB7F',PAL='#7038E8',INK='#262133',GRAY='#B3B0BF';
const CALM=MASCOT_PREVIEW_FRAMES.disgust[0];
const BANDS=['#4DBB7F','#8A9BEF','#F2A56F','#EE6F86'];

function Ring({v,color,icon,size=78}:{v:number;color:string;icon:any;size?:number}){
 const w=10,r=(size-w)/2,L=2*Math.PI*r;
 return <View style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
  <Svg width={size} height={size} style={{position:'absolute',transform:[{rotate:'-90deg'}]}}>
   <Circle cx={size/2} cy={size/2} r={r} stroke={color+'2E'} strokeWidth={w} fill="none"/>
   <Circle cx={size/2} cy={size/2} r={r} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round" strokeDasharray={`${L*v} ${L}`}/>
  </Svg>
  <View style={{width:size-34,height:size-34,borderRadius:size,backgroundColor:color+'1F',alignItems:'center',justifyContent:'center'}}><Ionicons name={icon} size={19} color={color}/></View>
 </View>;
}

function Glass({level,size=78}:{level:number;size?:number}){
 return <Svg width={size*0.8} height={size} viewBox={CUP_VIEWBOX}>
  <Defs><ClipPath id="pwGlass"><Path d={cupPath()}/></ClipPath></Defs>
  <Path d={cupPath()} fill={WA+'14'}/>
  <Path d={wavePath(level,level*10)} fill={WA} clipPath="url(#pwGlass)"/>
  <Path d={cupPath()} fill="none" stroke={WA+'8C'} strokeWidth={6}/>
 </Svg>;
}

const Card=({children,bg='#fff'}:{children:React.ReactNode;bg?:string})=><View style={[p.card,{backgroundColor:bg}]}>{children}</View>;
const Big=({children}:{children:React.ReactNode})=><Text style={p.big} numberOfLines={1} adjustsFontSizeToFit>{children}</Text>;
const Unit=({children}:{children:string})=><Text style={p.unit}>{children}</Text>;
// Text stays above the ring or art, so nothing covers the design.
function RingCard({value,sub,v,color,icon}:{value:React.ReactNode;sub:string;v:number;color:string;icon:any}){
 return <Card><Big>{value}</Big><Text style={p.sub} numberOfLines={1}>{sub}</Text><View style={p.bottom}><Ring v={v} color={color} icon={icon}/></View></Card>;
}
function StressBar(){
 return <View style={{flexDirection:'row',gap:3,marginVertical:9}}>{BANDS.map((c,i)=><View key={c} style={{flex:1,height:8,borderRadius:4,backgroundColor:c,opacity:i===0?1:0.3,alignItems:'center',justifyContent:'center'}}>{i===0?<View style={{width:13,height:13,borderRadius:7,backgroundColor:'#fff',borderWidth:3,borderColor:c}}/>:null}</View>)}</View>;
}

type Item=[name:StringKey,plus:boolean,card:()=>React.ReactNode];
const ITEMS:Item[]=[
 ['pw.latest',false,()=><Card bg="#F1ECFF"><Text style={p.caption} numberOfLines={1}>{t('pw.hrv')}</Text><Text style={[p.level,{color:GREAT}]}>{t('pw.great')}</Text><Image source={CALM} style={p.bigPal}/></Card>],
 ['pw.today',false,()=><Card><View style={{flexDirection:'row',alignItems:'center',gap:5}}><Image source={CALM} style={{width:24,height:24}}/><Text style={p.cardHead} numberOfLines={1}>{t('pw.today')}</Text></View><Text style={[p.level,{color:GREAT,marginTop:2}]}>{t('pw.great')}</Text><StressBar/><View style={p.talk}><Ionicons name="chatbubbles" size={14} color={PAL}/><Text style={p.talkText} numberOfLines={1}>{t('pw.talk')}</Text></View></Card>],
 ['pw.sleep',false,()=><RingCard value={<>7<Unit>h </Unit>20<Unit>m</Unit></>} sub={t('pw.ofSleep')} v={0.92} color={SL} icon="moon"/>],
 ['pw.steps',false,()=><RingCard value="6,240" sub={t('pw.ofSteps')} v={0.62} color={ST} icon="walk"/>],
 ['pw.daylight',false,()=><RingCard value={<>14<Unit> min</Unit></>} sub={t('pw.ofDaylight')} v={0.7} color={DL} icon="sunny"/>],
 ['pw.water',true,()=><Card><Big>40<Unit> oz</Unit></Big><Text style={p.sub}>{t('pw.ofWater')}</Text><View style={p.bottom}><Glass level={0.62}/></View></Card>],
 ['pw.caffeine',true,()=><Card><Big>160<Unit> mg</Unit></Big><Text style={p.sub}>{t('pw.ofCaffeine')}</Text><View style={p.bottom}><MugIcon size={82} level={0.4}/></View></Card>]
];

function Phone({children}:{children:React.ReactNode}){return <View style={p.phone}><View style={p.notch}/>{children}</View>;}
const Tap=()=><View style={p.tap}/>;
const SKETCHES:(()=>React.ReactNode)[]=[
 ()=><Phone><View style={p.apps}>{['#8A63D2','#4A9CEB','#3BA986','#F29E29','#E86B8A','#6B5CD9'].map((c,i)=><View key={c} style={[p.app,{backgroundColor:c,transform:[{rotate:i%2?'-6deg':'6deg'}]}]}/>)}</View><View style={{alignItems:'center',marginTop:12}}><Tap/></View></Phone>,
 ()=><Phone><View style={[p.pill,p.hot]}><Text style={p.pillText}>{t('pw.edit')}</Text></View><View style={p.menu}><View style={[p.menuRow,p.hot]}><Ionicons name="add-circle-outline" size={11} color={INK}/><Text style={p.menuText} numberOfLines={1}>{t('pw.addWidget')}</Text></View></View></Phone>,
 ()=><Phone><View style={p.search}><Ionicons name="search" size={10} color={GRAY}/><Text style={p.menuText}>MoodPals</Text></View><View style={[p.menuRow,p.hot,{marginTop:8}]}><Image source={MASCOT_PREVIEW_FRAMES.joy[40]} style={{width:18,height:18}}/><Text style={p.menuText}>MoodPals</Text></View></Phone>,
 ()=><Phone><View style={p.miniCard}><Text style={{fontSize:7,color:GRAY,fontWeight:'700'}}>{t('pw.latest')}</Text><Text style={{fontSize:12,fontWeight:'900',color:GREAT}}>{t('pw.great')}</Text><Image source={CALM} style={{width:34,height:34,alignSelf:'flex-end'}}/></View><View style={[p.addBtn]}><Text style={p.addText} numberOfLines={1}>{t('pw.addWidget')}</Text></View></Phone>
];
const HOME:StringKey[]=['pw.step1','pw.step2','pw.step3','pw.step4'];

function Guide({onClose}:{onClose:()=>void}){
 return <View style={{flex:1,backgroundColor:APP_THEME.background}}>
  <SheetGrabber/>
  <View style={p.sheetHead}>
   <Text style={p.sheetTitle} accessibilityRole="header">{t('pw.howTo')}</Text>
   <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={8} onPress={onClose} style={p.close}><Ionicons name="close" size={19} color={APP_THEME.ink}/></Pressable>
  </View>
  <ScrollView contentContainerStyle={{padding:18,paddingTop:4,gap:12,paddingBottom:40}}>
   <Text style={p.group}>{t('pw.homeScreen')}</Text>
   {HOME.map((k,i)=><View key={k} style={p.stepCard}>
    {SKETCHES[i]()}
    <View style={{flex:1,gap:8}}><View style={p.num}><Text style={p.numText}>{i+1}</Text></View><Text style={p.step}>{t(k)}</Text></View>
   </View>)}
   <Text style={p.group}>{t('pw.lock')}</Text>
   <View style={p.textCard}>{(['pw.lock1','pw.lock2'] as StringKey[]).map((k,i)=><View key={k} style={{flexDirection:'row',gap:10,alignItems:'flex-start'}}><View style={p.num}><Text style={p.numText}>{i+1}</Text></View><Text style={p.step}>{t(k)}</Text></View>)}</View>
   <View style={p.textCard}>
    <Text style={p.cardTitle}>{t('ww.faq')}</Text>
    {(['pw.faq1','pw.plusNote','pw.faq2','pw.faq3'] as StringKey[]).map(k=><Text key={k} style={p.faq}>• {t(k)}</Text>)}
   </View>
  </ScrollView>
 </View>;
}

/** Settings › iPhone widgets: what each MoodPals Home Screen widget looks like, and how to add one. */
export function PhoneWidgetsPage(){
 const [guide,setGuide]=useState(false);
 return <View style={{gap:14}}>
  <Text style={p.intro}>{t('pw.intro')}</Text>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
   <Text style={p.group}>{t('pw.small')}</Text>
   <Pressable accessibilityRole="button" hitSlop={8} onPress={()=>setGuide(true)} style={({pressed})=>[{flexDirection:'row',alignItems:'center',gap:4},pressed&&{opacity:.6}]}><Ionicons name="help-circle" size={17} color={APP_THEME.primary}/><Text style={{fontSize:14,fontWeight:'800',color:APP_THEME.primary}}>{t('pw.howTo')}</Text></Pressable>
  </View>
  <View style={p.grid}>{ITEMS.map(([name,plus,card])=><View key={name} accessible accessibilityLabel={t(name)+(plus?', Plus':'')} style={p.item}>
   {card()}
   <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Text style={p.name}>{t(name)}</Text>{plus?<PlusBadge/>:null}</View>
  </View>)}</View>
  <Text style={p.note}>{t('pw.sample')}</Text>
  <Modal visible={guide} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setGuide(false)}><Guide onClose={()=>setGuide(false)}/></Modal>
 </View>;
}

const p=StyleSheet.create({
 intro:{fontSize:14,color:'#6F6A7A',lineHeight:20},
 group:{fontSize:16,fontWeight:'900',color:APP_THEME.ink},
 grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:16},
 item:{width:'48%',alignItems:'center',gap:7},
 card:{width:'100%',aspectRatio:1,borderRadius:26,padding:14,overflow:'hidden',...CARD_EDGE},
 big:{fontSize:25,fontWeight:'800',color:INK,letterSpacing:-0.4},
 unit:{fontSize:15,fontWeight:'700',color:GRAY,letterSpacing:0},
 sub:{fontSize:13,fontWeight:'700',color:GRAY,marginTop:1},
 bottom:{flex:1,alignItems:'center',justifyContent:'flex-end'},
 caption:{fontSize:12,fontWeight:'600',color:'#9A93AE'},
 level:{fontSize:28,fontWeight:'800',letterSpacing:-0.5},
 bigPal:{position:'absolute',width:'66%',height:'66%',right:-8,bottom:-8},
 cardHead:{flex:1,fontSize:13,fontWeight:'700',color:'#6E6A7C'},
 talk:{marginTop:'auto',flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center',backgroundColor:'#F0EAFD',borderRadius:15,paddingVertical:8},
 talkText:{fontSize:14,fontWeight:'800',color:PAL},
 name:{fontSize:13.5,fontWeight:'600',color:'#3A3646'},
 note:{fontSize:12,color:'#9A96A6',textAlign:'center'},
 sheetHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18,paddingTop:14,paddingBottom:10},
 sheetTitle:{fontSize:24,fontWeight:'900',color:APP_THEME.ink},
 close:{width:36,height:36,borderRadius:18,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',...CARD_EDGE},
 stepCard:{flexDirection:'row',gap:14,alignItems:'center',backgroundColor:'#fff',borderRadius:21,padding:14,...CARD_EDGE},
 textCard:{backgroundColor:'#fff',borderRadius:21,padding:16,gap:12,...CARD_EDGE},
 cardTitle:{fontSize:16,fontWeight:'900',color:APP_THEME.ink},
 num:{width:24,height:24,borderRadius:12,backgroundColor:APP_THEME.primarySoft,alignItems:'center',justifyContent:'center'},
 numText:{fontSize:12,fontWeight:'900',color:APP_THEME.primary},
 step:{flex:1,fontSize:14,color:'#3A3646',lineHeight:20},
 faq:{fontSize:13,color:'#5E5A6B',lineHeight:19},
 phone:{width:92,height:150,borderRadius:18,borderWidth:3,borderColor:INK,backgroundColor:'#F4F1FA',padding:8,paddingTop:14},
 notch:{position:'absolute',top:4,alignSelf:'center',width:26,height:5,borderRadius:3,backgroundColor:INK},
 apps:{flexDirection:'row',flexWrap:'wrap',gap:7,justifyContent:'center'},
 app:{width:18,height:18,borderRadius:5},
 tap:{width:22,height:22,borderRadius:11,backgroundColor:APP_THEME.primary+'55',borderWidth:2,borderColor:APP_THEME.primary},
 pill:{alignSelf:'flex-start',backgroundColor:'#fff',borderRadius:8,paddingHorizontal:7,paddingVertical:3},
 pillText:{fontSize:9,fontWeight:'800',color:INK},
 hot:{borderWidth:2,borderColor:APP_THEME.primary},
 menu:{marginTop:6,backgroundColor:'#fff',borderRadius:9,padding:3},
 menuRow:{flexDirection:'row',alignItems:'center',gap:4,backgroundColor:'#fff',borderRadius:7,paddingHorizontal:5,paddingVertical:4},
 menuText:{fontSize:9,fontWeight:'700',color:INK,flexShrink:1},
 search:{flexDirection:'row',alignItems:'center',gap:4,backgroundColor:'#fff',borderRadius:8,paddingHorizontal:6,paddingVertical:4},
 miniCard:{backgroundColor:'#F1ECFF',borderRadius:12,padding:6,height:70},
 addBtn:{marginTop:10,backgroundColor:APP_THEME.primary,borderRadius:10,paddingVertical:5,alignItems:'center'},
 addText:{fontSize:9,fontWeight:'800',color:'#fff'}
});
