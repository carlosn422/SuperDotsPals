import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MugIcon } from './MugIcon';

/** Rounded icon tile with a soft two-tone gradient and a filled glyph in the accent color. */
export function IconTile({
  icon,
  color,
  size = 44,
}: {
  icon: string;
  color: string;
  size?: number;
}) {
  const filled = icon.replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap;
  return (
    <View
      style={{ width: size, height: size }}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size * 0.32,
          backgroundColor: color + '1F',
        }}
      />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {filled === 'cafe' ? (
          <MugIcon size={size * 0.66} />
        ) : (
          <Ionicons
            name={filled in Ionicons.glyphMap ? filled : (icon as any)}
            size={size * 0.52}
            color={color}
          />
        )}
      </View>
    </View>
  );
}
