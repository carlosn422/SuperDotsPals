import React from 'react';
import {View,Text,StyleSheet,TouchableOpacity} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import SuperdotMascot from './SuperdotMascot';
import {useSavedHealth} from './HealthDataPanel';
import {usePlus} from './PlusStore';
import {PlusBadge} from './TodayUpsell';
const PURPLE='#7139E9',INK='#25145C',MUTED='#8276A5';
function median(arr:number[]){const s=[...arr].sort((a,b)=>a-b);return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2}
export default function RecoveryInsights({companion,onChat}:{companion:string;onChat:()=>void}){
 const {readings,loading}=useSavedHealth();
 const {isPlus}=usePlus();
 const cutoff=Date.now()-21*86400000;
 const series=readings.filter(r=>r.metric==='hrv'&&r.value>0&&new Date(r.recorded_at).getTime()>=cutoff);
 const uniqueDays=new Set(series.map(r=>new Date(r.recorded_at).toDateString())).size;
 const sufficient=series.length>=8&&uniqueDays>=3;
 const latest=series[0]||null;
 const baseline=sufficient?median(series.slice(1).map(v=>v.value)):null;
 const delta=baseline&&latest?(latest.value-baseline)/baseline:0;
 const heading=loading?'Loading your recent readings':!latest?'Your recovery story starts with real data':!sufficient?'Building your personal baseline':delta<-.15?'Your latest HRV is below your recent median':delta>.15?'Your latest HRV is above your recent median':'Your latest HRV is near your recent median';
 const message=!latest?'Connect Apple Health to see your own patterns.':!sufficient?'We need several readings across multiple days before making comparisons.':'HRV changes can have many causes, including sleep, activity, illness and stress. A comparison is not a diagnosis.';
 return <View style={s.box}><View style={{flexDirection:'row',alignItems:'center',gap:12}}><SuperdotMascot id={companion} color={PURPLE} size={63}/><View style={{flex:1,gap:5}}><Text style={s.eyebrow}>YOUR PERSONAL WELLNESS PATTERN</Text><Text style={s.title}>{heading}</Text></View></View>
 {latest?<View style={s.readings}><View><Text style={s.value}>{Math.round(latest.value)} <Text style={s.unit}>ms HRV</Text></Text><Text style={s.unit}>Latest reading</Text></View><View><Text style={s.value}>{baseline?Math.round(baseline)+' ms':'—'}</Text><Text style={s.unit}>Recent median</Text></View></View>:null}
 <Text style={s.description}>{message}</Text><TouchableOpacity onPress={onChat} accessibilityRole="button" style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={s.link}>Reflect with your MoodPals</Text>{isPlus?null:<PlusBadge/>}<View style={{marginLeft:'auto',width:42,height:42,borderRadius:21,backgroundColor:'#EFE7FB',alignItems:'center',justifyContent:'center'}}><Ionicons name="chatbubble-ellipses" size={22} color="#8A63D2"/></View></TouchableOpacity></View>;
}
const s=StyleSheet.create({box:{backgroundColor:'#EEF8F2',borderRadius:25,padding:17,gap:13},eyebrow:{fontSize:11,letterSpacing:0.7,fontWeight:'900',color:'#438C72'},title:{fontSize:17,lineHeight:22,fontWeight:'900',color:INK},readings:{backgroundColor:'#fff',borderRadius:16,padding:12,flexDirection:'row',justifyContent:'space-between',borderWidth:0,shadowColor:'#1E1432',shadowOpacity:0.07,shadowRadius:14,shadowOffset:{width:0,height:5}},value:{fontSize:19,fontWeight:'900',color:INK},unit:{fontSize:11,color:MUTED},description:{fontSize:12,lineHeight:19,color:MUTED},link:{fontSize:12,fontWeight:'900',color:PURPLE}});
