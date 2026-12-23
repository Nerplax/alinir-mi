import { ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Bell, Bookmark, Boxes, Columns3, Flag, LockKeyhole, Palette, Pencil, ShieldCheck } from 'lucide-react-native';
import { reviewDue, type AppState } from '../../../shared/model';
import { RefreshingScroll } from '../../components/RefreshingScroll';
import {
  Empty,
  SectionTitle,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
  SettingsSectionLabel,
} from '../../components/ui';
import { palettes, useTheme } from '../../design/theme';
import { displayName, handleLabel, t } from '../../i18n/locale';
import type { CheckUsername, Perform } from '../../services/connection';
import { SupportPanel } from '../../services/Diagnostics';
import { titles, type Page, type SimplePage } from '../../shell/routes';
import { DeviceNotifications } from '../activity/DeviceNotifications';
import { ReportHistory } from '../activity/Notifications';
import { FollowedSearches } from '../discovery/SearchFollows';
import { WatchList } from '../products/BuyingTools';
import { QuestionRow } from '../questions/QuestionSummary';
import { AccountPanel } from './Account';
import { AppearanceSettings } from './AppearanceSettings';
import { LanguageSettings } from './LanguageSettings';
import { BlockedUsers, LegalLinks } from './Legal';

export function SettingsScreen({
  route,
  state,
  busy,
  perform,
  checkUsername,
  recovery,
  dismissRecovery,
  contentStyle,
  refreshing,
  onRefresh,
  openPage,
  open,
  openShortlist,
}: {
  route: Page['type'] | undefined;
  state: AppState;
  busy: boolean;
  perform: Perform;
  checkUsername?: CheckUsername;
  recovery: string;
  dismissRecovery: () => void;
  contentStyle: StyleProp<ViewStyle>;
  refreshing: boolean;
  onRefresh: () => void;
  openPage: (page: SimplePage) => void;
  open: (id: string) => void;
  openShortlist: () => void;
}) {
  const { layout, settings } = useTheme();
  const refreshProps = { refreshing, onRefresh };
  const due =
    route === 'shoppingSettings'
      ? state.posts.filter(post => post.authorId === state.me.id && !post.monthReview && reviewDue(post))
      : [];
  const shortlistCount = state.me.shortlist?.length ?? 0;
  const ownedCount = state.me.owned?.length ?? 0;
  const followCount = (state.me.following?.length ?? 0) + (state.me.searches?.length ?? 0) + (state.me.watches?.length ?? 0);
  const unreadReports = state.me.reportHistory?.filter(r => !r.read).length ?? 0;
  const modeLabel = t(settings.mode === 'dark' ? 'Koyu' : settings.mode === 'light' ? 'Açık' : 'Cihaz');
  const paletteLabel = settings.accent ? t('Cihaz rengi') : t(palettes[settings.palette].label);

  return (
    <>
      {route === 'settings' && (
        <ScrollView style={layout.flex} contentContainerStyle={contentStyle}>
          <View style={{ gap: 8 }}>
            <SettingsSectionLabel>{t('Hesap')}</SettingsSectionLabel>
            <SettingsGroup>
              <SettingsRow
                grouped
                icon={LockKeyhole}
                title={t(titles.accountSettings)}
                value={state.me.account?.email}
                onPress={() => openPage('accountSettings')}
              />
              <SettingsInsetDivider />
              <SettingsRow
                grouped
                icon={Pencil}
                title={t(titles.profileEdit)}
                value={state.me.username ? handleLabel(state.me) : displayName(state.me.name)}
                onPress={() => openPage('profileEdit')}
              />
            </SettingsGroup>
          </View>

          <View style={{ gap: 8 }}>
            <SettingsSectionLabel>{t('Tercihler')}</SettingsSectionLabel>
            <SettingsGroup>
              <SettingsRow
                grouped
                icon={Palette}
                title={t(titles.appearanceSettings)}
                value={`${modeLabel} · ${paletteLabel}`}
                onPress={() => openPage('appearanceSettings')}
              />
              <SettingsInsetDivider />
              <SettingsRow
                grouped
                icon={Bell}
                title={t(titles.notificationSettings)}
                onPress={() => openPage('notificationSettings')}
              />
            </SettingsGroup>
          </View>

          <View style={{ gap: 8 }}>
            <SettingsSectionLabel>{t('Alışveriş ve destek')}</SettingsSectionLabel>
            <SettingsGroup>
              <SettingsRow
                grouped
                icon={Bookmark}
                title={t(titles.shoppingSettings)}
                badge={shortlistCount > 0 ? `${shortlistCount}/3` : undefined}
                onPress={() => openPage('shoppingSettings')}
              />
              <SettingsInsetDivider />
              <SettingsRow
                grouped
                icon={ShieldCheck}
                title={t(titles.safetySettings)}
                badge={unreadReports > 0 ? String(unreadReports) : undefined}
                onPress={() => openPage('safetySettings')}
              />
            </SettingsGroup>
          </View>
        </ScrollView>
      )}
      {route === 'accountSettings' && (
        <ScrollView style={layout.flex} contentContainerStyle={contentStyle} keyboardShouldPersistTaps="handled">
          <AccountPanel
            key={state.me.id}
            recovery={recovery}
            dismissRecovery={dismissRecovery}
            me={state.me}
            busy={busy}
            perform={perform}
            checkUsername={checkUsername}
          />
        </ScrollView>
      )}
      {route === 'appearanceSettings' && (
        <ScrollView style={layout.flex} contentContainerStyle={contentStyle}>
          <AppearanceSettings />
          <LanguageSettings />
        </ScrollView>
      )}
      {route === 'notificationSettings' && (
        <ScrollView style={layout.flex} contentContainerStyle={contentStyle}>
          <DeviceNotifications me={state.me} perform={perform} />
        </ScrollView>
      )}
      {route === 'shoppingSettings' && (
        <RefreshingScroll style={layout.flex} contentContainerStyle={contentStyle} {...refreshProps}>
          <SettingsGroup>
            <SettingsRow
              grouped
              icon={Columns3}
              title={t('Kısa listem')}
              subtitle={t('Seçtiğin modelleri yan yana karşılaştır')}
              badge={`${shortlistCount}/3`}
              onPress={openShortlist}
            />
            <SettingsInsetDivider />
            <SettingsRow
              grouped
              icon={Boxes}
              title={t('Kullandığım ürünler')}
              subtitle={t('Sahip olduğun ürünlerde soruları gör')}
              badge={ownedCount > 0 ? String(ownedCount) : undefined}
              onPress={() => openPage('owned')}
            />
            <SettingsInsetDivider />
            <SettingsRow
              grouped
              icon={Bell}
              title={t('Takipler')}
              subtitle={t('Takip edilen sorular, aramalar ve fiyat uyarıları')}
              badge={followCount > 0 ? String(followCount) : undefined}
              onPress={() => openPage('followed')}
            />
          </SettingsGroup>
          {!!due.length && (
            <View style={layout.panel}>
              <Text style={layout.heading}>{t('Bir ay sonra yine alır mıydın?')}</Text>
              {due.map(post => (
                <QuestionRow key={post.id} post={post} onOpen={open} />
              ))}
            </View>
          )}
        </RefreshingScroll>
      )}
      {route === 'safetySettings' && (
        <RefreshingScroll style={layout.flex} contentContainerStyle={contentStyle} {...refreshProps}>
          <SettingsGroup>
            <SettingsRow
              grouped
              icon={Flag}
              title={t('Şikâyetlerim')}
              subtitle={t('Gönderdiğin bildirimlerin inceleme durumu')}
              badge={unreadReports > 0 ? String(unreadReports) : undefined}
              onPress={() => openPage('reports')}
            />
          </SettingsGroup>
          <SupportPanel me={state.me} perform={perform} busy={busy} />
          <View style={layout.panel}>
            <SectionTitle icon={ShieldCheck}>{t('Sözleşmeler ve destek')}</SectionTitle>
            <LegalLinks compact />
          </View>
          <BlockedUsers state={state} perform={perform} busy={busy} />
        </RefreshingScroll>
      )}
      {route === 'reports' && (
        <RefreshingScroll style={layout.flex} contentContainerStyle={contentStyle} {...refreshProps}>
          <ReportHistory state={state} perform={perform} busy={busy} />
        </RefreshingScroll>
      )}
      {route === 'followed' && (
        <RefreshingScroll style={layout.flex} contentContainerStyle={contentStyle} {...refreshProps}>
          <View style={layout.stack}>
            <SectionTitle icon={Bell}>{t('Takip edilen sorular')}</SectionTitle>
            {state.me.following?.length ? (
              state.posts
                .filter(post => state.me.following?.includes(post.id))
                .map(post => <QuestionRow key={post.id} post={post} onOpen={open} />)
            ) : (
              <Empty icon={Bell} message={t('Henüz takip ettiğin soru yok.')} />
            )}
          </View>
          <FollowedSearches me={state.me} busy={busy} perform={perform} />
          <WatchList state={state} />
        </RefreshingScroll>
      )}
    </>
  );
}
