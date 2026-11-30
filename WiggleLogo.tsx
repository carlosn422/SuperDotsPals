import React,{useEffect,useRef} from 'react';
import {AccessibilityInfo,Animated,Easing,View} from 'react-native';

const LETTERS=[...'MoodPals'].map((ch,i)=>({ch,color:i<4?'#F28C38':'#3E9C96'}));

export default function WiggleLogo(){
 const anims=useRef(LETTERS.map(()=>new Animated.Value(0))).current;
 useEffect(()=>{
  let loop:Animated.CompositeAnimation|undefined,cancelled=false;
  AccessibilityInfo.isReduceMotionEnabled().then(reduce=>{
   if(reduce||cancelled)return;
   loop=Animated.loop(Animated.stagger(90,anims.map(a=>Animated.sequence([
    Animated.timing(a,{toValue:1,duration:220,easing:Easing.out(Easing.quad),useNativeDriver:true}),
    Animated.timing(a,{toValue:0,duration:320,easing:Easing.bounce,useNativeDriver:true})]))));
   loop.start();
  }).catch(()=>{});
  return ()=>{cancelled=true;loop?.stop()};
 },[]);
 return <View accessible accessibilityRole="progressbar" accessibilityLabel="MoodPals is loading" style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#E6F6EF'}}>
  <View style={{flexDirection:'row'}}>{LETTERS.map((l,i)=><Animated.Text key={i} style={{fontSize:52,fontWeight:'900',letterSpacing:-1,color:l.color,textShadowColor:'#2B2340',textShadowOffset:{width:0,height:3},textShadowRadius:0,
   transform:[{translateY:anims[i].interpolate({inputRange:[0,1],outputRange:[0,-16]})},{rotate:anims[i].interpolate({inputRange:[0,1],outputRange:['0deg',i%2?'8deg':'-8deg']})}]}}>{l.ch}</Animated.Text>)}</View>
 </View>;
}
