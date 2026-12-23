import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Boxes, Check, ChevronRight, HandHeart, ThumbsUp } from 'lucide-react-native';
import { questionsForOwners, questionsToHelp, weeklyHelpfulAnswers } from '../../../shared/community';
import { canRespond, productTitle } from '../../../shared/model';
import type { AppState } from '../../../shared/model';
import type { FetchRankings, Perform } from '../../services/connection';
import { CommentComposer, useCommentTarget } from '../questions/Comments';
import { decisionLabel, displayName, msg, priceLabel, t } from '../../i18n/locale';
import { Poll } from '../questions/Polls';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import {
  ActionPill,
  Button,
  CategoryIcon,
  Empty,
  Loading,
  PostTypeBadge,
  ProfileName,
  SectionTitle,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsSectionLabel,
} from '../../components/ui';

type Props = {
  state: AppState;
  busy: boolean;
  perform: Perform;
  onOpen: (id: string, entryId?: string) => void;
  onOwned: () => void;
};

export function CommunityHub({ state, busy, perform, onOpen, onOwned }: Props) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { me, posts } = state;
  const [queue, setQueue] = useState(() => questionsToHelp(state).map(post => post.id));
  const [offered, setOffered] = useState(() => new Set(queue));
  const [position, setPosition] = useState(0);
  const post = queue
    .slice(position)
    .map(id => posts.find(item => item.id === id))
    .find(item => item && !item.decision && canRespond(item, me));
  const current = post ? queue.indexOf(post.id) : -1;
  const voted = post && (post.votes[me.id] || post.ballots?.[me.id]);
  const owned = questionsForOwners(state).slice(0, 3);
  const newQueue = post ? [] : questionsToHelp(state, offered).map(item => item.id);

  return (
    <View style={layout.stack}>
      <View style={[layout.between, { paddingHorizontal: 2 }]}>
        <View style={layout.row}>
          <HandHeart size={19} color={color.primary} strokeWidth={2} />
          <Text accessibilityRole="header" style={layout.section}>
            {t('Kararsızlara yardım et')}
          </Text>
        </View>
        {post && (
          <View style={styles.counterPill}>
            <Text style={styles.counterText}>
              {current + 1} / {queue.length}
            </Text>
          </View>
        )}
      </View>

      <SettingsGroup style={{ padding: 15, gap: 12 }}>
        {post ? (
          <>
            <View style={[layout.between, { flexWrap: 'wrap', gap: 6 }]}>
              <View style={[layout.row, { flexShrink: 1 }]}>
                <CategoryIcon category={post.category} sub={post.subcategory} />
                <Text style={[layout.small, { flexShrink: 1 }]}>{t(post.subcategory)}</Text>
              </View>
              <PostTypeBadge comparison={!!post.contender} />
            </View>
            <View style={{ gap: 6 }}>
              <View style={layout.between}>
                <Text style={[layout.section, layout.flex]}>{productTitle(post)}</Text>
                <View style={styles.pricePill}>
                  <Text style={styles.priceText}>{priceLabel(post.price)}</Text>
                </View>
              </View>
              {post.contender && (
                <Text style={layout.muted}>
                  {productTitle(post.contender)} · {priceLabel(post.contender.price)}
                </Text>
              )}
            </View>
            <View style={{ gap: 4 }}>
              <Text style={layout.heading}>{post.question}</Text>
              {!!post.details && <Text style={layout.body}>{post.details}</Text>}
            </View>
            <Poll key={`poll-${post.id}`} {...{ post, state, busy, perform }} />
            <QuickComment key={`comment-${post.id}`} {...{ post, state, busy, perform }} />
            <SettingsInsetDivider inset={0} />
            <View style={layout.between}>
              <ActionPill title={t('Soruyu aç')} onPress={() => onOpen(post.id)} />
              <ActionPill
                icon={ArrowRight}
                tone={voted ? 'emerald' : undefined}
                active={!!voted}
                title={t(voted ? 'Sonraki soru' : 'Geç')}
                disabled={busy}
                onPress={() => setPosition(current + 1)}
              />
            </View>
          </>
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={layout.muted}>
              {t(queue.length ? 'Bu turdaki sorular bitti.' : 'Şu anda katkı verebileceğin az yanıtlı bir soru yok.')}
            </Text>
            {newQueue.length > 0 && (
              <Button
                kind="secondary"
                title={t('Yeni sorulara geç')}
                onPress={() => {
                  setPosition(0);
                  setQueue(newQueue);
                  setOffered(previous => new Set([...previous, ...newQueue]));
                }}
              />
            )}
          </View>
        )}
      </SettingsGroup>

      <View>
        <SettingsSectionLabel>{t('Kullandığın ürünler soruluyor')}</SettingsSectionLabel>
        <SettingsGroup>
          {owned.length > 0 ? (
            owned.map((item, index) => (
              <View key={item.id}>
                {index > 0 && <SettingsInsetDivider inset={14} />}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpen(item.id)}
                  style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: color.elevated }]}
                >
                  <View style={[layout.flex, { gap: 2 }]}>
                    <Text numberOfLines={2} style={layout.heading}>
                      {item.question}
                    </Text>
                    <Text style={layout.small}>
                      {productTitle(item)} · {priceLabel(item.price)}
                    </Text>
                  </View>
                  <ChevronRight size={17} color={color.muted} />
                </Pressable>
              </View>
            ))
          ) : (
            <View style={{ padding: 14 }}>
              <Text style={layout.muted}>
                {t(
                  me.owned?.length
                    ? 'Kullandığın ürünlerle ilgili yanıt bekleyen soru yok.'
                    : 'Kullandığın bir ürünü ekle, o ürünle ilgili soruları burada gör.',
                )}
              </Text>
            </View>
          )}
          <SettingsInsetDivider inset={0} />
          <View style={{ padding: 12, alignItems: 'flex-start' }}>
            <ActionPill icon={Boxes} tone="emerald" title={t('Kullandığım ürünleri aç')} onPress={onOwned} />
          </View>
        </SettingsGroup>
      </View>
    </View>
  );
}

function QuickComment(props: Pick<Props, 'state' | 'busy' | 'perform'> & { post: AppState['posts'][number] }) {
  const discussion = useCommentTarget();
  return <CommentComposer {...props} discussion={discussion} />;
}

export function WeeklyAnswers({
  state,
  onOpen,
  standalone,
  fetchRankings,
}: Pick<Props, 'state' | 'onOpen'> & { standalone?: boolean; fetchRankings?: FetchRankings }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!fetchRankings) return;
    const controller = new AbortController();
    setLoading(true);
    void fetchRankings({ days: 7 }, controller.signal)
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchRankings]);

  const featured = weeklyHelpfulAnswers(state);
  if (!featured.length) {
    return loading ? <Loading /> : <Empty icon={ThumbsUp} message={t('Son 7 günde öne çıkan bir yanıt yok.')} />;
  }
  return (
    <View style={layout.stack}>
      {!standalone && <SectionTitle icon={ThumbsUp}>{t('Haftanın faydalı yanıtları')}</SectionTitle>}
      <SettingsGroup>
        {featured.map(({ post, entry, reactions }, index) => {
          const outcome = decisionLabel(post);
          return (
            <View key={entry.id}>
              {index > 0 && <SettingsInsetDivider inset={14} />}
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpen(post.id, entry.id)}
                style={({ pressed }) => [styles.weeklyItem, pressed && { backgroundColor: color.elevated }]}
              >
                <View style={layout.between}>
                  <Text numberOfLines={2} style={[layout.heading, layout.flex]}>
                    {post.question}
                  </Text>
                  <ChevronRight size={17} color={color.muted} />
                </View>
                <Text style={layout.body}>{entry.text}</Text>
                <View style={[layout.wrap, { gap: 6 }]}>
                  <ProfileName
                    compact
                    name={displayName(state.people[entry.authorId]?.name)}
                    person={state.people[entry.authorId]}
                    memberId={entry.authorId}
                  />
                  <View style={[styles.signalBadge, { backgroundColor: color.buyBg }]}>
                    <ThumbsUp size={11} color={color.buy} />
                    <Text style={[styles.signalText, { color: color.buy }]}>{msg('{0} faydalı tepki', reactions)}</Text>
                  </View>
                  {post.decision?.entryId === entry.id && (
                    <View style={[styles.signalBadge, { backgroundColor: color.scoreHighBg }]}>
                      <Check size={11} color={color.scoreHigh} strokeWidth={2.7} />
                      <Text style={[styles.signalText, { color: color.scoreHigh }]}>{t('Seçilen muadil')}</Text>
                    </View>
                  )}
                </View>
                {outcome && <Text style={layout.small}>{msg('Karar belli oldu · {0}', outcome)}</Text>}
              </Pressable>
            </View>
          );
        })}
      </SettingsGroup>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    counterPill: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: color.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
    },
    counterText: {
      fontSize: 12,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    pricePill: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: color.elevated,
    },
    priceText: {
      fontSize: 13.5,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    weeklyItem: {
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 13,
    },
    signalBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    signalText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
  });
