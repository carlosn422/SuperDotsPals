import React,{useState} from 'react';
import {View,Text,TouchableOpacity,ActivityIndicator,Alert,StyleSheet,Modal,ScrollView} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {SvgXml} from 'react-native-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {supabase} from './supabase';
import {IconTile} from './IconTile';
import {MOOD_TINTS,type CircleMood} from './LittleSignalsData';
import {STRESS_LEVELS,levelFor} from './StressEngine';
import {rowAmount} from './Drinks';

const INK='#25145C',VIOLET='#7139E9',MUTED='#8276A5',EMPTY='#ECEAF2';
type Metric={key:string;title:string;unit:string;icon:string;color:string;values:(number|null)[];avg:number|null;min:number|null;max:number|null;digits:number;note?:string;tint?:(v:number)=>string};
type Report={days:number;from:Date;to:Date;dates:Date[];metrics:Metric[];moods:{mood:string;count:number;color:string}[];habits:{title:string;icon:string;color:string;value:string}[]};

function esc(x:unknown){return String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
const dayKey=(d:Date)=>d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
const shortDate=(d:Date)=>d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
const fmt=(v:number|null,digits=0)=>v===null?'—':v.toLocaleString(undefined,{maximumFractionDigits:digits,minimumFractionDigits:digits});
const stressColor=(v:number)=>STRESS_LEVELS[levelFor(v)].color;

async function loadReport(days:number):Promise<Report>{
 const {data:{user}}=await supabase.auth.getUser();if(!user)throw Error('Sign in to create your report.');
 const from=new Date();from.setHours(0,0,0,0);from.setDate(from.getDate()-(days-1));
 const iso=from.toISOString();
 const [readings,moods,habits]=await Promise.all([
  supabase.from('wellness_readings').select('metric,value,recorded_at').eq('user_id',user.id).in('source',['healthkit','computed']).in('metric',['stress_score','hrv','resting_heart_rate','sleep_minutes','steps','exercise_minutes']).gte('recorded_at',iso).order('recorded_at',{ascending:false}).limit(6000),
  supabase.from('wellness_journal').select('mood,occurred_at').eq('user_id',user.id).not('mood','is',null).gte('occurred_at',iso).limit(1000),
  supabase.from('habit_entries').select('habit,amount,unit,recorded_at').eq('user_id',user.id).gte('recorded_at',iso).order('recorded_at',{ascending:false}).limit(3000),
 ]);
 for(const q of [readings,moods,habits])if(q.error)throw q.error;
 const dates=Array.from({length:days},(_,i)=>{const d=new Date(from);d.setDate(from.getDate()+i);return d});
 const index=new Map(dates.map((d,i)=>[dayKey(d),i]));
 const perDay=(metric:string,how:'avg'|'max',scale=1)=>{
  const sums=dates.map(()=>[0,0]),maxes:(number|null)[]=dates.map(()=>null);
  for(const r of readings.data||[]){if(r.metric!==metric)continue;const i=index.get(dayKey(new Date(r.recorded_at)));const v=Number(r.value);if(i===undefined||!Number.isFinite(v))continue;sums[i][0]+=v;sums[i][1]++;maxes[i]=Math.max(maxes[i]??-Infinity,v)}
  return dates.map((_,i)=>how==='max'?(maxes[i]===null?null:maxes[i]!*scale):sums[i][1]?sums[i][0]/sums[i][1]*scale:null);
 };
 const metric=(m:Omit<Metric,'avg'|'min'|'max'>):Metric=>{const v=m.values.filter((x):x is number=>x!==null);return {...m,avg:v.length?v.reduce((a,b)=>a+b,0)/v.length:null,min:v.length?Math.min(...v):null,max:v.length?Math.max(...v):null}};
 const stress=perDay('stress_score','avg');
 const metrics=[
  metric({key:'stress',title:'Stress',unit:'/100',icon:'speedometer',color:'#F2A56F',values:stress,digits:0,tint:stressColor}),
  metric({key:'hrv',title:'HRV',unit:'ms',icon:'pulse',color:'#8A6FE8',values:perDay('hrv','avg'),digits:0}),
  metric({key:'rhr',title:'Resting heart',unit:'bpm',icon:'heart',color:'#EE6F86',values:perDay('resting_heart_rate','avg'),digits:0}),
  metric({key:'sleep',title:'Sleep',unit:'h',icon:'moon',color:'#5B8DEF',values:perDay('sleep_minutes','max',1/60),digits:1}),
  metric({key:'steps',title:'Steps',unit:'a day',icon:'footsteps',color:'#34B37E',values:perDay('steps','max'),digits:0}),
  metric({key:'exercise',title:'Exercise',unit:'min',icon:'fitness',color:'#E0A23B',values:perDay('exercise_minutes','max'),digits:0}),
 ];
 const sv=stress.filter((x):x is number=>x!==null);
 if(sv.length)metrics[0].note=STRESS_LEVELS[levelFor(sv.reduce((a,b)=>a+b,0)/sv.length)].label+' on average';
 const counts=new Map<string,number>();
 for(const r of moods.data||[]){const m=String(r.mood);const k=m.charAt(0).toUpperCase()+m.slice(1).toLowerCase();counts.set(k,(counts.get(k)||0)+1)}
 const moodList=[...counts].sort((a,b)=>b[1]-a[1]).map(([mood,count])=>({mood,count,color:MOOD_TINTS[mood as CircleMood]?.color||'#A9A4BA'}));
 const drinkTotals=(habit:string)=>{const seen=new Set<string>();let sum=0;for(const r of habits.data||[]){if(r.habit!==habit)continue;const k=dayKey(new Date(r.recorded_at));if(seen.has(k))continue;seen.add(k);sum+=rowAmount(r)}return seen.size?sum/seen.size:null};
 const breathe=(habits.data||[]).filter(r=>r.habit==='mindfulness').reduce((a,r)=>a+Number(r.amount||0),0);
 const water=drinkTotals('water'),caffeine=drinkTotals('caffeine');
 return {days,from,to:new Date(),dates,metrics,moods:moodList,habits:[
  {title:'Water',icon:'water',color:'#3F8FD8',value:water===null?'—':fmt(water)+' oz a day'},
  {title:'Caffeine',icon:'cafe',color:'#A8743F',value:caffeine===null?'—':fmt(caffeine)+' mg a day'},
  {title:'Breathing',icon:'leaf',color:'#2E9A6B',value:breathe?fmt(breathe)+' min total':'—'},
 ]};
}

function barsSvg(m:Metric,w=300,h=64){
 const n=m.values.length,gap=n>40?1:n>14?2:4,bw=(w-gap*(n-1))/n,max=m.max||1;
 const lo=m.key==='hrv'||m.key==='rhr'?Math.max(0,(m.min||0)*0.8):0,span=Math.max(1,max-lo);
 const rects=m.values.map((v,i)=>{const x=(i*(bw+gap)).toFixed(1),r=Math.min(bw/2,4).toFixed(1);
  if(v===null)return `<rect x="${x}" y="${h-3}" width="${bw.toFixed(1)}" height="3" rx="1.5" fill="${EMPTY}"/>`;
  const bh=Math.max(4,(v-lo)/span*(h-2));return `<rect x="${x}" y="${(h-bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${r}" fill="${m.tint?m.tint(v):m.color}"/>`}).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${rects}</svg>`;
}
const daysWith=(m:Metric)=>m.values.filter(v=>v!==null).length;

function reportHtml(r:Report){
 const tile=(m:Metric)=>`<div class="tile"><div class="th"><span class="dot" style="background:${m.color}"></span>${esc(m.title)}</div>
  <div class="big" style="color:${m.color}">${fmt(m.avg,m.digits)} <small>${esc(m.unit)}</small></div>
  <div class="sm">${m.note?esc(m.note)+' · ':''}${m.avg===null?'No data':'Range '+fmt(m.min,m.digits)+'–'+fmt(m.max,m.digits)+' · '+daysWith(m)+' of '+r.days+' days'}</div>
  <div class="chart">${barsSvg(m)}</div><div class="axis"><span>${esc(shortDate(r.from))}</span><span>${esc(shortDate(r.to))}</span></div>${m.tint?`<div class="legend" style="font-size:9px;margin-top:4px">${Object.values(STRESS_LEVELS).map(l=>`<span><span class="dot" style="background:${l.color}"></span> ${esc(l.label)}</span>`).join('')}</div>`:''}</div>`;
 const total=r.moods.reduce((a,b)=>a+b.count,0);
 const rows=r.dates.map((d,i)=>'<tr><td>'+esc(shortDate(d))+'</td>'+r.metrics.map(m=>'<td>'+(m.values[i]===null?'':fmt(m.values[i],m.digits))+'</td>').join('')+'</tr>').reverse().join('');
 return `<!doctype html><html><head><meta charset="utf-8"/><style>
 body{font-family:-apple-system,"Helvetica Neue",sans-serif;color:${INK};margin:0;padding:28px}
 .hero{background:linear-gradient(135deg,#EFE7FF,#E4F6EA);border-radius:22px;padding:22px 24px}
 h1{margin:0;font-size:26px;color:${VIOLET}} .sub{color:${MUTED};font-size:12px;margin-top:4px}
 h2{font-size:15px;margin:22px 0 10px}
 .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
 .tile{border:1px solid #EEEAF6;border-radius:18px;padding:14px;break-inside:avoid}
 .th{font-size:12px;font-weight:700;color:${MUTED};display:flex;align-items:center;gap:6px}.dot{width:10px;height:10px;border-radius:5px;display:inline-block}
 .big{font-size:26px;font-weight:800;margin-top:4px}.big small{font-size:12px;color:${MUTED};font-weight:700}
 .sm{font-size:10px;color:${MUTED};margin-top:2px}.chart{margin-top:10px}.axis{display:flex;justify-content:space-between;font-size:9px;color:${MUTED}}
 .bar{display:flex;height:16px;border-radius:8px;overflow:hidden}.legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;font-size:11px}
 .hab{display:flex;gap:12px}.hab div{flex:1;border:1px solid #EEEAF6;border-radius:14px;padding:10px;font-size:11px;color:${MUTED}}.hab b{display:block;font-size:14px;color:${INK}}
 table{border-collapse:collapse;width:100%;font-size:9.5px;margin-top:6px}th,td{padding:5px;border-bottom:1px solid #EEEAF6;text-align:left}th{background:#F5F1FD}
 .note{background:#F7F6FB;border-radius:12px;padding:12px;font-size:10px;line-height:1.5;color:${MUTED};margin-top:20px}
 .page{page-break-before:always}
 </style></head><body>
 <div class="hero"><h1>Wellness report</h1><div class="sub">${esc(shortDate(r.from))} – ${esc(shortDate(r.to))}, ${r.to.getFullYear()} · Last ${r.days} days · From Apple Health and MoodPals check-ins</div></div>
 <h2>Body</h2><div class="grid">${r.metrics.map(tile).join('')}</div>
 <h2>Moods (${total} ${total===1?'check-in':'check-ins'})</h2>
 ${total?`<div class="bar">${r.moods.map(m=>`<div style="width:${m.count/total*100}%;background:${m.color}"></div>`).join('')}</div><div class="legend">${r.moods.map(m=>`<span><span class="dot" style="background:${m.color}"></span> ${esc(m.mood)} ${m.count}</span>`).join('')}</div>`:'<div class="sm">No check-ins in this period</div>'}
 <h2>Habits</h2><div class="hab">${r.habits.map(h=>`<div>${esc(h.title)}<b>${esc(h.value)}</b></div>`).join('')}</div>
 <div class="note">Personal reference created at the user's request. Stress is a wellness estimate based on HRV and resting heart rate compared with the person's own baseline. It is not a medical diagnosis. Days without data are left empty, not estimated.</div>
 <div class="page"><h2>Daily values</h2><table><thead><tr><th>Date</th>${r.metrics.map(m=>'<th>'+esc(m.title)+' ('+esc(m.unit==='a day'?'steps':m.unit)+')</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>
 </body></html>`;
}

export default function WellnessReportExport(){
 const [days,setDays]=useState<7|30|90>(30),[busy,setBusy]=useState(false),[report,setReport]=useState<Report|null>(null),[sharing,setSharing]=useState(false);
 async function preview(){setBusy(true);try{setReport(await loadReport(days))}catch(e:any){Alert.alert('Report unavailable',e?.message||'Please try again')}finally{setBusy(false)}}
 async function share(){
  if(!report)return;setSharing(true);
  try{
   if(!(await Sharing.isAvailableAsync()))throw Error('Sharing is not available on this device.');
   const file=await Print.printToFileAsync({html:reportHtml(report)});
   await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Share wellness report'});
  }catch(e:any){Alert.alert('Report unavailable',e?.message||'Please try again')}finally{setSharing(false)}
 }
 const total=report?report.moods.reduce((a,b)=>a+b.count,0):0;
 return <View style={s.panel}>
  <View style={{flexDirection:'row',gap:12,alignItems:'center'}}><IconTile icon="document-text" color={VIOLET} size={40}/><View style={{flex:1}}><Text style={s.title}>Wellness report</Text><Text style={s.sub}>Stress, heart, sleep, steps and moods</Text></View></View>
  <View style={s.row}>{([7,30,90] as const).map(n=><TouchableOpacity key={n} disabled={busy} onPress={()=>setDays(n)} style={[s.chip,{backgroundColor:days===n?VIOLET:'#F1EAFC'}]}><Text style={{color:days===n?'#fff':INK,fontWeight:'800'}}>{n} days</Text></TouchableOpacity>)}</View>
  <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={()=>void preview()} style={s.button}>{busy?<ActivityIndicator color="#fff"/>:<Ionicons name="eye" size={19} color="#fff"/>}<Text style={{color:'#fff',fontWeight:'900'}}>{busy?'Preparing…':'Preview report'}</Text></TouchableOpacity>
  <Modal visible={!!report} transparent animationType="slide" onRequestClose={()=>setReport(null)}>
   <View style={{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(29,43,51,0.3)'}}>
    <TouchableOpacity style={StyleSheet.absoluteFill} onPress={()=>setReport(null)} accessibilityLabel="Close"/>
    {report?<View style={s.sheet}>
     <View style={{width:38,height:5,borderRadius:3,backgroundColor:'#D2DAD6',alignSelf:'center',marginBottom:10}}/>
     <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{gap:12,paddingBottom:12}}>
      <View style={s.hero}><Text style={{fontSize:24,fontWeight:'900',color:VIOLET}}>Wellness report</Text><Text style={s.sub}>{shortDate(report.from)} – {shortDate(report.to)} · Last {report.days} days</Text></View>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{report.metrics.map(m=><View key={m.key} style={s.tile}>
       <View style={{flexDirection:'row',alignItems:'center',gap:8}}><IconTile icon={m.icon} color={m.color} size={28}/><Text style={{fontSize:13,fontWeight:'800',color:MUTED}}>{m.title}</Text></View>
       <Text style={{fontSize:24,fontWeight:'900',color:m.avg===null?MUTED:m.color}}>{fmt(m.avg,m.digits)}<Text style={{fontSize:12,color:MUTED}}> {m.unit}</Text></Text>
       <Text style={{fontSize:11,color:MUTED}} numberOfLines={1}>{m.avg===null?'No data':m.note||daysWith(m)+' of '+report.days+' days'}</Text>
       <SvgXml xml={barsSvg(m,140,40)} width="100%" height={40}/>
      </View>)}</View>
      <View style={s.card}>
       <Text style={s.cardTitle}>Moods · {total} {total===1?'check-in':'check-ins'}</Text>
       {total?<><View style={{flexDirection:'row',height:14,borderRadius:7,overflow:'hidden'}}>{report.moods.map(m=><View key={m.mood} style={{flex:m.count,backgroundColor:m.color}}/>)}</View>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{report.moods.map(m=><View key={m.mood} style={{flexDirection:'row',alignItems:'center',gap:5}}><View style={{width:9,height:9,borderRadius:5,backgroundColor:m.color}}/><Text style={{fontSize:12,fontWeight:'700',color:INK}}>{m.mood} {m.count}</Text></View>)}</View></>
        :<Text style={s.sub}>No check-ins in this period</Text>}
      </View>
      <View style={[s.card,{gap:10}]}>
       <Text style={s.cardTitle}>Habits</Text>
       {report.habits.map(h=><View key={h.title} style={{flexDirection:'row',alignItems:'center',gap:10}}><IconTile icon={h.icon} color={h.color} size={30}/><Text style={{flex:1,fontSize:14,fontWeight:'800',color:INK}}>{h.title}</Text><Text style={{fontSize:13,fontWeight:'700',color:MUTED}}>{h.value}</Text></View>)}
      </View>
      <Text style={[s.sub,{textAlign:'center',paddingHorizontal:8}]}>A personal reference, not a diagnosis. The PDF adds a page of daily values.</Text>
     </ScrollView>
     <TouchableOpacity accessibilityRole="button" disabled={sharing} onPress={()=>void share()} style={s.button}>{sharing?<ActivityIndicator color="#fff"/>:<Ionicons name="share-outline" size={20} color="#fff"/>}<Text style={{color:'#fff',fontWeight:'900'}}>Share</Text></TouchableOpacity>
    </View>:null}
   </View>
  </Modal>
 </View>;
}
const s=StyleSheet.create({panel:{backgroundColor:'#fff',borderRadius:23,padding:17,gap:15,shadowColor:'#1E1432',shadowOpacity:0.07,shadowRadius:14,shadowOffset:{width:0,height:5}},title:{fontSize:18,fontWeight:'900',color:INK},sub:{fontSize:12,lineHeight:18,color:MUTED},row:{flexDirection:'row',gap:9},chip:{paddingVertical:10,paddingHorizontal:17,borderRadius:14},button:{height:52,borderRadius:26,backgroundColor:VIOLET,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
 sheet:{backgroundColor:'#fff',borderTopLeftRadius:28,borderTopRightRadius:28,padding:18,paddingBottom:34,maxHeight:'92%'},hero:{backgroundColor:'#F1EAFF',borderRadius:22,padding:18},
 tile:{width:'48.5%',backgroundColor:'#fff',borderRadius:18,borderWidth:1,borderColor:'#EEEAF6',padding:12,gap:4},card:{backgroundColor:'#fff',borderRadius:18,borderWidth:1,borderColor:'#EEEAF6',padding:14,gap:10},cardTitle:{fontSize:15,fontWeight:'900',color:INK}});
