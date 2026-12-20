import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useThemeFonts } from '../ui/fonts';
import { T } from '../ui/theme';

export default function RootLayout() {
  const fontsReady = useThemeFonts();
  if (!fontsReady) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: T.bg }, animation: 'fade' }}>
        <Stack.Screen name="raid" options={{ gestureEnabled: false }} />
        <Stack.Screen name="debrief" options={{ gestureEnabled: false }} />
        <Stack.Screen name="intro" options={{ gestureEnabled: false, animation: "fade" }} />
      </Stack>
    </SafeAreaProvider>
  );
}
