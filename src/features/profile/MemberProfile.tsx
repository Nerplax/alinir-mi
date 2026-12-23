import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Award,
  Bookmark,
  Check,
  ChevronRight,
  MessageCircle,
  Pencil,
  Settings,
  SquarePen,
  ThumbsUp,
} from 'lucide-react-native';
import type { AppState } from '../../../shared/model';
import { contributionBadge } from '../../../shared/community';
import type { Perform } from '../../services/connection';
import { displayName, msg, relativeTime, t } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { ActionPill, Avatar, Button, CategoryIcon, Empty, IconButton, ProfileName } from '../../components/ui';
import { SectionTabs } from '../../components/SectionTabs';
import { ProfileQuestions } from '../questions/QuestionSummary';
import { SafetyMenu } from '../account/Legal';

const sections = [
  { label: 'İlanlar', icon: SquarePen },
  { label: 'Yorumlar', icon: MessageCircle },
  { label: 'Rozetler', icon: Award },
] as const;
const pageSize = 20;

type PersonalLinks = { edit: () => void; settings: () => void; questions: () => void; saved: () => void };

export function MemberProfile({
  memberId,
  state,
  onOpen,
  perform,
  busy,
  personal,
}: {
  memberId: string;
  state: AppState;
  onOpen: (id: string, entryId?: string) => void;
  perform: Perform;
  busy: boolean;
  personal?: PersonalLinks;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [section, setSection] = useState<(typeof sections)[number]['label']>('İlanlar');
  const [limit, setLimit] = useState(pageSize);
  const person = state.people[memberId];
  const posts = useMemo(() => state.posts.filter(post => post.authorId === memberId), [state.posts, memberId]);
  const comments = useMemo(
    () =>
      state.posts
        .flatMap(post => post.entries.filter(entry => entry.authorId === memberId).map(entry => ({ post, entry })))
        .sort((a, b) => (b.entry.createdAt ?? b.post.createdAt) - (a.entry.createdAt ?? a.post.createdAt)),
    [state.posts, memberId],
  );
  if (!person || (!personal && person.profileVisible === false)) {
    return <Empty message={t('Bu profil görüntülenemiyor.')} />;
  }
  const name = displayName(person.name);
  const badges = person.helpfulBadges ?? [];
  const counts = { İlanlar: posts.length, Yorumlar: comments.length, Rozetler: badges.length };
  const contributions = Object.entries(person.helpfulByCategory ?? {}).sort(
    ([, a], [, b]) => b.reactions - a.reactions || b.answers - a.answers,
  );
  const savedCount = personal ? state.me.saved.length : 0;

  return (
    <>
      <View style={layout.panel}>
        <View style={layout.row}>
          <Avatar name={name} image={person.avatar} large />
          <View style={[layout.flex, { gap: 4, paddingStart: 4, minWidth: 0 }]}>
            <ProfileName person={person} name={name} />
            {personal && state.me.account?.email && (
              <Text numberOfLines={1} style={layout.small}>
                {state.me.account.email}
              </Text>
            )}
            {!personal && (
              <View style={layout.row}>
                <ThumbsUp size={13} color={person.helpful > 0 ? color.scoreHigh : color.muted} />
                <Text style={layout.small}>{msg('{0} faydalı tepki', person.helpful)}</Text>
              </View>
            )}
          </View>
          {personal ? (
            <IconButton label={t('Ayarlar')} icon={Settings} onPress={personal.settings} />
          ) : (
            <SafetyMenu subject={memberId} state={state} perform={perform} busy={busy} compact />
          )}
        </View>

        <View style={styles.statsStrip}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSection('İlanlar')}
            style={({ pressed }) => [styles.statCell, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.statValue}>{posts.length}</Text>
            <Text style={layout.small}>{t('İlanlar')}</Text>
          </Pressable>
          <View style={styles.statDivider} />
          <Pressable
            accessibilityRole="button"
            onPress={() => setSection('Yorumlar')}
            style={({ pressed }) => [styles.statCell, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.statValue}>{comments.length}</Text>
            <Text style={layout.small}>{t('Yorumlar')}</Text>
          </Pressable>
          <View style={styles.statDivider} />
          <Pressable
            accessibilityRole="button"
            onPress={() => setSection('Rozetler')}
            style={({ pressed }) => [styles.statCell, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.statValue, person.helpful > 0 && { color: color.scoreHigh }]}>{person.helpful}</Text>
            <Text style={layout.small}>{t('Faydalı')}</Text>
          </Pressable>
        </View>

        {personal && (
          <View style={layout.wrap}>
            <ActionPill icon={Pencil} tone="violet" title={t('Profili düzenle')} onPress={personal.edit} />
            <ActionPill icon={SquarePen} tone="primary" title={msg('Sorularım ({0})', posts.length)} onPress={personal.questions} />
            <ActionPill icon={Bookmark} tone="gold" title={msg('Kaydettiklerim ({0})', savedCount)} onPress={personal.saved} />
          </View>
        )}
      </View>

      <SectionTabs
        label={t('Profil')}
        value={section}
        items={sections.map(({ label, icon }) => ({ value: label, label: `${t(label)} · ${counts[label]}`, icon }))}
        onChange={next => {
          setSection(next);
          setLimit(pageSize);
        }}
      />

      {section === 'İlanlar' && (
        <>
          <ProfileQuestions posts={posts.slice(0, personal ? 4 : limit)} onOpen={onOpen} />
          {personal && posts.length > 4 && (
            <Button kind="secondary" title={t('Tüm sorularım')} onPress={personal.questions} />
          )}
          {!posts.length && (
            <Empty icon={SquarePen} message={t(personal ? 'Henüz bir soru paylaşmadın.' : 'Bu üye henüz ilan paylaşmadı.')} />
          )}
        </>
      )}

      {section === 'Yorumlar' && (
        <>
          {comments.length > 0 ? (
            <View style={[layout.panel, { paddingVertical: 6, gap: 0 }]}>
              {comments.slice(0, limit).map(({ post, entry }, index) => (
                <View key={entry.id}>
                  {index > 0 && <View style={layout.divider} />}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onOpen(post.id, entry.id)}
                    style={({ pressed }) => [styles.commentItem, pressed && { opacity: 0.7 }]}
                  >
                    <View style={layout.between}>
                      <Text style={[layout.heading, layout.flex]} numberOfLines={2}>
                        {post.question}
                      </Text>
                      <ChevronRight size={16} color={color.muted} />
                    </View>
                    <Text style={layout.body} numberOfLines={3}>
                      {entry.text}
                    </Text>
                    <View style={[layout.wrap, { gap: 6 }]}>
                      {entry.product && (
                        <View style={styles.metaPill}>
                          <Text style={styles.metaPillText}>{t('Muadil önerisi')}</Text>
                        </View>
                      )}
                      {entry.owns && (
                        <View style={[styles.metaPill, { backgroundColor: color.scoreHighBg }]}>
                          <Check size={11} color={color.scoreHigh} strokeWidth={2.7} />
                          <Text style={[styles.metaPillText, { color: color.scoreHigh }]}>{t('Ürünü kullanıyor')}</Text>
                        </View>
                      )}
                      {entry.helpful.length > 0 && (
                        <View style={[styles.metaPill, { backgroundColor: color.buyBg }]}>
                          <ThumbsUp size={11} color={color.buy} />
                          <Text style={[styles.metaPillText, { color: color.buy }]}>{entry.helpful.length}</Text>
                        </View>
                      )}
                      <Text style={layout.small}>{relativeTime(entry.createdAt ?? post.createdAt)}</Text>
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Empty icon={MessageCircle} message={t('Bu üye henüz yorum paylaşmadı.')} />
          )}
        </>
      )}

      {section === 'Rozetler' && (
        <>
          {badges.map(category => (
            <View key={category} style={[layout.panel, layout.row]}>
              <View style={[styles.badgeIcon, { backgroundColor: color.scoreHighBg }]}>
                <CategoryIcon category={category} tone={color.scoreHigh} size={20} />
              </View>
              <View style={[layout.flex, { gap: 2 }]}>
                <Text style={layout.heading}>{t(category)}</Text>
                <Text style={layout.small}>
                  {msg('Faydalı üye · {0} yanıt', person.helpfulByCategory?.[category]?.answers ?? 0)}
                </Text>
              </View>
              <Award size={20} color={color.scoreHigh} />
            </View>
          ))}
          {!badges.length && <Empty icon={Award} message={t('Bu üye henüz rozet kazanmadı.')} />}
          {personal && contributions.length > 0 && (
            <View style={layout.panel}>
              <Text style={layout.heading}>{t('Kategoriye göre katkılar')}</Text>
              <View style={{ gap: 12 }}>
                {contributions.map(([category, { answers, reactions }]) => {
                  const earned = badges.includes(category as (typeof badges)[number]);
                  const ratio = Math.min(1, answers / contributionBadge.answers);
                  return (
                    <View key={category} style={{ gap: 6 }}>
                      <View style={layout.between}>
                        <Text style={[layout.body, layout.flex]}>{t(category)}</Text>
                        <Text style={[layout.small, earned && { color: color.scoreHigh, ...strongFace(color) }]}>
                          {msg('Faydalı yanıt {0} · Tepki {1}', answers, reactions)}
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={{
                            height: '100%',
                            width: `${Math.round(ratio * 100)}%`,
                            borderRadius: 999,
                            backgroundColor: earned ? color.scoreHigh : color.primary,
                          }}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
              <Text style={layout.small}>
                {msg(
                  'Bir kategoride {0} yanıtın en az {1} farklı kişiden faydalı tepkisi alınca rozet görünür.',
                  contributionBadge.answers,
                  contributionBadge.people,
                )}
              </Text>
            </View>
          )}
        </>
      )}

      {!(personal && section === 'İlanlar') && counts[section] > limit && (
        <Button kind="secondary" title={t('Daha fazla göster')} onPress={() => setLimit(n => n + pageSize)} />
      )}
    </>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    statsStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
      paddingVertical: 11,
    },
    statCell: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
    },
    statValue: {
      fontSize: 18,
      lineHeight: 22,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color, '800'),
    },
    statDivider: {
      width: StyleSheet.hairlineWidth,
      height: 28,
      backgroundColor: color.lineStrong,
    },
    commentItem: {
      gap: 6,
      paddingVertical: 12,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: color.tint,
    },
    metaPillText: {
      fontSize: 11,
      lineHeight: 15,
      color: color.ink,
      ...strongFace(color),
    },
    badgeIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    progressTrack: {
      height: 6,
      borderRadius: 999,
      backgroundColor: color.scoreTrack,
      overflow: 'hidden',
    },
  });
