import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { C } from '../ui/kit';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'fade' }}>
        <Stack.Screen name="raid" options={{ gestureEnabled: false }} />
        <Stack.Screen name="debrief" options={{ gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
