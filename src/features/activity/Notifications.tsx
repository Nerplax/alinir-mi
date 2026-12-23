import { useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, BellPlus, CheckCheck, CircleCheck, Flag, MessageCircle, Tag, Timer } from 'lucide-react-native';
import type { AppState } from '../../../shared/model';
import {
  ActionPill,
  Avatar,
  Empty,
  IconButton,
  SegmentedControl,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
  SettingsSectionLabel,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { dateLabel, decisionLabel, displayName, handleLabel, msg, notification, relativeTime, t } from '../../i18n/locale';
import type { Perform } from '../../services/connection';
import { reportReason } from '../account/Legal';
import { ProductNavigation } from '../products/ProductNavigation';
import { consultationTally } from '../questions/Consultation';

export function Updates({
  state,
  perform,
  onOpen,
  onFollowed,
  onReports,
  busy,
}: {
  state: AppState;
  perform: Perform;
  onOpen: (id: string, entryId?: string) => void;
  onFollowed: () => void;
  onReports: () => void;
  busy: boolean;
}) {
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const toast = useToast();
  const nav = useContext(ProductNavigation);
  const notices = state.me.notices ?? [];
  const reports = state.me.reportHistory ?? [];
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const unreadNotices = notices.filter(n => !n.read).length;
  const unreadReports = reports.filter(report => !report.read).length;
  const unread = unreadNotices > 0 || unreadReports > 0;
  const readGroups = filter === 'all' ? [false, true] : [false];

  return (
    <View style={layout.stack}>
      <SegmentedControl
        label={t('Bildirimler')}
        value={filter}
        onChange={setFilter}
        items={[
          { value: 'all', label: t('Tümü') },
          { value: 'unread', label: unreadNotices ? `${t('Okunmamış')} · ${unreadNotices}` : t('Okunmamış') },
        ]}
      />

      <View style={[layout.between, { flexWrap: 'wrap', gap: 8 }]}>
        <ActionPill icon={BellPlus} title={t('Takipler')} onPress={onFollowed} />
        {unread && (
          <ActionPill
            icon={CheckCheck}
            tone="primary"
            title={t('Tümünü okundu yap')}
            disabled={busy}
            onPress={() => {
              void perform({ type: 'readNotices' });
              toast(t('Tüm bildirimler okundu işaretlendi.'));
            }}
          />
        )}
      </View>

      {unreadReports > 0 && (
        <SettingsGroup>
          <SettingsRow
            grouped
            icon={Flag}
            title={t('Şikâyetlerinde yeni gelişme')}
            badge={String(unreadReports)}
            onPress={onReports}
          />
        </SettingsGroup>
      )}

      {(filter === 'all' ? !notices.length : !unread) && (
        <Empty
          icon={Bell}
          message={t(filter === 'all' ? 'Henüz bildirim yok.' : 'Okunmamış bildirimin yok.')}
        />
      )}

      {readGroups.map(read => {
        const rows = notices.filter(notice => notice.read === read);
        if (!rows.length) return null;
        return (
          <View key={String(read)}>
            <SettingsSectionLabel>{t(read ? 'Öncekiler' : 'Yeni')}</SettingsSectionLabel>
            <SettingsGroup>
              {rows.map((n, index) => {
                const post = n.kind ? state.posts.find(item => item.id === n.postId) : undefined;
                const outcome = decisionLabel(post);
                let title = notification(n.text);
                if (n.kind === 'decision' && outcome && post) {
                  title = [msg('Karar belli oldu · {0}', outcome), post.question].join('\n');
                }
                if (n.kind === 'consultation' && n.result) {
                  title = [title, post?.question, consultationTally(n.result)].filter(Boolean).join('\n');
                }
                const person = n.actor ? state.people[n.actor] : undefined;
                const isPrice = !!n.product || n.text.includes('fiyat');
                const isDecision = n.kind === 'decision';
                const isConsultation = n.kind === 'consultation';
                const Icon = isPrice ? Tag : isDecision ? CircleCheck : isConsultation ? Timer : n.entryId ? MessageCircle : Bell;
                const badgeBg = isPrice || isDecision ? color.buyBg : isConsultation ? color.goldBg : color.primarySoft;
                const badgeInk = isPrice || isDecision ? color.buy : isConsultation ? color.gold : color.primary;
                const meta = [person && handleLabel(person), n.createdAt && relativeTime(n.createdAt)]
                  .filter(Boolean)
                  .join(' · ');
                const label = [!n.read ? msg('Yeni · {0}', title) : title, meta].filter(Boolean).join(' · ');

                return (
                  <View key={n.id}>
                    {index > 0 && <SettingsInsetDivider inset={62} />}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      style={({ pressed }) => [
                        styles.noticeRow,
                        !n.read && { backgroundColor: color.elevated },
                        pressed && { opacity: 0.72 },
                      ]}
                      onPress={() => {
                        if (!n.read) void perform({ type: 'readNotices', noticeId: n.id });
                        if (n.product) nav.open(n.product);
                        else onOpen(n.postId, n.entryId);
                      }}
                    >
                      {person && !isPrice && !isDecision && !isConsultation ? (
                        <Avatar name={displayName(person.name)} image={person.avatar} />
                      ) : (
                        <View style={[styles.iconCircle, { backgroundColor: badgeBg }]}>
                          <Icon size={17} color={badgeInk} strokeWidth={2} />
                        </View>
                      )}
                      <View style={[layout.flex, { gap: 3, minWidth: 0 }]}>
                        <Text style={[layout.body, !n.read && strongFace(color, '600')]}>{title}</Text>
                        {!!meta && <Text style={layout.small}>{meta}</Text>}
                      </View>
                      {!n.read && <View style={[styles.unreadDot, { backgroundColor: color.primary }]} />}
                    </Pressable>
                  </View>
                );
              })}
            </SettingsGroup>
          </View>
        );
      })}
    </View>
  );
}

export function ReportHistory({ state, perform, busy }: { state: AppState; perform: Perform; busy: boolean }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reports = state.me.reportHistory ?? [];
  return (
    <View style={layout.stack}>
      {!reports.length && <Empty icon={Flag} message={t('Henüz şikâyet kaydın yok.')} />}
      {reports.length > 0 && (
        <SettingsGroup>
          {reports.map((report, index) => {
            const statusText = t(
              {
                pending: 'İncelemede',
                acted: 'İncelendi, işlem yapıldı',
                closed: 'İncelendi, işlem yapılmadı',
                restored: 'İncelendi, önceki işlem kaldırıldı',
              }[report.status],
            );
            const tone =
              report.status === 'pending'
                ? { fg: color.scoreMid, bg: color.scoreMidBg }
                : report.status === 'acted'
                  ? { fg: color.scoreHigh, bg: color.scoreHighBg }
                  : { fg: color.muted, bg: color.elevated };
            return (
              <View key={report.id}>
                {index > 0 && <SettingsInsetDivider inset={14} />}
                <View style={[layout.row, { paddingHorizontal: 14, paddingVertical: 12, gap: 10 }]}>
                  <View style={[layout.flex, { gap: 5 }]}>
                    <Text style={layout.heading}>{reportReason(report.reason)}</Text>
                    <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
                      <Text style={[styles.statusText, { color: tone.fg }]}>{statusText}</Text>
                    </View>
                    <Text style={layout.small}>{dateLabel(report.reviewed ?? report.created)}</Text>
                  </View>
                  {!report.read && (
                    <IconButton
                      compact
                      label={t('Okundu işaretle')}
                      icon={CheckCheck}
                      disabled={busy}
                      onPress={() => void perform({ type: 'readNotices', noticeId: report.id })}
                    />
                  )}
                </View>
              </View>
            );
          })}
        </SettingsGroup>
      )}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 62,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    iconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      flexShrink: 0,
    },
    statusPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
    },
    statusText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
  });
