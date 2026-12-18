import { Tabs, type BottomTabBarProps, BottomTabBarHeightCallbackContext } from 'expo-router/tabs';
import { useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Press, type IconName } from '../../components/ui';
import { color, font, radius, size, space, themed } from '../../theme';

const TABS: Record<string, { title: string; icon: IconName; on: IconName }> = {
  index: { title: 'Today', icon: 'sunny-outline', on: 'sunny' },
  timetable: { title: 'Timetable', icon: 'calendar-outline', on: 'calendar' },
  tasks: { title: 'Tasks', icon: 'checkbox-outline', on: 'checkbox' },
  notes: { title: 'Notes', icon: 'document-text-outline', on: 'document-text' },
  progress: { title: 'Progress', icon: 'stats-chart-outline', on: 'stats-chart' },
};

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const onHeight = useContext(BottomTabBarHeightCallbackContext);
  return (
    <View style={[s.outer, { paddingBottom: Math.max(insets.bottom, space.sm) }]} onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)} pointerEvents="box-none">
    <View style={s.wrap} accessibilityRole="tablist">
      {state.routes.map((route, i) => {
        const t = TABS[route.name] ?? { title: route.name, icon: 'ellipse-outline', on: 'ellipse' };
        const on = state.index === i;
        return (
          <Press key={route.key} onPress={() => !on && navigateToTab(route.key)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.title} testID={`tab-${route.name}`}>
            <View style={[s.pill, on && { backgroundColor: color.accentDim, borderColor: color.accentEdge }]}>
              <Icon name={on ? t.on : t.icon} size={22} color={on ? color.accentText : color.subtle} />
            </View>
            <Text style={[s.label, { color: on ? color.accentText : color.subtle }]} numberOfLines={1}>
              {t.title}
            </Text>
          </Press>
        );
      })}
    </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="timetable" />
      <Tabs.Screen name="tasks" />
      <Tabs.Screen name="notes" />
      <Tabs.Screen name="progress" />
    </Tabs>
  );
}

const s = themed(() =>
  StyleSheet.create({
    outer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.md },
    wrap: { flexDirection: 'row', backgroundColor: color.tabBar, borderRadius: radius.xl, borderWidth: 1, borderColor: color.border, paddingVertical: space.xs, paddingHorizontal: space.xs, shadowColor: color.shadow, shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 58, borderRadius: radius.md },
    pill: { width: 52, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
    label: { fontFamily: font.bodyBold, fontSize: size.tiny, letterSpacing: 0.2 },
  }),
);
