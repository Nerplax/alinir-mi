import { memo, useContext, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  ArrowDown,
  ArrowUp,
  BellOff,
  BellPlus,
  BookOpen,
  Bookmark,
  ChevronRight,
  Images,
  MessageCircle,
} from 'lucide-react-native';
import { photoPaths, productTitle, type AppState, type Post } from '../../../shared/model';
import {
  ComparisonTabs,
  comparisonLabel,
  comparisonSlides,
  describeComparison,
  PhotoPosition,
  PhotoViewer,
} from '../../components/PhotoField';
import { Avatar, Button, CategoryIcon, IconButton, PostTypeBadge, ProductImage, ProfileName } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { displayName, msg, priceLabel, relativeTime, t } from '../../i18n/locale';
import type { Perform } from '../../services/connection';
import { SafetyMenu } from '../account/Legal';
import { ProductNavigation } from '../products/ProductNavigation';
import { Poll } from '../questions/Polls';
import { ShareQuestion } from '../questions/ShareQuestion';

type FeedCardProps = {
  state: AppState;
  perform: Perform;
  busy: boolean;
  post: Post;
  height: number;
  onOpen: () => void;
  onComments: () => void;
  selected: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
};

export const FeedCard = memo(function FeedCard({
  post,
  height,
  state,
  perform,
  busy,
  onOpen,
  onComments,
  selected,
  onPrevious,
  onNext,
}: FeedCardProps) {
  const { color, layout } = useTheme();
  const toast = useToast();
  const styles = useThemedStyles(makeStyles);
  const { fontScale } = useWindowDimensions();
  const nav = useContext(ProductNavigation);
  const me = state.me;
  const author = state.people[post.authorId];
  const name = displayName(author?.name ?? 'Yeni üye');
  const paths = [...photoPaths(post), ...photoPaths(post.contender)];
  const hasPhoto = paths.length > 0;
  const [viewer, setViewer] = useState<number>();
  const [slideIndex, setSlideIndex] = useState(0);
  const [mediaSize, setMediaSize] = useState({ width: 0, height: 0 });
  const mediaPager = useRef<ComponentRef<typeof ScrollView>>(null);
  const slides = post.contender ? comparisonSlides(post, post.contender) : [];
  const active = slides[Math.min(slideIndex, slides.length - 1)];
  const item = active?.item ?? post;
  const viewerSlides = slides.filter(slide => slide.path);
  const viewerPaths = active ? viewerSlides.map(slide => slide.path) : paths;

  function movePhoto(index: number) {
    setSlideIndex(index);
    mediaPager.current?.scrollTo({ x: index * mediaSize.width, animated: false });
  }

  function showPhoto(index: number) {
    const slide = slides[index];
    if (!slide?.path) {
      onOpen();
      return;
    }
    setViewer(slides.slice(0, index).filter(entry => entry.path).length);
  }

  const saved = me.saved.includes(post.id);
  const following = me.following?.includes(post.id) === true;
  const compact = height < 500;
  const scrollCard = hasPhoto
    ? height < 355 || fontScale > 1.35 || (!!post.contender && height < 445)
    : height < 375 || fontScale > 1.35;

  const metaAndActions = (
    <>
      <View style={styles.metaBar}>
        <View style={[layout.row, layout.flex, { minWidth: 0 }]}>
          <Avatar compact name={name} image={author?.avatar} />
          <View style={[layout.wrap, layout.flex, { gap: 5, alignItems: 'center' }]}>
            <ProfileName compact name={name} person={author} memberId={post.authorId} />
            <Text numberOfLines={1} style={[layout.small, { flexShrink: 0 }]}>
              · {relativeTime(post.createdAt)}
            </Text>
          </View>
        </View>
        <View style={styles.iconGroup}>
          <IconButton
            compact
            tone="gold"
            filled
            label={saved ? t('Kaydı kaldır') : t('Soruyu kaydet')}
            icon={Bookmark}
            active={saved}
            disabled={busy}
            onPress={() => {
              void perform({ type: 'save', postId: post.id });
              if (me.account) toast(t(saved ? 'Kayıt kaldırıldı.' : 'Soru kaydedildi.'));
            }}
          />
          <ShareQuestion
            id={post.id}
            options={close => (
              <>
                <Button
                  kind="secondary"
                  icon={following ? BellOff : BellPlus}
                  title={t(following ? 'Takibi bırak' : 'Soruyu takip et')}
                  disabled={busy}
                  onPress={() => {
                    void perform({ type: 'follow', postId: post.id, enabled: !following });
                    if (me.account) toast(t(following ? 'Soru takibi bırakıldı.' : 'Soru takip ediliyor.'));
                    close();
                  }}
                />
                <Button
                  kind="secondary"
                  icon={ChevronRight}
                  title={t('İncele')}
                  onPress={() => {
                    close();
                    onOpen();
                  }}
                />
                <SafetyMenu state={state} busy={busy} perform={perform} subject={post.authorId} postId={post.id} inline />
              </>
            )}
          />
        </View>
      </View>

      <View style={styles.actions}>
        <View style={styles.actionPills}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Yorumları aç')}
            onPress={onComments}
            style={({ pressed }) => [styles.actionPill, pressed && { opacity: 0.68 }]}
          >
            <MessageCircle size={15} color={color.primary} strokeWidth={2.1} />
            <Text style={styles.actionText}>{msg('{0} yorum', post.entries.filter(e => !e.product).length)}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => nav.open({ ...post, product: item.product, brand: item.brand })}
            style={({ pressed }) => [styles.actionPill, styles.profilePill, pressed && { opacity: 0.68 }]}
          >
            <BookOpen size={14} color={color.second} strokeWidth={2.1} />
            <Text style={[styles.actionText, { color: color.second }]}>{t('Ürün profili')}</Text>
            <ChevronRight size={13} color={color.second} />
          </Pressable>
        </View>
        {Platform.OS === 'web' && (
          <View style={styles.iconGroup}>
            <IconButton compact icon={ArrowUp} label={t('Önceki ürün')} disabled={!onPrevious} onPress={() => onPrevious?.()} />
            <IconButton compact icon={ArrowDown} label={t('Sonraki ürün')} disabled={!onNext} onPress={() => onNext?.()} />
          </View>
        )}
      </View>
    </>
  );

  // Editorial typographic card for photo-less posts (no giant empty placeholder box)
  const textCard = (
    <View style={[styles.textCardOuter, scrollCard && styles.tallCard]}>
      <View style={styles.textCardSurface}>
        <View style={[layout.wrap, { gap: 6, alignItems: 'center' }]}>
          <PostTypeBadge comparison={!!post.contender} />
          <View style={styles.inlineCatPill}>
            <CategoryIcon category={post.category} sub={post.subcategory} size={13} />
            <Text numberOfLines={1} style={styles.inlineCatText}>
              {t(post.subcategory)}
            </Text>
          </View>
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel={post.question} onPress={onOpen} style={{ gap: 6 }}>
          <Text numberOfLines={3} style={styles.editorialHeadline}>
            {post.question}
          </Text>
          {!!post.details && (
            <Text numberOfLines={compact ? 2 : 4} style={styles.editorialBody}>
              {post.details}
            </Text>
          )}
        </Pressable>

        {!post.contender ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('İncele') + ' · ' + productTitle(post)}
            onPress={onOpen}
            style={({ pressed }) => [styles.productStrip, pressed && { opacity: 0.78 }]}
          >
            <View style={styles.productStripIcon}>
              <CategoryIcon category={post.category} sub={post.subcategory} size={19} />
            </View>
            <View style={[layout.flex, { minWidth: 0, gap: 2 }]}>
              <Text numberOfLines={2} style={styles.productStripTitle}>
                {productTitle(post)}
              </Text>
              {!!post.specs && (
                <Text numberOfLines={2} style={layout.small}>
                  {post.specs}
                </Text>
              )}
            </View>
            <View style={styles.priceBadge}>
              {!!post.rounds?.length && <Text style={styles.priceCaption}>{t('Güncel fiyat')}</Text>}
              <Text style={styles.priceText}>{priceLabel(post.price)}</Text>
            </View>
          </Pressable>
        ) : (
          (!!post.specs || !!post.contender.specs) && (
            <View style={styles.duelSpecsBox}>
              {!!post.specs && (
                <Text numberOfLines={1} style={layout.small}>
                  <Text style={{ color: color.first, ...strongFace(color) }}>1. </Text>
                  {post.specs}
                </Text>
              )}
              {!!post.contender.specs && (
                <Text numberOfLines={1} style={layout.small}>
                  <Text style={{ color: color.second, ...strongFace(color) }}>2. </Text>
                  {post.contender.specs}
                </Text>
              )}
            </View>
          )
        )}

        <Poll compact post={post} state={state} busy={busy} perform={perform} />
        {metaAndActions}
      </View>
    </View>
  );

  // Rich photo hero card when at least one photo is attached
  const photoCard = (
    <View style={[styles.card, scrollCard && styles.tallCard]}>
      <View
        style={[styles.photo, scrollCard && styles.compactPhoto]}
        onLayout={event => {
          if (!active) return;
          const { width, height } = event.nativeEvent.layout;
          setMediaSize({ width, height });
          requestAnimationFrame(() => mediaPager.current?.scrollTo({ x: slideIndex * width, animated: false }));
        }}
      >
        {active ? (
          <ScrollView
            ref={mediaPager}
            horizontal
            pagingEnabled
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={event => {
              if (mediaSize.width) {
                setSlideIndex(
                  Math.max(0, Math.min(slides.length - 1, Math.round(event.nativeEvent.contentOffset.x / mediaSize.width))),
                );
              }
            }}
          >
            {mediaSize.width > 0 &&
              slides.map((slide, index) => (
                <Pressable
                  key={index}
                  style={mediaSize}
                  accessibilityRole="button"
                  accessibilityLabel={
                    slide.path ? t('Fotoğrafı büyüt') + ' · ' + describeComparison(slide) : describeComparison(slide)
                  }
                  onPress={() => showPhoto(index)}
                >
                  {slide.path ? (
                    <ProductImage product={{ ...post, ...slide.item, image: slide.path, artwork: undefined }} size={135} fill />
                  ) : (
                    <View style={styles.noPhoto}>
                      <ProductImage product={{ ...post, ...slide.item, image: undefined, artwork: undefined }} size={48} />
                      <Text numberOfLines={2} style={layout.heading}>
                        {productTitle(slide.item)}
                      </Text>
                    </View>
                  )}
                </Pressable>
              ))}
          </ScrollView>
        ) : (
          <Pressable
            style={layout.flex}
            accessibilityRole="button"
            accessibilityLabel={t('Fotoğrafı büyüt')}
            onPress={() => setViewer(0)}
          >
            <ProductImage product={{ ...post, image: paths[0] }} size={135} fill />
          </Pressable>
        )}
        <View pointerEvents="none" style={styles.typeOverlay}>
          <PostTypeBadge comparison={!!post.contender} overlay />
        </View>
        <View pointerEvents="none" style={styles.tag}>
          <CategoryIcon category={post.category} sub={post.subcategory} tone={color.primary} size={13} />
          <Text style={styles.tagText}>{active ? comparisonLabel(active.side) : t(post.subcategory)}</Text>
        </View>
        {paths.length > 1 && (
          <View pointerEvents="none" style={styles.photoCount}>
            <Images size={13} color="#FFFFFF" />
            {active ? (
              <PhotoPosition
                index={Math.min(slideIndex, slides.length - 1)}
                count={slides.length}
                announce={viewer === undefined}
                style={styles.photoCountText}
              />
            ) : (
              <Text style={styles.photoCountText}>{paths.length}</Text>
            )}
          </View>
        )}
      </View>

      <View style={[styles.copy, { gap: compact ? 5 : 9 }]}>
        {active && (
          <ComparisonTabs
            side={active.side}
            onSelect={side => {
              if (side !== active.side) movePhoto(slides.findIndex(slide => slide.side === side));
            }}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('İncele') + ' · ' + productTitle(item)}
          onPress={onOpen}
          style={styles.itemLine}
        >
          <Text numberOfLines={2} style={styles.itemName}>
            {productTitle(item)}
          </Text>
          <View style={styles.priceBadge}>
            {!!post.rounds?.length && <Text style={styles.priceCaption}>{t('Güncel fiyat')}</Text>}
            <Text style={styles.priceText}>{priceLabel(item.price)}</Text>
          </View>
        </Pressable>
        {!!active && !!item.specs && (
          <Text numberOfLines={compact ? 1 : 2} style={layout.small}>
            {item.specs}
          </Text>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel={post.question} onPress={onOpen} style={styles.questionBlock}>
          <Text numberOfLines={2} style={styles.questionText}>
            {post.question}
          </Text>
          {!!post.details && !compact && (
            <Text numberOfLines={1} style={layout.small}>
              {post.details}
            </Text>
          )}
        </Pressable>
        <Poll compact post={post} state={state} busy={busy} perform={perform} />
        {metaAndActions}
      </View>
    </View>
  );

  const card = hasPhoto ? photoCard : textCard;

  return (
    <View
      style={{ height }}
      aria-hidden={!selected}
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? 'auto' : 'no-hide-descendants'}
    >
      {scrollCard ? <ScrollView nestedScrollEnabled contentContainerStyle={styles.scrollCard}>{card}</ScrollView> : card}
      {viewer !== undefined && viewerPaths.length > 0 && (
        <PhotoViewer
          paths={viewerPaths}
          index={Math.min(viewer, viewerPaths.length - 1)}
          describe={active ? index => describeComparison(viewerSlides[index]) : undefined}
          onSelect={index => {
            setViewer(index);
            if (active) movePhoto(slides.indexOf(viewerSlides[index]));
          }}
          onClose={() => setViewer(undefined)}
        />
      )}
    </View>
  );
}, (prev, next) => {
  if (
    prev.post !== next.post ||
    prev.height !== next.height ||
    prev.selected !== next.selected ||
    prev.busy !== next.busy ||
    Boolean(prev.onPrevious) !== Boolean(next.onPrevious) ||
    Boolean(prev.onNext) !== Boolean(next.onNext)
  ) {
    return false;
  }
  const prevAuthor = prev.state.people[prev.post.authorId];
  const nextAuthor = next.state.people[next.post.authorId];
  if (prevAuthor !== nextAuthor) return false;
  if (prev.state.me.id !== next.state.me.id) return false;
  if (prev.state.me.saved.includes(prev.post.id) !== next.state.me.saved.includes(next.post.id)) return false;
  if ((prev.state.me.following?.includes(prev.post.id) === true) !== (next.state.me.following?.includes(next.post.id) === true)) {
    return false;
  }
  if (prev.state.me.gender !== next.state.me.gender || prev.state.me.age !== next.state.me.age) return false;
  if (prev.state.me.interests !== next.state.me.interests) return false;
  if (prev.state.me.watches !== next.state.me.watches) return false;
  return true;
});

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    iconGroup: { flexDirection: 'row', alignItems: 'center' },
    card: {
      flex: 1,
      paddingTop: 14,
      paddingHorizontal: 16,
      gap: 10,
    },
    textCardOuter: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    textCardSurface: {
      backgroundColor: color.paper,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: color.line,
      padding: 18,
      gap: 13,
    },
    inlineCatPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
      maxWidth: '62%',
    },
    inlineCatText: {
      fontSize: 11.5,
      lineHeight: 15,
      color: color.ink,
      flexShrink: 1,
      ...strongFace(color, '600'),
    },
    editorialHeadline: {
      fontSize: 22,
      lineHeight: 29,
      letterSpacing: -0.55,
      color: color.ink,
      ...strongFace(color, '800'),
    },
    editorialBody: {
      fontSize: 14.5,
      lineHeight: 21,
      color: color.muted,
      ...regularFace(color),
    },
    productStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 12,
      borderRadius: 14,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
    },
    productStripIcon: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: color.paper,
      borderWidth: 1,
      borderColor: color.line,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    productStripTitle: {
      fontSize: 15.5,
      lineHeight: 20,
      color: color.ink,
      ...strongFace(color),
    },
    duelSpecsBox: {
      gap: 3,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
    },
    scrollCard: { flexGrow: 1 },
    tallCard: { flexGrow: 1, flexShrink: 0 },
    photo: {
      flex: 1,
      minHeight: 0,
      overflow: 'hidden',
      borderRadius: 18,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
    },
    compactPhoto: { flex: 0, height: 178 },
    noPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20 },
    typeOverlay: {
      position: 'absolute',
      left: 10,
      top: 10,
    },
    tag: {
      position: 'absolute',
      left: 10,
      bottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: color.glass,
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 5,
      maxWidth: '78%',
    },
    tagText: { color: color.ink, fontSize: 12, flexShrink: 1, ...strongFace(color) },
    photoCount: {
      position: 'absolute',
      right: 10,
      top: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: color.glassDark,
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 4,
    },
    photoCountText: { color: '#FFFFFF', fontSize: 12, ...strongFace(color) },
    itemLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' },
    itemName: { flexShrink: 1, flexGrow: 1, flexBasis: 146, fontSize: 22, lineHeight: 27, letterSpacing: -0.5, color: color.ink, ...strongFace(color) },
    priceBadge: { alignItems: 'flex-end', flexShrink: 1, backgroundColor: color.tint, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
    priceCaption: { fontSize: 10, lineHeight: 13, color: color.muted, ...strongFace(color) },
    priceText: { fontSize: 18, lineHeight: 23, color: color.ink, fontVariant: ['tabular-nums'], ...strongFace(color) },
    questionBlock: { gap: 2 },
    questionText: { fontSize: 15, lineHeight: 21, color: color.ink, ...strongFace(color, '600') },
    metaBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingTop: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: color.line,
    },
    copy: { paddingBottom: 4 },
    actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
    actionPills: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, flexShrink: 1 },
    actionPill: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.line,
      maxWidth: '100%',
    },
    profilePill: {
      backgroundColor: color.secondBg,
      borderColor: color.secondBorder,
    },
    actionText: { color: color.ink, fontSize: 12.5, flexShrink: 1, ...strongFace(color) },
  });
