import React,{useEffect,useRef,useState} from 'react';
import {Alert,Animated,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions,Linking} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {IconTile} from './IconTile';
import {APP_THEME,CARD_EDGE} from './MoodMascot';
import {AccountSummary} from './Account';
import {useReduceMotion} from './CircleComponents';
import {t,type StringKey} from './i18n';

export type MenuKey='account'|'plus'|'family'|'health'|'notifications'|'circle'|'profile'|'privacy'|'help'|'language'|'apple'|'watch'|'signOut'|'delete'|'checkin'|'breathe'|'call'|'diary'|'screen'|'signal';
type Item=[key:MenuKey,icon:string,label:StringKey,color:string];

// Same colors as the + quick actions and the Settings tiles, so each link is easy to spot.
const QUICK:Item[]=[['checkin','happy-outline','quick.checkin','#8A63D2'],['breathe','leaf','quick.breathe','#4FA39A'],['call','call','pal.call','#34B37E'],['diary','book','pal.diary','#E3A426'],['screen','timer-outline','quick.screen','#5B8DEF'],['signal','chatbubble-outline','quick.signal','#E88787'],['watch','watch-outline','menu.watchWidgets','#4A8CFF']];
const MAIN:Item[]=[['plus','sparkles-outline','menu.subscription','#9B7BC8'],['family','timer-outline','settings.family','#23966A'],['health','heart-outline','settings.health','#DA4B31'],['notifications','notifications-outline','settings.notifications','#C98A0B'],['circle','people-outline','settings.circle','#2A9DA8'],['profile','person-circle-outline','settings.profile','#9B7BC8'],['privacy','shield-checkmark-outline','settings.privacy','#4A8CFF']];

function Row({icon,color,label,value,onPress,last}:{icon:string;color:string;label:string;value?:string;onPress:()=>void;last?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityLabel={value?label+', '+value:label} onPress={onPress} style={({pressed})=>[m.row,!last&&m.rowLine,pressed&&{opacity:.6}]}>
  <IconTile icon={icon} color={color} size={34}/>
  <Text style={m.rowText} numberOfLines={1}>{label}</Text>
  {value?<Text style={m.rowValue} numberOfLines={1}>{value}</Text>:null}
  <Ionicons name="chevron-forward" size={16} color="#B5B0BC"/>
 </Pressable>;
}

/** Left slide-out menu: account, quick links, settings and resources. */
export function SideMenu({open,onClose,onPick,isGuest,canSignal,appleLink,language}:{open:boolean;onClose:()=>void;onPick:(k:MenuKey)=>void;isGuest:boolean;canSignal:boolean;appleLink:boolean;language:string}){
 const {width}=useWindowDimensions(),insets=useSafeAreaInsets(),reduce=useReduceMotion();
 const panel=Math.min(width*0.86,380);
 const x=useRef(new Animated.Value(0)).current;
 const [shown,setShown]=useState(open);
 // iOS presents one modal at a time, so a pick that opens another sheet waits until this menu is gone.
 const pending=useRef<MenuKey|null>(null);
 const flush=()=>{const k=pending.current;pending.current=null;if(k)onPick(k)};
 useEffect(()=>{
  if(open)setShown(true);
  const anim=Animated.timing(x,{toValue:open?1:0,duration:reduce?0:240,useNativeDriver:true});
  anim.start(({finished})=>{if(finished&&!open){setShown(false);if(Platform.OS!=='ios')flush()}});
  return()=>anim.stop();
 },[open,reduce]);
 const pick=(k:MenuKey)=>{pending.current=k;onClose()};
 const quick=QUICK.filter(([k])=>k!=='signal'||canSignal);
 const resources:[string,string,string,string|undefined,()=>void][]=[
  ['help-circle-outline','#C98A0B',t('settings.help'),undefined,()=>pick('help')],
  ['call-outline','#DA4B31',t('menu.crisis'),t('menu.crisisSub'),()=>Alert.alert(t('menu.crisis'),t('menu.crisisSub'),[{text:t('pal.call'),onPress:()=>void Linking.openURL('tel:988')},{text:t('menu.text'),onPress:()=>void Linking.openURL('sms:988')},{text:t('common.cancel'),style:'cancel'}])],
  ['mail-outline','#4A8CFF',t('menu.email'),undefined,()=>void Linking.openURL('mailto:hello@moodpals.com')],
  ['open-outline','#23966A','moodpals.com',undefined,()=>void Linking.openURL('https://moodpals.com')]
 ];
 return <Modal visible={shown} transparent animationType="none" onRequestClose={onClose} onDismiss={flush} statusBarTranslucent>
  <Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:'rgba(30,20,50,.32)',opacity:x}]}>
   <Pressable accessibilityRole="button" accessibilityLabel={t('menu.close')} style={StyleSheet.absoluteFill} onPress={onClose}/>
  </Animated.View>
  <Animated.View accessibilityViewIsModal style={[m.panel,{width:panel,paddingTop:insets.top+8,transform:[{translateX:x.interpolate({inputRange:[0,1],outputRange:[-panel-20,0]})}]}]}>
   <ScrollView contentContainerStyle={{paddingHorizontal:16,paddingBottom:insets.bottom+24,gap:18}} showsVerticalScrollIndicator={false}>
    <View style={m.head}>
     <Text style={m.title} accessibilityRole="header">{t('menu.title')}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel={t('menu.close')} hitSlop={8} onPress={onClose} style={m.close}><Ionicons name="close" size={19} color={APP_THEME.ink}/></Pressable>
    </View>
    {isGuest?<View style={m.card}><Row icon="person-circle-outline" color="#9B7BC8" label={t('settings.createAccount')} onPress={()=>pick('account')} last/></View>:<AccountSummary accent={APP_THEME.primary} onPlus={()=>pick('plus')}/>}
    <View style={{gap:10}}>
     <Text style={m.section}>{t('menu.quick')}</Text>
     <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginHorizontal:-16}} contentContainerStyle={{paddingHorizontal:16,gap:10}}>
      {quick.map(([k,icon,label,color])=><Pressable key={k} accessibilityRole="button" accessibilityLabel={t(label)} onPress={()=>pick(k)} style={({pressed})=>[m.quick,pressed&&{opacity:.7}]}>
       <IconTile icon={icon} color={color} size={40}/>
       <Text style={m.quickText} numberOfLines={2}>{t(label)}</Text>
      </Pressable>)}
     </ScrollView>
    </View>
    <View style={m.card}>
     {MAIN.map(([k,icon,label,color])=><Row key={k} icon={icon} color={color} label={t(label)} onPress={()=>pick(k)}/>)}
     <Row icon="globe-outline" color="#2A9DA8" label={t('language.title')} value={language} onPress={()=>pick('language')} last={!appleLink}/>
     {appleLink?<Row icon="logo-apple" color="#252132" label={t('settings.apple')} onPress={()=>pick('apple')} last/>:null}
    </View>
    <View style={{gap:10}}>
     <Text style={m.section}>{t('menu.resources')}</Text>
     <View style={m.card}>{resources.map(([icon,color,label,value,onPress],i)=><Row key={label} icon={icon} color={color} label={label} value={value} onPress={onPress} last={i===resources.length-1}/>)}</View>
    </View>
    {isGuest?null:<Pressable accessibilityRole="button" onPress={()=>pick('signOut')} style={({pressed})=>[m.signOut,pressed&&{opacity:.7}]}><Ionicons name="log-out-outline" size={19} color="#5E5A6B"/><Text style={m.signOutText}>{t('settings.signOut')}</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={()=>pick('delete')} style={{alignSelf:'center',padding:6}}><Text style={{color:'#D65B79',fontWeight:'800',fontSize:13}}>{isGuest?t('settings.deleteGuest'):t('settings.deleteAccount')}</Text></Pressable>
   </ScrollView>
  </Animated.View>
 </Modal>;
}

const m=StyleSheet.create({
 panel:{position:'absolute',left:0,top:0,bottom:0,backgroundColor:APP_THEME.background,borderTopRightRadius:28,borderBottomRightRadius:28,shadowColor:'#1E1432',shadowOpacity:.18,shadowRadius:24,shadowOffset:{width:6,height:0},elevation:12},
 head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingTop:4},
 title:{fontSize:28,fontWeight:'900',color:APP_THEME.ink},
 close:{width:36,height:36,borderRadius:18,backgroundColor:'#fff',alignItems:'center',justifyContent:'center',...CARD_EDGE},
 section:{fontSize:15,fontWeight:'900',color:APP_THEME.ink},
 card:{backgroundColor:'#fff',borderRadius:21,paddingHorizontal:14,...CARD_EDGE},
 row:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:11,minHeight:52},
 rowLine:{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#E7E4EC'},
 rowText:{flex:1,fontSize:15,fontWeight:'800',color:'#252132'},
 rowValue:{fontSize:12,color:'#888493',maxWidth:140},
 quick:{width:84,backgroundColor:'#fff',borderRadius:18,padding:10,gap:8,alignItems:'flex-start',...CARD_EDGE},
 quickText:{fontSize:12,fontWeight:'800',color:'#252132',lineHeight:15},
 signOut:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,backgroundColor:'#EDEBF0',borderRadius:16,paddingVertical:14},
 signOutText:{fontSize:15,fontWeight:'800',color:'#5E5A6B'}
});
