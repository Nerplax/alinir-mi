import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, MessageCircle } from 'lucide-react-native';
import { consultationResult, photoPaths, productTitle, voteTotals, type Post } from '../../../shared/model';
import { PostTypeBadge, ProductImage } from '../../components/ui';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { msg, priceLabel, relativeTime, t } from '../../i18n/locale';
import { ConsultationStatus, consultationTally, useConsultationClock } from './Consultation';

function products(post: Post) {
  return post.contender ? [post, post.contender] : [post];
}

export function QuestionRow({
  post,
  onOpen,
  onComments,
}: {
  post: Post;
  onOpen: (id: string) => void;
  onComments?: (id: string) => void;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const now = useConsultationClock(post.consultation?.endsAt);
  const name = products(post).map(productTitle).join(' / ');
  const price = products(post).map(item => priceLabel(item.price)).join(' / ');
  const tally = consultationTally(consultationResult(post));
  const votes = voteTotals(post);
  const commentCount = post.entries.filter(entry => !entry.product).length;
  const comments = msg('{0} yorum', commentCount);

  return (
    <View style={styles.rowCard}>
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
            {!post.contender && votes.total > 0 ? (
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
              onComments && <Text style={layout.small}>{tally}</Text>
            )}
          </View>
          {onComments && post.consultation && <ConsultationStatus consultation={post.consultation} now={now} />}
        </View>
        {!onComments && <ChevronRight size={16} color={color.muted} />}
      </Pressable>
      {onComments && (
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
  );
}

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
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: color.line,
      backgroundColor: color.paper,
      padding: 10,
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
      borderWidth: 1,
      borderColor: color.line,
    },
    commentCount: {
      fontSize: 12,
      lineHeight: 15,
      color: color.ink,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
    tile: {
      width: '49%',
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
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
