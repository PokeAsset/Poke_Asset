import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer, DarkTheme, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { applyTheme, colors, Mode } from './src/theme';
import { ThemeModeCtx } from './src/themeMode';
import { StoreProvider } from './src/store';
import { AuthProvider } from './src/auth';
import { CloudProvider } from './src/cloud';
import MenuDrawer from './src/MenuDrawer';
import Home from './src/screens/Home';
import Assistant from './src/screens/Assistant';
import Scan, { SealedScan } from './src/screens/Scan';
import MyCards from './src/screens/MyCards';
import Alerts from './src/screens/Alerts';
import Grade from './src/screens/Grade';
import Market from './src/screens/Market';
import SaleStaging from './src/screens/SaleStaging';
import Store from './src/screens/Store';
import MyOrders from './src/screens/MyOrders';
import EbayListings from './src/screens/EbayListings';
import Legal from './src/screens/Legal';
import Feedback from './src/screens/Feedback';
import FeedbackFab from './src/FeedbackFab';
import ImportExport from './src/screens/ImportExport';
import InstallHint from './src/InstallHint';
import { track, trackScreen } from './src/analytics';
import Deals from './src/screens/Deals';
import SetPlanner from './src/screens/SetPlanner';
import MarketOps from './src/screens/MarketOps';
import DataHealth from './src/screens/DataHealth';
import Trade from './src/screens/Trade';
import CardDetail from './src/screens/CardDetail';
import { CardDatabase, Placeholder } from './src/screens/Misc';
import Wishlist from './src/screens/Wishlist';
import Sets, { SetDetail } from './src/screens/Sets';
import Sealed, { SealedSet } from './src/screens/Sealed';
import Account from './src/screens/Account';
import Seller from './src/screens/Seller';
import Shoebox from './src/screens/Shoebox';
import CashOut from './src/screens/CashOut';
import ScamCheck from './src/screens/ScamCheck';
import BinderScan from './src/screens/BinderScan';
import Check from './src/screens/Check';
import Sell from './src/screens/Sell';
import { useShowMore } from './src/features';

export const rootRef = createNavigationContainerRef<any>();
const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  Home: ['home-outline', 'home'],
  Check: ['pricetag-outline', 'pricetag'],
  Sell: ['location-outline', 'location'],
  GradeTab: ['speedometer-outline', 'speedometer'],
  Assistant: ['sparkles-outline', 'sparkles'],
  Scan: ['scan-outline', 'scan'],
  eBay: ['pricetags-outline', 'pricetags'],
  Collection: ['library-outline', 'library'],
  Alerts: ['notifications-outline', 'notifications'],
  Box: ['archive-outline', 'archive'],
  Cash: ['cash-outline', 'cash'],
};

function Tabs() {
  const more = useShowMore();
  // Hidden tabs stay registered (so links to them still work) but have no button in the tab bar.
  const hide = more ? {} : { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } };
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.amber,
        tabBarInactiveTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11 },
        tabBarAllowFontScaling: false,
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={ICONS[route.name][focused ? 1 : 0]} size={size + 4} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Home" component={Home} options={hide} />
      <Tab.Screen name="Scan" component={Scan} />
      <Tab.Screen name="Box" component={Shoebox} options={{ title: 'My Box' }} />
      <Tab.Screen name="Cash" component={CashOut} options={{ title: 'Cash Out' }} />
      <Tab.Screen name="Check" component={Check} options={{ title: 'Price check', ...hide }} />
      <Tab.Screen name="Sell" component={Sell} options={{ title: 'Where to sell', ...hide }} />
      <Tab.Screen name="GradeTab" component={Grade} options={{ title: 'Grading', ...hide }} />
      <Tab.Screen name="Assistant" component={Assistant} options={hide} />
      <Tab.Screen name="eBay" component={EbayListings} options={{ title: 'eBay listings', ...hide }} />
      <Tab.Screen name="Collection" component={MyCards} options={hide} />
      <Tab.Screen name="Alerts" component={Alerts} options={hide} />
    </Tab.Navigator>
  );
}

const drawerNav = {
  navigate: (name: string, params?: object) => {
    if (rootRef.isReady()) rootRef.navigate(name, params);
  },
};

const MODE_KEY = 'pokeasset.theme';

export default function App() {
  const [mode, setMode] = useState<Mode | null>(null);
  const navState = useRef<any>(undefined);
  const [current, setCurrent] = useState<string | undefined>(undefined);

  useEffect(() => {
    (async () => {
      let m: Mode = 'dark';
      try {
        const saved = await AsyncStorage.getItem(MODE_KEY);
        if (saved === 'light' || saved === 'dark') m = saved;
      } catch {
        // storage unavailable: default to dark
      }
      applyTheme(m);
      setMode(m);
    })();
  }, []);

  const toggle = useCallback(() => {
    setMode((prev) => {
      const next: Mode = prev === 'light' ? 'dark' : 'light';
      if (rootRef.isReady()) navState.current = rootRef.getRootState();
      applyTheme(next);
      AsyncStorage.setItem(MODE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  if (mode === null) return null;

  const navTheme = {
    ...(mode === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(mode === 'dark' ? DarkTheme : DefaultTheme).colors,
      background: colors.bg,
      card: colors.bg,
      border: colors.border,
      text: colors.text,
    },
  };

  return (
    <ThemeModeCtx.Provider value={{ mode, toggle }}>
      <SafeAreaProvider>
        <AuthProvider>
        <StoreProvider>
        <CloudProvider>
          {/* key remounts the screens so every style picks up the new colours; navigation state is restored */}
          <NavigationContainer
            key={mode}
            theme={navTheme}
            ref={rootRef}
            initialState={navState.current}
            onReady={() => {
              track('app_open');
              setCurrent(rootRef.getCurrentRoute()?.name);
            }}
            onStateChange={() => {
              const name = rootRef.getCurrentRoute()?.name;
              trackScreen(name);
              setCurrent(name);
            }}
          >
            <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
            <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
              <Stack.Screen name="Tabs" component={Tabs} />
              <Stack.Screen name="CardDetail" component={CardDetail} />
              <Stack.Screen name="CardDatabase" component={CardDatabase} />
              <Stack.Screen name="Sets" component={Sets} />
              <Stack.Screen name="SetDetail" component={SetDetail} />
              <Stack.Screen name="Sealed" component={Sealed} />
              <Stack.Screen name="SealedSet" component={SealedSet} />
              <Stack.Screen name="Account" component={Account} />
              <Stack.Screen name="Wishlist" component={Wishlist} />
              <Stack.Screen name="SealedScan" component={SealedScan} />
              <Stack.Screen name="Grade" component={Grade} />
              <Stack.Screen name="Market" component={Market} />
              <Stack.Screen name="SaleStaging" component={SaleStaging} />
              <Stack.Screen name="Store" component={Store} />
              <Stack.Screen name="MyOrders" component={MyOrders} />
              <Stack.Screen name="EbayListings" component={EbayListings} />
              <Stack.Screen name="MarketOps" component={MarketOps} />
              <Stack.Screen name="DataHealth" component={DataHealth} />
              <Stack.Screen name="Trade" component={Trade} />
              <Stack.Screen name="Placeholder" component={Placeholder} />
              <Stack.Screen name="Legal" component={Legal} />
              <Stack.Screen name="Deals" component={Deals} />
              <Stack.Screen name="SetPlanner" component={SetPlanner} />
              <Stack.Screen name="Feedback" component={Feedback} />
              <Stack.Screen name="ImportExport" component={ImportExport} />
              <Stack.Screen name="Seller" component={Seller} />
              <Stack.Screen name="Shoebox" component={Shoebox} />
              <Stack.Screen name="ScamCheck" component={ScamCheck} />
              <Stack.Screen name="BinderScan" component={BinderScan} />
            </Stack.Navigator>
            <MenuDrawer navigation={drawerNav} />
            <InstallHint />
            <FeedbackFab route={current} onPress={() => rootRef.isReady() && rootRef.navigate('Feedback', { from: current })} />
          </NavigationContainer>
        </CloudProvider>
        </StoreProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </ThemeModeCtx.Provider>
  );
}
