import { Card, Screen, SectionTitle } from '@/components/ui';
import { MenuRows } from '@/components/MoreSheet';

/**
 * Reached only by deep link or by the tab bar falling back to navigation — the
 * "More" tab intercepts the press and opens a sheet instead of pushing this
 * screen. Rendering the same rows here keeps a shared link from landing on a
 * blank page.
 */
export default function MoreScreen() {
  return (
    <Screen>
      <SectionTitle>More</SectionTitle>
      <Card>
        <MenuRows onNavigate={() => {}} />
      </Card>
    </Screen>
  );
}
