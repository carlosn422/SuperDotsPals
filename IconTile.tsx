import React from 'react';
import {View} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

/** Rounded icon tile with a soft two-tone gradient and a filled glyph in the accent color. */
export function IconTile({icon,color,size=44}:{icon:string;color:string;size?:number}){
 const filled=icon.replace(/-outline$/,'') as keyof typeof Ionicons.glyphMap;
 const id='tile'+color.replace('#','');
 return <View style={{width:size,height:size}} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
  <View style={{position:'absolute',width:size,height:size,borderRadius:size*0.32,backgroundColor:color+'1F'}}/>
  <View style={{flex:1,alignItems:'center',justifyContent:'center'}}><Ionicons name={filled in Ionicons.glyphMap?filled:icon as any} size={size*0.52} color={color}/></View>
 </View>;
}
