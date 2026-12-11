import React,{useEffect,useRef,useState} from 'react';
import {Keyboard,KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,Text,TextInput,TouchableOpacity,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {CT,SheetGrabber} from './CircleComponents';
import {Emoji,EmojiStyle} from './EmojiCatalog';
import {holdCelebrations} from './KindnessRewards';
import {CircleMood,REACTION_LABELS} from './LittleSignalsData';

export const MESSAGE_LIMIT=50;
const shortLabels:Record<string,string>={'🫂':'Big hug','🤗':'Big hug','🌿':'Breathe','🫶':'Here for you','❤️':'Thinking of you','💪':'You’ve got this','🌙':'Rest well','☀️':'Sunshine'};
export const reactionShortLabel=(e:string)=>shortLabels[e]||REACTION_LABELS[e]||e;
const suggestions:Record<string,string[]>={
 '🫂':['Sending you a big hug','I’m right here with you','You’re not alone','Take all the time you need'],
 '🤗':['Sending you a big hug','I’m right here with you','You’re not alone','Take all the time you need'],
 '🌿':['One breath at a time','Sending you calm energy','Take a moment for yourself','No rush. Take your time.'],
 '🫶':['I’m right here with you','Thinking of you today','Take all the time you need','You’re not alone ❤️','I’m here if you need me','Call me anytime'],
 '❤️':['Thinking of you today','Sending you love','You mean a lot to me','I’m glad you’re in my life'],
 '💪':['One step at a time','I believe in you','You don’t have to do it all today','I’m cheering you on'],
 '🌙':['Rest if you can','You did enough today','Take it easy tonight','Hope you get some good rest'],
};
const moodSuggestions:Partial<Record<CircleMood,string[]>>={Joyful:['So happy for you','You deserve this moment','Love seeing you happy','Celebrating with you'],Sad:['I’m here for you','It’s okay to feel this','Take all the time you need','You’re not alone'],Anxious:['One step at a time','No need to rush','I’m here with you','Take a moment for yourself'],Calm:['Enjoy this moment','Wishing you a peaceful day','So glad you have some calm','Take your time'],Angry:['I’m here if you need me','Take some space if you need it','One breath at a time','You don’t have to solve everything now'],Tired:['Take it easy today','Rest if you can','You did enough','Thinking of you']};
export type ComposeChoice={emoji:string;label:string;style?:EmojiStyle;mood?:CircleMood};
export default function CircleMessageSheet({choice,allowText=true,onClose,onSend}:{choice:ComposeChoice|null;allowText?:boolean;onClose:()=>void;onSend:(message?:string)=>Promise<boolean>}){
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [failed,setFailed]=useState(false);const lock=useRef(false);
 const insets=useSafeAreaInsets();
 useEffect(()=>{setMessage('');setFailed(false)},[choice?.emoji,choice?.label,!!choice]);
 useEffect(()=>{if(!choice)return;holdCelebrations(true);return()=>holdCelebrations(false)},[!!choice]);
 const close=()=>{if(!lock.current){Keyboard.dismiss();onClose()}};
 const send=async(withText:boolean)=>{if(lock.current||!choice||withText&&(!allowText||!message.trim()||message.trim().length>MESSAGE_LIMIT))return;lock.current=true;setBusy(true);setFailed(false);Keyboard.dismiss();try{const ok=await onSend(withText?message.trim():undefined);if(ok)onClose();else setFailed(true)}catch{setFailed(true)}finally{lock.current=false;setBusy(false)}};
 const button=(label:string,withText:boolean,primary:boolean)=>{const disabled=busy||(withText&&(!message.trim()||message.trim().length>MESSAGE_LIMIT));return <TouchableOpacity accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={()=>void send(withText)} style={{minHeight:46,borderRadius:17,padding:12,justifyContent:'center',alignItems:'center',backgroundColor:primary?CT.primary:'#fff',borderWidth:1,borderColor:primary?CT.primary:CT.line,opacity:disabled ? .45 : 1}}><Text style={{fontSize:15,fontWeight:'800',color:primary?'#fff':CT.ink}}>{busy?'Sending…':label}</Text></TouchableOpacity>};
 return <Modal visible={!!choice} transparent animationType="slide" onRequestClose={close}>
  <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,justifyContent:'flex-end'}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Close message" onPress={close} style={{position:'absolute',top:0,bottom:0,left:0,right:0,backgroundColor:'rgba(32,23,46,.28)'}}/>
   {choice?<View style={{maxHeight:'90%',backgroundColor:'#FFFCFA',borderTopLeftRadius:28,borderTopRightRadius:28,paddingHorizontal:18,paddingBottom:Math.max(14,insets.bottom),gap:12}}>
    <SheetGrabber/>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={{width:48,height:48,borderRadius:24,backgroundColor:'#F3EAF9',alignItems:'center',justifyContent:'center'}}><Emoji e={choice.emoji} style={choice.style||'standard'} size={28}/></View><View style={{flex:1}}><Text accessibilityRole="header" style={{fontSize:19,fontWeight:'900',color:CT.ink}}>Send “{choice.label}”</Text><Text style={{fontSize:13,color:CT.muted}}>{allowText?'Add a few words or just send the emoji.':'Send a Little Signal without a message.'}</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10}><Ionicons name="close" size={24} color={CT.ink}/></TouchableOpacity></View>
    {allowText?<ScrollView style={{flexShrink:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12}}>
     <Text style={{fontSize:13,fontWeight:'800',color:CT.ink}}>Quick suggestions</Text>
     <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>{(suggestions[choice.emoji]||(choice.mood&&moodSuggestions[choice.mood])||['Thinking of you today','I’m here if you need me','Sending you some support','Hope your day goes well']).map(t=><TouchableOpacity key={t} accessibilityRole="button" accessibilityState={{selected:message===t}} onPress={()=>setMessage(t.slice(0,MESSAGE_LIMIT))} disabled={busy} style={{borderRadius:18,paddingHorizontal:11,paddingVertical:9,backgroundColor:message===t?'#F5DFE6':'#F5F2F7',borderWidth:1,borderColor:message===t?'#EAB1BF':'#ECE7F1'}}><Text style={{fontSize:13,color:CT.ink,fontWeight:'600'}}>{t}</Text></TouchableOpacity>)}</View>
     <TextInput accessibilityLabel="Optional message" placeholder="Write your own message (optional)" placeholderTextColor={CT.muted} value={message} onChangeText={setMessage} multiline maxLength={MESSAGE_LIMIT} editable={!busy} style={{minHeight:74,borderRadius:16,padding:12,backgroundColor:'#fff',borderWidth:1,borderColor:CT.line,fontSize:15,color:CT.ink,textAlignVertical:'top'}}/>
     <Text style={{textAlign:'right',fontSize:12,color:CT.muted}}>{message.length}/{MESSAGE_LIMIT}</Text>
    </ScrollView>:null}
    {failed?<Text accessibilityLiveRegion="polite" style={{fontSize:13,color:CT.danger}}>Could not send. Your message is still here.</Text>:null}
    {allowText?button('Send with message',true,true):null}
    {button('Send emoji only',false,!allowText)}
   </View>:null}
  </KeyboardAvoidingView>
 </Modal>;
}
