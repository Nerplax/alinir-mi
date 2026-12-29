import { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronRight, MessageCircle } from 'lucide-react-native';
import {
  canRespond,
  consultationIsOver,
  consultationResult,
  photoPaths,
  productTitle,
  voteTotals,
  type AppState,
  type Post,
  type Side,
  type VoteChoice,
} from '../../../shared/model';
import { PostTypeBadge, ProductImage, ThumbIcon } from '../../components/ui';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { msg, priceLabel, relativeTime, t } from '../../i18n/locale';
import type { Perform } from '../../services/connection';
import { tapHaptic } from '../../services/haptics';
import { ConsultationStatus, consultationTally, useConsultationClock } from './Consultation';

function products(post: Post) {
  return post.contender ? [post, post.contender] : [post];
}

export const QuestionRow = memo(function QuestionRow({
  post,
  onOpen,
  onComments,
  state,
  busy = false,
  perform,
}: {
  post: Post;
  onOpen: (id: string) => void;
  onComments?: (id: string) => void;
  state?: AppState;
  busy?: boolean;
  perform?: Perform;
}) {
  const { color, dark, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useConsultationClock(post.consultation?.endsAt);
  const name = products(post).map(productTitle).join(' / ');
  const price = products(post).map(item => priceLabel(item.price)).join(' / ');
  const tally = consultationTally(consultationResult(post));
  const votes = voteTotals(post);
  const commentCount = post.entries.filter(entry => !entry.product).length;
  const comments = msg('{0} yorum', commentCount);
  const interactive = Boolean(state && perform);

  const closed = consultationIsOver(post, now);
  const isAuthor = !!state && post.authorId === state.me.id;
  const allowed = !!state && !closed && !isAuthor && canRespond(post, state.me);
  const myVote = state ? post.votes[state.me.id]?.choice : undefined;
  const myBallot = state ? post.ballots?.[state.me.id] : undefined;
  const round = post.rounds?.length ?? 0;

  const ballots = post.contender ? Object.values(post.ballots ?? {}) : [];
  const firstCount = post.contender ? ballots.filter(entry => entry.side === 'first').length : 0;
  const secondCount = post.contender ? ballots.length - firstCount : 0;
  const ballotTotal = ballots.length;
  const firstPercent = ballotTotal > 0 ? Math.round((firstCount / ballotTotal) * 100) : 0;
  const secondPercent = ballotTotal > 0 ? 100 - firstPercent : 0;

  function quickVote(choice: VoteChoice) {
    if (!perform || !allowed || busy) return;
    tapHaptic(modalAnimation !== 'none', 'medium');
    const next = myVote === choice ? null : choice;
    void perform({ type: 'vote', postId: post.id, choice: next, round });
  }

  function quickBallot(side: Side) {
    if (!perform || !allowed || busy) return;
    tapHaptic(modalAnimation !== 'none', 'medium');
    const next = myBallot?.side === side ? null : side;
    void perform({
      type: 'ballot',
      postId: post.id,
      side: next,
      reason: next && myBallot?.side === next ? myBallot.reason : '',
    });
  }

  const surfaceShadow = !dark
    ? Platform.select({
        web: { boxShadow: '0 2px 10px rgba(15, 23, 24, 0.04)' },
        ios: { shadowColor: '#0F1718', shadowOpacity: 0.045, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
        android: { elevation: 1 },
        default: {},
      })
    : undefined;

  return (
    <View
      style={[
        styles.rowCard,
        { borderWidth: dark ? 1 : StyleSheet.hairlineWidth },
        surfaceShadow,
      ]}
    >
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.question}
          accessibilityHint={[name, price, tally].join(' · ')}
          onPress={() => onOpen(post.id)}
          style={({ pressed }) => [styles.summary, pressed && { opacity: 0.72 }]}
        >
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ProductImage product={{ ...post, image: photoPaths(post)[0] }} size={64} />
          </View>
          <View style={[layout.flex, { gap: 4, minWidth: 0 }]}>
            <View style={[layout.row, { gap: 6, flexWrap: 'wrap' }]}>
              <PostTypeBadge comparison={!!post.contender} />
              <Text style={layout.small}>· {relativeTime(post.createdAt)}</Text>
            </View>
            <Text numberOfLines={2} style={layout.heading}>
              {post.question}
            </Text>
            <Text numberOfLines={1} style={layout.small}>
              {name}
            </Text>
            <View style={[layout.wrap, { gap: 6 }]}>
              <View style={styles.pricePill}>
                <Text style={styles.priceText}>{price}</Text>
              </View>
              {!interactive && !post.contender && votes.total > 0 ? (
                <View
                  style={[
                    styles.signalPill,
                    { backgroundColor: votes.percent >= 50 ? color.buyBg : color.skipBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.signalText,
                      { color: votes.percent >= 50 ? color.buy : color.skip },
                    ]}
                  >
                    {msg('%{0} Al · {1} oy', votes.percent, votes.total)}
                  </Text>
                </View>
              ) : (
                !interactive && onComments && <Text style={layout.small}>{tally}</Text>
              )}
            </View>
            {onComments && post.consultation && <ConsultationStatus consultation={post.consultation} now={now} />}
          </View>
          {!onComments && !interactive && <ChevronRight size={16} color={color.muted} />}
        </Pressable>
        {!interactive && onComments && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={msg('{0} · {1}', t('Yorumları aç'), comments)}
            onPress={() => onComments(post.id)}
            style={({ pressed }) => [styles.commentButton, pressed && { opacity: 0.68 }]}
          >
            <MessageCircle size={16} color={color.primary} />
            <Text style={styles.commentCount}>{commentCount}</Text>
          </Pressable>
        )}
      </View>

      {interactive && (
        <View style={styles.quickFooter}>
          {!post.contender ? (
            <>
              <View style={styles.quickActions}>
                {(
                  [
                    {
                      choice: 'buy' as const,
                      label: t('Al'),
                      count: votes.buy,
                      idleFg: color.buy,
                      idleBg: color.buyBg,
                      idleBorder: color.buyBorder,
                      activeFg: color.buyActiveInk,
                      activeBg: color.buyActive,
                    },
                    {
                      choice: 'skip' as const,
                      label: t('Alma'),
                      count: votes.skip,
                      idleFg: color.skip,
                      idleBg: color.skipBg,
                      idleBorder: color.skipBorder,
                      activeFg: color.skipActiveInk,
                      activeBg: color.skipActive,
                    },
                  ] as const
                ).map(option => {
                  const selected = myVote === option.choice;
                  const disabled = closed || busy || (!allowed && !selected);
                  const fg = selected ? option.activeFg : option.idleFg;
                  return (
                    <Pressable
                      key={option.choice}
                      accessibilityRole="button"
                      accessibilityLabel={msg('{0}, {1} oy', option.label, option.count)}
                      accessibilityState={{ selected, disabled }}
                      disabled={disabled}
                      hitSlop={4}
                      onPress={() => quickVote(option.choice)}
                      style={({ pressed }) => [
                        styles.quickVoteButton,
                        {
                          backgroundColor: selected ? option.activeBg : option.idleBg,
                          borderColor: selected ? option.activeBg : option.idleBorder,
                        },
                        pressed && { opacity: 0.78 },
                        disabled && !selected && { opacity: 0.52 },
                      ]}
                    >
                      <ThumbIcon
                        direction={option.choice === 'buy' ? 'up' : 'down'}
                        filled={selected}
                        size={15}
                        color={fg}
                        strokeWidth={2.1}
                      />
                      <Text numberOfLines={1} style={[styles.quickVoteLabel, { color: fg }]}>
                        {option.label}
                      </Text>
                      <View
                        style={[
                          styles.quickCountPill,
                          { backgroundColor: selected ? 'rgba(255,255,255,0.20)' : 'rgba(128,128,128,0.11)' },
                        ]}
                      >
                        <Text style={[styles.quickCountText, { color: fg }]}>{option.count}</Text>
                      </View>
                    </Pressable>
                  );
                })}
                {onComments && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={msg('{0} · {1}', t('Yorumları aç'), comments)}
                    hitSlop={4}
                    onPress={() => onComments(post.id)}
                    style={({ pressed }) => [styles.quickCommentButton, pressed && { opacity: 0.7 }]}
                  >
                    <MessageCircle size={15} color={color.primary} strokeWidth={2.1} />
                    <Text style={styles.quickCommentCount}>{commentCount}</Text>
                  </Pressable>
                )}
              </View>
              {votes.total > 0 && (
                <View style={styles.ratioBlock}>
                  <View
                    accessibilityLabel={msg('Yüzde {0} Al', votes.percent)}
                    style={styles.ratioTrack}
                  >
                    {votes.buy > 0 && <View style={{ flex: votes.buy, backgroundColor: color.buyBar }} />}
                    {votes.skip > 0 && <View style={{ flex: votes.skip, backgroundColor: color.skipBar }} />}
                  </View>
                  <View style={layout.between}>
                    <Text style={[styles.ratioText, { color: color.buy }]}>{msg('%{0} Al', votes.percent)}</Text>
                    <Text style={styles.ratioMuted}>{msg('{0} oy', votes.total)}</Text>
                  </View>
                </View>
              )}
            </>
          ) : (
            <>
              <View style={styles.quickActions}>
                {(
                  [
                    {
                      side: 'first' as const,
                      badge: '1',
                      label: productTitle(post),
                      count: firstCount,
                      idleFg: color.first,
                      idleBg: color.firstBg,
                      idleBorder: color.firstBorder,
                      activeFg: color.firstActiveInk,
                      activeBg: color.firstActive,
                    },
                    {
                      side: 'second' as const,
                      badge: '2',
                      label: productTitle(post.contender),
                      count: secondCount,
                      idleFg: color.second,
                      idleBg: color.secondBg,
                      idleBorder: color.secondBorder,
                      activeFg: color.secondActiveInk,
                      activeBg: color.secondActive,
                    },
                  ] as const
                ).map(option => {
                  const selected = myBallot?.side === option.side;
                  const disabled = closed || busy || (!allowed && !selected);
                  const fg = selected ? option.activeFg : option.idleFg;
                  return (
                    <Pressable
                      key={option.side}
                      accessibilityRole="button"
                      accessibilityLabel={msg('{0} ürününü seç', option.label)}
                      accessibilityState={{ selected, disabled }}
                      disabled={disabled}
                      hitSlop={4}
                      onPress={() => quickBallot(option.side)}
                      style={({ pressed }) => [
                        styles.quickVoteButton,
                        {
                          backgroundColor: selected ? option.activeBg : option.idleBg,
                          borderColor: selected ? option.activeBg : option.idleBorder,
                        },
                        pressed && { opacity: 0.78 },
                        disabled && !selected && { opacity: 0.52 },
                      ]}
                    >
                      {selected ? (
                        <Check size={13} color={fg} strokeWidth={2.7} />
                      ) : (
                        <Text style={[styles.quickDuelBadge, { color: fg }]}>{option.badge}.</Text>
                      )}
                      <Text numberOfLines={1} style={[styles.quickDuelLabel, { color: selected ? fg : color.ink }]}>
                        {option.label}
                      </Text>
                      <View
                        style={[
                          styles.quickCountPill,
                          { backgroundColor: selected ? 'rgba(255,255,255,0.20)' : 'rgba(128,128,128,0.11)' },
                        ]}
                      >
                        <Text style={[styles.quickCountText, { color: fg }]}>{option.count}</Text>
                      </View>
                    </Pressable>
                  );
                })}
                {onComments && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={msg('{0} · {1}', t('Yorumları aç'), comments)}
                    hitSlop={4}
                    onPress={() => onComments(post.id)}
                    style={({ pressed }) => [styles.quickCommentButton, pressed && { opacity: 0.7 }]}
                  >
                    <MessageCircle size={15} color={color.primary} strokeWidth={2.1} />
                    <Text style={styles.quickCommentCount}>{commentCount}</Text>
                  </Pressable>
                )}
              </View>
              {ballotTotal > 0 && (
                <View style={styles.ratioBlock}>
                  <View
                    accessibilityLabel={msg('%{0} 1. ürün · %{1} 2. ürün', firstPercent, secondPercent)}
                    style={styles.ratioTrack}
                  >
                    {firstCount > 0 && <View style={{ flex: firstCount, backgroundColor: color.firstBar }} />}
                    {secondCount > 0 && <View style={{ flex: secondCount, backgroundColor: color.secondBar }} />}
                  </View>
                  <View style={layout.between}>
                    <Text style={[styles.ratioText, { color: color.first }]}>{msg('%{0} · 1. ürün', firstPercent)}</Text>
                    <Text style={styles.ratioMuted}>{msg('{0} oy', ballotTotal)}</Text>
                    <Text style={[styles.ratioText, { color: color.second }]}>{msg('%{0} · 2. ürün', secondPercent)}</Text>
                  </View>
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
});

export function ProfileQuestions({ posts, onOpen }: { posts: Post[]; onOpen: (id: string) => void }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.grid}>
      {posts.map((post, index) => {
        const name = products(post).map(productTitle).join(' / ');
        const price = products(post).map(item => priceLabel(item.price)).join(' / ');
        const votes = voteTotals(post);
        return (
          <Pressable
            key={post.id}
            accessibilityRole="button"
            accessibilityLabel={post.question}
            accessibilityHint={[name, price].join(' · ')}
            onPress={() => onOpen(post.id)}
            style={({ pressed }) => [styles.tile, index % 2 === 0 && styles.firstTile, pressed && { opacity: 0.72 }]}
          >
            <View style={styles.photo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <ProductImage product={{ ...post, image: photoPaths(post)[0] }} size={120} fill />
              <View style={styles.tileBadge}>
                <PostTypeBadge comparison={!!post.contender} overlay />
              </View>
            </View>
            <View style={styles.tileCopy}>
              <Text numberOfLines={2} style={layout.heading}>
                {name}
              </Text>
              <Text numberOfLines={2} style={layout.small}>
                {post.question}
              </Text>
              <View style={[layout.between, { paddingTop: 2 }]}>
                <Text numberOfLines={1} style={styles.tilePrice}>
                  {price}
                </Text>
                {!post.contender && votes.total > 0 && (
                  <Text style={[styles.signalText, { color: votes.percent >= 50 ? color.buy : color.skip }]}>
                    {msg('%{0} Al', votes.percent)}
                  </Text>
                )}
              </View>
              <Text style={layout.small}>{relativeTime(post.createdAt)}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    rowCard: {
      borderRadius: 18,
      borderColor: color.line,
      backgroundColor: color.paper,
      padding: 12,
      gap: 10,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    summary: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    pricePill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 7,
      backgroundColor: color.tint,
    },
    priceText: {
      fontSize: 12,
      lineHeight: 16,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    signalPill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    signalText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
    commentButton: {
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: 8,
      justifyContent: 'center',
      alignItems: 'center',
      gap: 3,
      borderRadius: 12,
      backgroundColor: color.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
    },
    commentCount: {
      fontSize: 12,
      lineHeight: 15,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    quickFooter: {
      gap: 6,
    },
    quickActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    quickVoteButton: {
      flex: 1,
      minWidth: 0,
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      borderRadius: 12,
      borderWidth: 1,
    },
    quickVoteLabel: {
      flex: 1,
      fontSize: 13.5,
      lineHeight: 17,
      ...strongFace(color),
    },
    quickDuelBadge: {
      fontSize: 12,
      lineHeight: 16,
      ...strongFace(color),
    },
    quickDuelLabel: {
      flex: 1,
      minWidth: 0,
      fontSize: 12.5,
      lineHeight: 16,
      ...strongFace(color, '600'),
    },
    quickCountPill: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      minWidth: 24,
      alignItems: 'center',
    },
    quickCountText: {
      fontSize: 12,
      lineHeight: 15,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    quickCommentButton: {
      minHeight: 42,
      minWidth: 48,
      paddingHorizontal: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 12,
      backgroundColor: color.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
    },
    quickCommentCount: {
      fontSize: 12.5,
      lineHeight: 16,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    ratioBlock: {
      gap: 3,
      paddingTop: 1,
    },
    ratioTrack: {
      height: 3.5,
      flexDirection: 'row',
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: color.line,
      gap: 2,
    },
    ratioText: {
      fontSize: 11,
      lineHeight: 14,
      ...strongFace(color),
    },
    ratioMuted: {
      fontSize: 11,
      lineHeight: 14,
      color: color.muted,
      fontVariant: ['tabular-nums'],
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
    tile: {
      width: '49%',
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: color.line,
      backgroundColor: color.paper,
    },
    firstTile: { marginEnd: '2%' },
    photo: { aspectRatio: 1.45, backgroundColor: color.elevated },
    tileBadge: { position: 'absolute', left: 7, top: 7 },
    tileCopy: { padding: 10, gap: 4 },
    tilePrice: {
      fontSize: 13,
      lineHeight: 17,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
      ...strongFace(color),
    },
  });
