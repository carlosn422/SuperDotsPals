import React,{useEffect,useRef} from 'react';
import {AccessibilityInfo,Animated,Easing,Text,View} from 'react-native';
import {useFonts,Fredoka_700Bold} from '@expo-google-fonts/fredoka';

const OUTLINE='#3B1340';
const LETTERS=[...'MoodPals'].map((ch,i)=>({ch,color:i<4?'#FF8A1F':'#22BDB8'}));
// React Native has no text stroke, so the outline is dark copies of each letter nudged around it, plus a deeper one below for depth.
const RING=[[-3,0],[3,0],[0,-3],[0,3],[-2,-2],[2,-2],[-2,2],[2,2],[0,6],[-2,5],[2,5]];
const font={fontFamily:'Fredoka_700Bold',fontSize:54,lineHeight:68} as const;

export default function WiggleLogo(){
 const [loaded]=useFonts({Fredoka_700Bold});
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
  {loaded?<>
   <View style={{flexDirection:'row'}}>{LETTERS.map((l,i)=><Animated.View key={i} style={{marginHorizontal:-1,transform:[
     {translateY:anims[i].interpolate({inputRange:[0,1],outputRange:[0,-16]})},
     {rotate:anims[i].interpolate({inputRange:[0,1],outputRange:['0deg',i%2?'8deg':'-8deg']})}]}}>
    {RING.map(([x,y],k)=><Text key={k} style={[font,{position:'absolute',left:x,top:y,color:OUTLINE}]}>{l.ch}</Text>)}
    <Text style={[font,{color:l.color}]}>{l.ch}</Text>
   </Animated.View>)}</View>
   <View style={{width:150,height:34,marginTop:-6,borderBottomWidth:9,borderLeftWidth:3,borderRightWidth:3,borderColor:OUTLINE,borderBottomLeftRadius:80,borderBottomRightRadius:80,borderTopColor:'transparent'}}/>
  </>:null}
 </View>;
}
