import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  Award,
  Check,
  Clock3,
  CornerDownRight,
  ImagePlus,
  MessageCircle,
  Send,
  ThumbsUp,
  X,
} from 'lucide-react-native';
import { photoPaths, productKey, type AppState, type Entry, type Post } from '../../../shared/model';
import type { Perform } from '../../services/connection';
import { SafetyMenu } from '../account/Legal';
import { displayName, msg, relativeTime, t } from '../../i18n/locale';
import { PhotoField, PhotoGallery, type PickedPhoto } from '../../components/PhotoField';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { Avatar, Empty, IconButton, ProfileName, ThumbIcon } from '../../components/ui';
import { tapHaptic } from '../../services/haptics';

type Props = { post: Post; state: AppState; perform: Perform; busy: boolean };

export function CommentReactions({ entry, post, state, perform, busy }: Props & { entry: Entry }) {
  const { color, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);

  if (entry.authorId === state.me.id) {
    return entry.helpful.length > 0 ? (
      <View style={styles.ownStat}>
        <ThumbsUp size={12} color={color.buy} strokeWidth={2.2} />
        <Text style={[layout.small, { color: color.buy, ...strongFace(color) }]}>
          {msg('{0} faydalı tepki', entry.helpful.length)}
        </Text>
      </View>
    ) : null;
  }

  return (
    <View style={styles.reactions}>
      {(['helpful', 'unhelpful'] as const).map(reaction => {
        const positive = reaction === 'helpful';
        const selected = !!entry[reaction]?.includes(state.me.id);
        const label = positive ? msg('Faydalı · {0}', entry.helpful.length) : t('Faydalı bulmadım');
        const tone = selected ? (positive ? color.buy : color.skip) : color.muted;
        const pressedState = Platform.OS === 'web' ? { 'aria-pressed': selected } : {};
        return (
          <Pressable
            accessibilityRole={Platform.OS === 'web' ? 'button' : 'togglebutton'}
            accessibilityLabel={label}
            accessibilityState={{ checked: Platform.OS === 'web' ? undefined : selected, disabled: busy }}
            {...pressedState}
            disabled={busy}
            hitSlop={4}
            key={reaction}
            onPress={() => {
              tapHaptic(modalAnimation !== 'none');
              void perform({
                type: 'entryReaction',
                postId: post.id,
                entryId: entry.id,
                reaction: selected ? null : reaction,
              });
            }}
            style={({ pressed }) => [
              styles.reactionPill,
              selected && {
                backgroundColor: positive ? color.buyBg : color.skipBg,
                borderColor: positive ? color.buyBorder : color.skipBorder,
              },
              pressed && { opacity: 0.68 },
            ]}
          >
            <ThumbIcon direction={positive ? 'up' : 'down'} filled={selected} size={14} color={tone} strokeWidth={2} />
            {positive && entry.helpful.length > 0 && (
              <Text style={[styles.reactionCount, { color: tone }]}>{entry.helpful.length}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function CommentRow({
  entry,
  onReply,
  featured,
  inlineSafety,
  isReply = false,
  ...props
}: Props & {
  entry: Entry;
  onReply?: () => void;
  featured?: boolean;
  inlineSafety?: boolean;
  isReply?: boolean;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const person = props.state.people[entry.authorId];
  const name = displayName(person?.name ?? 'Yeni üye');
  const isOwner = entry.authorId === props.post.authorId;
  const hasCategoryBadge = !!person?.helpfulBadges?.includes(props.post.category);
  const categoryCount = person?.helpfulByCategory?.[props.post.category]?.answers;

  return (
    <SafetyMenu
      {...props}
      subject={entry.authorId}
      postId={props.post.id}
      entryId={entry.id}
      compact
      inline={inlineSafety}
      anchor={trigger => (
        <View style={[styles.comment, isReply && styles.replyComment, featured && styles.featuredComment]}>
          <Avatar name={name} image={person?.avatar} compact />
          <View style={[layout.flex, { gap: 6, minWidth: 0 }]}>
            <View style={styles.commentHeader}>
              <View style={[layout.wrap, layout.flex, { gap: 5, alignItems: 'center' }]}>
                <ProfileName name={name} person={person} memberId={entry.authorId} compact />
                <Text style={[layout.small, { flexShrink: 0 }]}>· {relativeTime(entry.createdAt ?? props.post.createdAt)}</Text>
              </View>
              {trigger}
            </View>
            {(entry.owns || isOwner || hasCategoryBadge || !!categoryCount) && (
              <View style={[layout.wrap, { gap: 5 }]}>
                {isOwner && (
                  <View style={styles.ownerBadge}>
                    <Text style={styles.ownerBadgeText}>{t('Soru sahibi')}</Text>
                  </View>
                )}
                {entry.owns && (
                  <View style={[styles.signalBadge, { backgroundColor: color.scoreHighBg }]}>
                    <Check size={11} color={color.scoreHigh} strokeWidth={2.7} />
                    <Text style={[styles.signalBadgeText, { color: color.scoreHigh }]}>{t('Ürünü kullanıyor')}</Text>
                  </View>
                )}
                {hasCategoryBadge && (
                  <View style={styles.ownerBadge}>
                    <Award size={11} color={color.primary} strokeWidth={2.3} />
                    <Text style={styles.ownerBadgeText}>{t('Faydalı üye')}</Text>
                  </View>
                )}
                {!hasCategoryBadge && !!categoryCount && (
                  <Text style={layout.small}>
                    {msg('{0} · Faydalı yanıt {1}', t(props.post.category), categoryCount)}
                  </Text>
                )}
              </View>
            )}
            <Text style={layout.body}>{entry.text}</Text>
            <PhotoGallery paths={photoPaths(entry)} height={135} />
            <View style={styles.footerRow}>
              <CommentReactions {...props} entry={entry} />
              {onReply && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={4}
                  onPress={onReply}
                  style={({ pressed }) => [styles.replyBtn, pressed && { opacity: 0.65 }]}
                >
                  <CornerDownRight size={13} color={color.muted} />
                  <Text style={styles.replyBtnText}>{t('Yanıtla')}</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      )}
    />
  );
}

export function useCommentTarget() {
  const [target, setTarget] = useState<Entry>();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  function reply(entry: Entry) {
    setTarget(entry);
    input.current?.focus();
  }
  return { target, clear: () => setTarget(undefined), reply, input };
}

export function CommentList({
  allowReply,
  onReply,
  featured,
  inlineSafety,
  ...props
}: Props & {
  allowReply: boolean;
  onReply: (entry: Entry) => void;
  featured?: string;
  inlineSafety?: boolean;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [order, setOrder] = useState<'helpful' | 'latest'>('helpful');
  const replies = new Map<string, Entry[]>();
  const roots = props.post.entries.filter(entry => {
    if (entry.product) return false;
    if (!entry.parentId) return true;
    const thread = replies.get(entry.parentId) ?? [];
    thread.push(entry);
    replies.set(entry.parentId, thread);
    return false;
  });
  const featuredRoot = props.post.entries.find(entry => entry.id === featured)?.parentId ?? featured;
  roots.sort((a, b) => {
    const highlight = Number(b.id === featuredRoot) - Number(a.id === featuredRoot);
    if (highlight) return highlight;
    if (order === 'latest') return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    const preferred = props.post.audience.ownersPreferred ? Number(b.owns) - Number(a.owns) : 0;
    return preferred || b.helpful.length - a.helpful.length;
  });

  if (!roots.length) return <Empty icon={MessageCircle} message={t('Henüz yorum yok.')} />;

  return (
    <View style={[layout.panel, { paddingVertical: 12, gap: 0 }]}>
      {roots.length > 1 && (
        <View style={styles.sortBar}>
          <Text style={layout.small}>{msg('{0} yorum', roots.length)}</Text>
          <View style={styles.sortSegment} accessibilityRole="tablist" accessibilityLabel={t('Yorumları sırala')}>
            {(
              [
                ['helpful', 'En faydalı', ThumbsUp],
                ['latest', 'En yeni', Clock3],
              ] as const
            ).map(([value, label, Icon]) => {
              const active = order === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setOrder(value)}
                  style={({ pressed }) => [
                    styles.sortOption,
                    active && styles.sortOptionActive,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Icon size={12} color={active ? color.selectionInk : color.muted} strokeWidth={2.2} />
                  <Text style={[styles.sortOptionText, active && { color: color.selectionInk }]}>{t(label)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {roots.map((entry, index) => {
        const thread = replies.get(entry.id) ?? [];
        const open = expanded[entry.id] ?? thread.some(reply => reply.id === featured);
        return (
          <View key={entry.id}>
            {(index > 0 || roots.length > 1) && <View style={layout.divider} />}
            <CommentRow
              {...props}
              entry={entry}
              featured={entry.id === featured}
              inlineSafety={inlineSafety}
              onReply={
                allowReply
                  ? () => {
                      setExpanded(current => ({ ...current, [entry.id]: true }));
                      onReply(entry);
                    }
                  : undefined
              }
            />
            {!!thread.length && (
              <View style={[styles.thread, { borderStartColor: color.lineStrong }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  style={({ pressed }) => [styles.threadToggle, pressed && { opacity: 0.65 }]}
                  onPress={() => setExpanded(current => ({ ...current, [entry.id]: !open }))}
                >
                  <CornerDownRight size={13} color={color.primary} />
                  <Text style={[layout.small, { color: color.primary, ...strongFace(color) }]}>
                    {open ? t('Yanıtları gizle') : msg('{0} yanıtı gör', thread.length)}
                  </Text>
                </Pressable>
                {open &&
                  thread.map(item => (
                    <CommentRow
                      key={item.id}
                      {...props}
                      entry={item}
                      isReply
                      inlineSafety={inlineSafety}
                      featured={featured === item.id}
                    />
                  ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export function CommentComposer({
  discussion,
  post,
  state,
  perform,
  busy,
}: Props & { discussion: ReturnType<typeof useCommentTarget> }) {
  const { color, layout, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [owns, setOwns] = useState(
    () => !post.contender && !!state.me.owned?.some(item => productKey(item) === productKey(post)),
  );
  const target = post.entries.find(entry => entry.id === discussion.target?.id);
  const missingTarget = !!discussion.target && !target;
  const placeholder = t(discussion.target ? 'Yanıt yaz…' : 'Yorum ekle…');
  const canSend = !!text.trim() && !busy && !missingTarget;

  async function send() {
    if (!canSend) return;
    tapHaptic(modalAnimation !== 'none');
    if (
      await perform({
        type: 'entry',
        postId: post.id,
        entry: { text, owns, photos: photos.map(item => item.data), parentId: target?.id },
      })
    ) {
      setText('');
      setPhotos([]);
      setPhotoOpen(false);
      discussion.clear();
      Keyboard.dismiss();
    }
  }

  return (
    <View style={styles.composer}>
      {discussion.target && (
        <View style={styles.replyBanner}>
          <CornerDownRight size={13} color={color.primary} />
          <Text style={[layout.small, layout.flex]}>
            {target
              ? msg('{0} kullanıcısına yanıt', displayName(state.people[target.authorId]?.name))
              : t('Yanıtlanacak yorum bulunamadı.')}
          </Text>
          <IconButton compact icon={X} label={t('Yanıtı iptal et')} onPress={discussion.clear} />
        </View>
      )}
      {photoOpen && (
        <View style={{ paddingBottom: 4 }}>
          <PhotoField photos={photos} onChange={setPhotos} />
        </View>
      )}
      {!post.contender && (
        <View style={styles.composerTools}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: owns }}
            onPress={() => setOwns(value => !value)}
            style={({ pressed }) => [
              styles.ownToggle,
              owns && { backgroundColor: color.scoreHighBg, borderColor: color.buyBorder },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Check size={12} color={owns ? color.scoreHigh : color.muted} strokeWidth={2.5} />
            <Text style={[styles.ownToggleText, owns && { color: color.scoreHigh }]}>
              {t('Bu ürünü kullanıyorum')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: photoOpen }}
            onPress={() => setPhotoOpen(value => !value)}
            style={({ pressed }) => [
              styles.ownToggle,
              (photoOpen || photos.length > 0) && { backgroundColor: color.tint, borderColor: color.primary },
              pressed && { opacity: 0.7 },
            ]}
          >
            <ImagePlus size={12} color={photoOpen || photos.length > 0 ? color.primary : color.muted} />
            <Text style={[styles.ownToggleText, (photoOpen || photos.length > 0) && { color: color.primary }]}>
              {photos.length > 0 ? msg('Fotoğraf ({0})', photos.length) : t('Fotoğraf ekle')}
            </Text>
          </Pressable>
        </View>
      )}
      <View style={layout.row}>
        <Avatar name={displayName(state.me.name)} image={state.me.avatar} compact />
        <TextInput
          ref={discussion.input}
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={color.muted}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={600}
          style={[styles.input, regularFace(color)]}
        />
        {post.contender && (
          <IconButton
            compact
            icon={ImagePlus}
            label={t('Fotoğraf ekle')}
            active={photoOpen || photos.length > 0}
            onPress={() => setPhotoOpen(value => !value)}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(discussion.target ? 'Yanıtı gönder' : 'Yorumu gönder')}
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={() => void send()}
          style={({ pressed }) => [
            styles.sendBtn,
            canSend ? { backgroundColor: color.action } : { backgroundColor: color.elevated, borderWidth: 1, borderColor: color.line },
            pressed && { opacity: 0.72 },
          ]}
        >
          <Send size={16} color={canSend ? color.actionInk : color.muted} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    sortBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 10,
      gap: 8,
    },
    sortSegment: {
      flexDirection: 'row',
      backgroundColor: color.elevated,
      borderRadius: 999,
      padding: 3,
      borderWidth: 1,
      borderColor: color.line,
      gap: 2,
    },
    sortOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    sortOptionActive: {
      backgroundColor: color.lime,
    },
    sortOptionText: {
      fontSize: 12,
      lineHeight: 15,
      color: color.muted,
      ...strongFace(color),
    },
    comment: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 2,
      borderRadius: 10,
    },
    replyComment: {
      paddingVertical: 9,
    },
    featuredComment: {
      backgroundColor: color.tint,
      paddingHorizontal: 10,
      marginHorizontal: -6,
    },
    commentHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    ownerBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: color.tint,
    },
    ownerBadgeText: {
      fontSize: 11,
      lineHeight: 15,
      color: color.ink,
      ...strongFace(color),
    },
    signalBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
    },
    signalBadgeText: {
      fontSize: 11,
      lineHeight: 15,
      ...strongFace(color),
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingTop: 2,
    },
    reactions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    reactionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minHeight: 32,
      minWidth: 36,
      paddingHorizontal: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.line,
      backgroundColor: color.elevated,
    },
    reactionCount: {
      fontSize: 12,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    ownStat: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingVertical: 4,
    },
    replyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 32,
      paddingHorizontal: 8,
      borderRadius: 999,
    },
    replyBtnText: {
      fontSize: 12,
      color: color.muted,
      ...strongFace(color),
    },
    thread: {
      marginStart: 16,
      paddingStart: 12,
      borderStartWidth: 1.5,
      marginBottom: 4,
    },
    threadToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 34,
      alignSelf: 'flex-start',
      paddingVertical: 4,
    },
    composer: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: color.line,
      backgroundColor: color.paper,
      gap: 8,
    },
    replyBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
      backgroundColor: color.elevated,
    },
    composerTools: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    ownToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.line,
      backgroundColor: color.elevated,
    },
    ownToggleText: {
      fontSize: 12,
      lineHeight: 16,
      color: color.muted,
      ...strongFace(color),
    },
    input: {
      flex: 1,
      minWidth: 0,
      minHeight: 42,
      maxHeight: 105,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: color.lineStrong,
      borderRadius: 21,
      backgroundColor: color.elevated,
      color: color.ink,
      fontSize: 14,
    },
    sendBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
  });
