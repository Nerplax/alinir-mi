import type { ComponentRef, Ref } from 'react';
import { Platform, RefreshControl, ScrollView, View, type ScrollViewProps, type ViewStyle } from 'react-native';
import { useTheme } from '../design/theme';

type Props = ScrollViewProps & {
  refreshing: boolean;
  onRefresh: () => void;
  ref?: Ref<ComponentRef<typeof ScrollView>>;
};

const webOverscroll = { overscrollBehaviorY: 'contain' } as ViewStyle;

/**
 * Native pull-to-refresh wrapper using platform RefreshControl on both iOS and Android,
 * avoiding fragile JS-thread PanGesture interception.
 */
export function RefreshingScroll({ refreshing, onRefresh, ref, style, ...props }: Props) {
  const { color } = useTheme();
  const web = Platform.OS === 'web';
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <ScrollView
        {...props}
        ref={ref}
        style={[{ flex: 1 }, style, web && webOverscroll]}
        refreshControl={
          web ? undefined : (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={color.primary}
              colors={[color.primary]}
              progressBackgroundColor={color.paper}
            />
          )
        }
      />
    </View>
  );
}
