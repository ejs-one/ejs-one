import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { SchoolHeader } from '@/components/SchoolHeader';
import { MoreSheet } from '@/components/MoreSheet';

/**
 * Four destinations in the bar — a phone app never fits more — mirroring the
 * web app's bottom tab bar. Parents get their one action (report an absence);
 * staff get homework, which is what they check daily. Everything else sits
 * behind a fifth "More" tab that opens a sheet instead of navigating, the same
 * split the web app makes below md, so the rest of the app is one tap away
 * rather than buried in the home page's scroll.
 *
 * Those secondary pages live in this folder too, registered with `href: null`.
 * They used to sit at the app root, which made them Stack screens: tapping one
 * in the More sheet pushed it on top of the tab navigator, so the page filled
 * the screen and the tab bar disappeared with the tabs behind it. As hidden
 * tabs they keep the bar, and the header can name the page.
 */

/** Destinations that appear in the bar. Everything else is a hidden tab. */
const VISIBLE_TABS = ['index', 'attendance', 'report-absence', 'assignments', 'messages', 'more'];

export default function TabLayout() {
  const { role } = useAuth();
  const isParent = role === 'parent';
  const [showMore, setShowMore] = useState(false);
  const pathname = usePathname();

  // "(tabs)/fees" -> "fees". Drives the header title and whether a back
  // chevron makes sense.
  const route = pathname.split('/').filter(Boolean).pop() ?? 'index';
  const isRootTab = VISIBLE_TABS.includes(route);

  return (
    <View style={styles.shell}>
      {/*
        The header sits above the tab navigator rather than in its screenOptions.
        js-tabs renders a bottom-tab navigator, which has no header at all — the
        headerStyle and headerRight that used to be passed here were accepted by
        TypeScript and then ignored at runtime, which is why the notification
        bell never appeared on Home, Attendance or Messages. Rendering it as a
        sibling gives every tab screen the same fixed school header the web
        portal has, and puts the bell back.
      */}
      {/*
        No page title in the header. The crest plus "Sunnydale Secondary /
        Sunnydale One" is the whole identity, and repeating the page name there
        put it a second time on top of the page's own heading. Which page you
        are on is carried by the highlighted tab icon and the content itself.
      */}
      <SchoolHeader back={!isRootTab} />

      <Tabs
        screenOptions={{
          tabBarActiveTintColor: '#36404f',
          tabBarInactiveTintColor: '#94a3b8',
          // The tab navigator draws a header of its own, titled from each
          // screen's `title` option — so every tab got a second white bar
          // reading "Home", "Messages", "Attendance" directly beneath the school
          // header. The school header above is the only header this app wants,
          // so the navigator's is switched off here. screenOptions applies to
          // every screen in the navigator, which is why one line covers them all.
          headerShown: false,
          // The school header already says where you are, so the bar carries
          // icons only. The label is kept as the accessibility name so a screen
          // reader still announces which tab a button is.
          tabBarShowLabel: false,
          tabBarIconStyle: { marginTop: 2 },
        }}
      >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: 'Attendance',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="clipboard-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="report-absence"
        options={{
          title: 'Report',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="alert-circle-outline" size={size} color={color} />
          ),
          // Staff never see it; they read the queue in the register portal.
          href: isParent ? '/report-absence' : null,
        }}
      />
      <Tabs.Screen
        name="assignments"
        options={{
          title: 'Homework',
          tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" size={size} color={color} />,
          // A parent reaches homework from the home page; the route stays
          // addressable while the button is hidden.
          href: isParent ? null : '/assignments',
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubbles-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="ellipsis-horizontal" size={size} color={color} />
          ),
        }}
        // Intercept the press: a sheet over the current screen, not a
        // navigation, so dismissing it returns you exactly where you were.
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            setShowMore(true);
          },
        }}
      />

      {/*
        The More destinations. `href: null` keeps them out of the bar while the
        route stays addressable, so the sheet's router.push still lands on them
        — inside the tabs navigator, which is the whole point: the bar and the
        school header stay put instead of the page arriving on its own.
      */}
      <Tabs.Screen name="announcements" options={{ href: null, title: 'Announcements' }} />
      <Tabs.Screen name="events" options={{ href: null, title: 'Events' }} />
      <Tabs.Screen name="meetings" options={{ href: null, title: 'Meetings' }} />
      <Tabs.Screen name="my-children" options={{ href: null, title: 'My children' }} />
      <Tabs.Screen name="fees" options={{ href: null, title: 'School fees' }} />
      <Tabs.Screen name="learner-log" options={{ href: null, title: 'Learner log' }} />
      <Tabs.Screen name="admin" options={{ href: null, title: 'Administration' }} />
      {/* Reached from the header bell, and it had the same fault as the More
          destinations: as a Stack screen it arrived on its own with no tab bar. */}
      <Tabs.Screen name="notifications" options={{ href: null, title: 'Notifications' }} />
      {/* The staff register portal, carried inside the app. Hidden from the bar
          because it means nothing to a parent, and reached from the More sheet.
          The screen re-checks the staff role before handing over the session, so
          this entry is a convenience rather than what keeps a parent out. */}
      <Tabs.Screen name="register" options={{ href: null, title: 'Register portal' }} />
      </Tabs>

      <MoreSheet visible={showMore} onClose={() => setShowMore(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  // flex: 1 so the tab navigator takes the space below the header rather than
  // the header pushing the navigator off the bottom of the screen.
  shell: { flex: 1, backgroundColor: '#ffffff' },
});
