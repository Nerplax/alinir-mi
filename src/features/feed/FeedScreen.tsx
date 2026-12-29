import { t } from '../../i18n/locale';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftRight, GalleryVerticalEnd, HandHeart, List, RotateCw, Scale, SlidersHorizontal, X } from 'lucide-react-native';
import type { AppState, Post } from '../../../shared/model';
import { canRespond, productTitle } from '../../../shared/model';
import type { Perform, ReadFeed } from '../../services/connection';
import { tapHaptic } from '../../services/haptics';
import { CommentComposer, CommentList, useCommentTarget } from '../questions/Comments';
import { Button, Empty, IconButton, Loading, Notice } from '../../components/ui';
import { FeedCardSkeleton, FeedListSkeleton } from '../../components/Skeleton';
import { RefreshingScroll } from '../../components/RefreshingScroll';
import { QuestionRow } from '../questions/QuestionSummary';
import { FeedCard } from './FeedCard';
import { useWebCardScroll } from './useWebCardScroll';

type Props = {
  state: AppState;
  busy: boolean;
  perform: Perform;
  onOpen: (id: string) => void;
  error: string;
  onProfile: () => void;
  onAsk: () => void;
  onHelp: () => void;
  visible: boolean;
  readFeed: ReadFeed;
  refreshing:boolean;
  onRefresh:()=>Promise<void>;
};

type Feed = 'all' | 'personal';
type PostKind = 'all' | 'poll' | 'comparison';
type PageBoundary = { cursor: string; last: Pick<Post, 'createdAt' | 'id'> } | { cursor: null };

function FeedListSpacer() {
  return <View style={{ height: 10 }} />;
}

export function FeedScreen(props: Props) {
  const [feed, setFeed] = useState<Feed>('all');
  const [postKind, setPostKind] = useState<PostKind>('all');
  const positions = useRef<Record<string, string | undefined>>({});
  const pages = useRef(new Map<string, PageBoundary>());
  const personalKey = JSON.stringify([...props.state.me.interests].sort());
  useEffect(() => {
    for (const k of Object.keys(positions.current)) {
      if (k.startsWith('personal:')) delete positions.current[k];
    }
    for (const k of pages.current.keys()) {
      if (!k.startsWith('all:') && !k.startsWith(`personal:${personalKey}:`)) pages.current.delete(k);
    }
  }, [personalKey]);
  const key = feed === 'all' ? `all:${postKind}` : `personal:${personalKey}:${postKind}`;
  const posKey = `${feed}:${postKind}`;
  return <FeedView key={key} {...props} feed={feed} select={setFeed} postKind={postKind} selectKind={setPostKind}
    initialPost={positions.current[posKey]}
    initialBoundary={pages.current.get(key)}
    cacheBoundary={page => pages.current.set(key, page)}
    remember={id => { positions.current[posKey] = id; }} />;
}

function FeedView({ state, busy, perform, onOpen, error, onProfile, onAsk, onHelp, visible, readFeed, feed, select, postKind, selectKind,
  initialPost, initialBoundary, cacheBoundary, remember, refreshing, onRefresh }: Props & {
  feed: Feed;
  select: (feed: Feed) => void;
  postKind: PostKind;
  selectKind: (kind: PostKind) => void;
  initialPost?: string;
  initialBoundary?: PageBoundary;
  cacheBoundary: (page: PageBoundary) => void;
  remember: (id: string) => void;
}) {
  const { color,layout,modalAnimation,settings,change } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const interests = feed === 'personal';
  const list = settings.feedView==='list';
  const [boundary, setBoundary] = useState(initialBoundary);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [failure, setFailure] = useState<{ cursor: string | null }>();
  const pending = useRef<AbortController>(null);
  const cache = useRef(cacheBoundary);
  useEffect(() => () => pending.current?.abort(), []);
  const loadPage = useCallback(async (cursor: string | null) => {
    if (pending.current && !pending.current.signal.aborted) return false;
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    setFailure(undefined);
    try {
      const page = await readFeed(
        interests ? 'interests' : 'all',
        cursor,
        request.signal,
        postKind === 'all' ? undefined : postKind,
      );
      if (request.signal.aborted) return false;
      const last = page.posts.at(-1);
      const next: PageBoundary = page.nextCursor && last ? { cursor: page.nextCursor, last } : { cursor: null };
      setBoundary(next);
      cache.current(next);
      return true;
    } catch {
      if (!request.signal.aborted) setFailure({ cursor });
      return false;
    } finally {
      if (pending.current === request) {
        pending.current = null;
        if (!request.signal.aborted) setLoading(false);
      }
    }
  }, [interests, postKind, readFeed]);
  const posts = useMemo(() => {
    if (!boundary) return [];
    const matches = (p: Post) => state.me.interests.includes(p.category);
    const kindMatches = (p: Post) =>
      postKind === 'all' || (postKind === 'comparison' ? !!p.contender : !p.contender);
    // The current app snapshot also covers edits, votes, newly posted questions and removals.
    const included = state.posts.filter(p => kindMatches(p) && (!interests || matches(p)) && (!boundary.cursor ||
      p.createdAt > boundary.last.createdAt || (p.createdAt === boundary.last.createdAt && p.id >= boundary.last.id)));
    included.sort((a,b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    if (interests) return included;
    // Open discovery on a different category when both feeds would start on the same item.
    if (!included.length || !matches(included[0])) return included;
    const outside = state.posts.find(p => kindMatches(p) && !matches(p));
    return outside ? [outside, ...included.filter(p => p.id !== outside.id)] : included;
  }, [boundary, state.posts, state.me.interests, interests, postKind]);
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(() => Math.max(0, posts.findIndex(p => p.id === initialPost)));
  const [discussion, setDiscussion] = useState<string>();
  const [kindMenuOpen, setKindMenuOpen] = useState(false);
  useEffect(()=>{if(!visible)setDiscussion(undefined);},[visible]);
  const pager = useRef<FlatList<Post>>(null);
  const pagerBox = useRef<ComponentRef<typeof View>>(null);
  const listScroll = useRef<FlatList<Post>>(null);
  const visibleId = useRef(initialPost);
  const ready = useRef(false);
  const active = Math.max(0, Math.min(posts.length - 1, index));
  const post = state.posts.find((p) => p.id === discussion);
  const { scrollY, animating, stopScrollAnim, smoothScrollTo, scheduleSnap } = useWebCardScroll({
    pager,
    pagerBox,
    active,
    count: posts.length,
    height,
    enabled: visible && !list && !discussion,
    reduceMotion: settings.motion === 'none',
    onJump: jump,
  });
  useEffect(() => {
    if (!visible || refreshing || reloading || loading || failure) return;
    if (!boundary || (boundary.cursor && (!posts.length || (!list && active >= posts.length - 2)))) {
      void loadPage(boundary?.cursor ?? null);
    }
  }, [active, boundary, failure, list, loading, loadPage, posts.length, refreshing, reloading, visible]);
  useEffect(() => {
    if (visible && !list && height > 0 && posts.length > 0 && !ready.current) {
      restorePosition();
    }
  }, [height, list, posts.length, visible]);
  useLayoutEffect(() => {
    if (visible && ready.current && !animating.current && posts[index]?.id !== visibleId.current) restorePosition();
  }, [posts, visible]);
  async function refreshFeed() {
    if (refreshing || reloading) return;
    pending.current?.abort();
    stopScrollAnim();
    setReloading(true);
    try {
      const [, updated] = await Promise.all([onRefresh(), loadPage(null)]);
      if (!updated) return;
      visibleId.current = undefined;
      ready.current = false;
      remember('');
      setIndex(0);
      scrollY.current = 0;
      requestAnimationFrame(() => {
        pager.current?.scrollToOffset({ offset: 0, animated: false });
        listScroll.current?.scrollToOffset({ offset: 0, animated: false });
        ready.current = true;
      });
    } finally {
      setReloading(false);
    }
  }
  const refreshProps={refreshing:refreshing || reloading,onRefresh:()=>void refreshFeed()};
  function restorePosition() {
    if (!visible || !height || !posts.length) return;
    stopScrollAnim();
    const i = Math.max(0, posts.findIndex(p => p.id === visibleId.current));
    scrollY.current = height * i;
    pager.current?.scrollToOffset({ offset: height * i, animated: false });
    ready.current = true;
    trackPosition(i);
  }
  function trackPosition(i: number) {
    if (!visible || !ready.current || !posts[i]) return;
    visibleId.current = posts[i].id;
    remember(posts[i].id);
    setIndex(i);
  }
  function switchFeed(next: Feed) {
    if (next === feed) return;
    tapHaptic(modalAnimation !== 'none', 'selection');
    stopScrollAnim();
    // A final scroll event may report zero while the old view is being detached.
    ready.current = false;
    select(next);
  }
  function switchKind(next: PostKind) {
    setKindMenuOpen(false);
    if (next === postKind) return;
    tapHaptic(modalAnimation !== 'none', 'selection');
    stopScrollAnim();
    // A final scroll event may report zero while the old view is being detached.
    ready.current = false;
    selectKind(next);
  }
  function jump(i: number) {
    if (i < 0 || i >= posts.length || height <= 0) return;
    ready.current = true;
    trackPosition(i);
    smoothScrollTo(height * i);
  }
  const kindButtonActive = postKind !== 'all' || kindMenuOpen;
  const kindButtonBg =
    postKind === 'poll' ? color.buyBg : postKind === 'comparison' ? color.secondBg : kindMenuOpen ? color.primarySoft : color.elevated;
  const kindButtonBorder =
    postKind === 'poll' ? color.buyBorder : postKind === 'comparison' ? color.secondBorder : kindMenuOpen ? color.primary : color.line;
  const kindButtonInk =
    postKind === 'poll' ? color.buy : postKind === 'comparison' ? color.second : kindMenuOpen ? color.primary : color.muted;
  const KindIcon = postKind === 'poll' ? Scale : postKind === 'comparison' ? ArrowLeftRight : SlidersHorizontal;
  const kindButtonLabel = postKind === 'poll' ? 'Al / Alma' : postKind === 'comparison' ? 'Karşılaştırma' : 'Tür';

  const pagerExtraData = useMemo(
    () => ({ active, busy, me: state.me, people: state.people }),
    [active, busy, state.me, state.people],
  );
  const listExtraData = useMemo(
    () => ({ busy, me: state.me }),
    [busy, state.me],
  );

  const nativeRefreshControl =
    Platform.OS === 'web' ? undefined : (
      <RefreshControl
        refreshing={refreshProps.refreshing}
        onRefresh={refreshProps.onRefresh}
        tintColor={color.primary}
        colors={[color.primary]}
        progressBackgroundColor={color.paper}
      />
    );

  return (
    <View style={layout.flex}>
      <View style={styles.toolbar}>
        <View style={styles.filters}>
          {(['all','personal'] as const).map(value=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:feed===value}}
            onPress={()=>switchFeed(value)} style={styles.filter}>
            <Text style={[styles.filterText,feed===value&&styles.filterSelected]}>{t(value==='all'?'Tümü':'İlgi alanlarım')}</Text>
            {feed===value && <View style={styles.filterLine}/>}
          </Pressable>)}
        </View>
        <View style={styles.iconGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('İlan türü filtresi')}
            accessibilityState={{ expanded: kindMenuOpen, selected: postKind !== 'all' }}
            onPress={() => {
              tapHaptic(modalAnimation !== 'none', 'selection');
              setKindMenuOpen(open => !open);
            }}
            style={({ pressed }) => [
              styles.kindToggle,
              { backgroundColor: kindButtonBg, borderColor: kindButtonBorder },
              pressed && { opacity: 0.7 },
            ]}
          >
            <KindIcon size={12} color={kindButtonInk} strokeWidth={2.25} />
            <Text style={[styles.kindToggleText, kindButtonActive && { color: kindButtonInk, ...strongFace(color) }]}>
              {t(kindButtonLabel)}
            </Text>
          </Pressable>
          <IconButton compact tone="gold" icon={HandHeart} label={t('Kararsızlara yardım et')} onPress={onHelp} />
          <IconButton compact icon={list?GalleryVerticalEnd:List} label={t(list?'Kart görünümü':'Hızlı liste görünümü')}
            onPress={()=>{
              tapHaptic(modalAnimation !== 'none', 'selection');
              change({...settings,feedView:list?'cards':'list'});
            }}/>
          {Platform.OS==='web' && <IconButton compact icon={RotateCw} label={t('Akışı yenile')} disabled={refreshProps.refreshing} onPress={()=>void refreshFeed()}/>}
        </View>
      </View>
      {kindMenuOpen && (
        <View style={styles.kindBar} accessibilityRole="tablist" accessibilityLabel={t('İlan türü filtresi')}>
          {(
            [
              { value: 'all', label: 'Tümü' },
              { value: 'poll', label: 'Al / Alma', icon: Scale },
              { value: 'comparison', label: 'Karşılaştırma', icon: ArrowLeftRight },
            ] as const
          ).map(option => {
            const selected = postKind === option.value;
            const activeBg =
              option.value === 'poll'
                ? color.buyBg
                : option.value === 'comparison'
                  ? color.secondBg
                  : color.primarySoft;
            const activeBorder =
              option.value === 'poll'
                ? color.buyBorder
                : option.value === 'comparison'
                  ? color.secondBorder
                  : color.primary;
            const activeInk =
              option.value === 'poll'
                ? color.buy
                : option.value === 'comparison'
                  ? color.second
                  : color.primary;
            const Icon = 'icon' in option ? option.icon : undefined;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => switchKind(option.value)}
                style={({ pressed }) => [
                  styles.kindPill,
                  selected && { backgroundColor: activeBg, borderColor: activeBorder },
                  pressed && { opacity: 0.7 },
                ]}
              >
                {Icon && <Icon size={12} color={selected ? activeInk : color.muted} strokeWidth={2.3} />}
                <Text style={[styles.kindText, selected && { color: activeInk, ...strongFace(color) }]}>
                  {t(option.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {failure && <View style={{paddingHorizontal:16,paddingTop:8}}>
        <Button kind="secondary" title={t('Akış yüklenemedi. Tekrar dene.')} icon={RotateCw}
          onPress={() => void (failure.cursor ? loadPage(failure.cursor) : refreshFeed())}/>
      </View>}
      <View
        ref={pagerBox}
        style={layout.flex}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) setHeight(h);
        }}
      >
        {(!boundary || (boundary.cursor && !posts.length)) ? (!failure && (list ? <FeedListSkeleton /> : <FeedCardSkeleton />)) : posts.length === 0 ? (
          <RefreshingScroll {...refreshProps} contentContainerStyle={{padding:14}}><View style={layout.panel}>
            <Empty message={
              postKind === 'comparison'
                ? t('Bu görünümde henüz karşılaştırma sorusu yok.')
                : postKind === 'poll'
                  ? t('Bu görünümde henüz Al / Alma sorusu yok.')
                  : interests
                    ? t('Bu ilgi alanlarında henüz soru yok.')
                    : t('Henüz soru paylaşılmadı.')
            } />
            {postKind !== 'all' ? (
              <View style={layout.wrap}>
                <Button kind="secondary" title={t('Filtreyi temizle')} onPress={() => switchKind('all')} />
                <Button title={t('Soru paylaş')} onPress={onAsk} />
              </View>
            ) : (
              <Button title={interests ? t('İlgi alanlarımı düzenle') : t('İlk soruyu paylaş')} onPress={interests ? onProfile : onAsk} />
            )}
          </View></RefreshingScroll>
        ) : list ? (
          <FlatList
            ref={listScroll}
            data={posts}
            extraData={listExtraData}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.list}
            ItemSeparatorComponent={FeedListSpacer}
            refreshControl={nativeRefreshControl}
            windowSize={7}
            maxToRenderPerBatch={8}
            initialNumToRender={8}
            removeClippedSubviews={Platform.OS === 'android'}
            onEndReachedThreshold={0.4}
            onEndReached={() => {
              if (visible && boundary.cursor && !failure && !loading && !reloading && !refreshing) {
                void loadPage(boundary.cursor);
              }
            }}
            renderItem={({ item: p }) => (
              <QuestionRow post={p} state={state} busy={busy} perform={perform} onOpen={onOpen} onComments={setDiscussion} />
            )}
            ListFooterComponent={
              boundary.cursor && !failure ? (
                loading ? <Loading /> : (
                  <View style={{ paddingTop: 10 }}>
                    <Button kind="secondary" title={t('Daha fazla soru yükle')} onPress={() => void loadPage(boundary.cursor)} />
                  </View>
                )
              ) : undefined
            }
          />
        ) : (
          height > 0 && (
            <FlatList
              ref={pager}
              data={posts}
              extraData={pagerExtraData}
              keyExtractor={item => item.id}
              getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
              refreshControl={nativeRefreshControl}
              pagingEnabled={Platform.OS !== 'web'}
              snapToInterval={Platform.OS !== 'web' ? height : undefined}
              decelerationRate="fast"
              disableIntervalMomentum
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              windowSize={5}
              maxToRenderPerBatch={3}
              initialNumToRender={2}
              removeClippedSubviews={Platform.OS === 'android'}
              onContentSizeChange={restorePosition}
              onScrollToIndexFailed={() => {}}
              onScroll={(e) => {
                const y = e.nativeEvent.contentOffset.y;
                if (animating.current) return;
                scrollY.current = y;
                const nearest = Math.max(0, Math.min(posts.length - 1, Math.round(y / height)));
                trackPosition(nearest);
                scheduleSnap(nearest);
              }}
              renderItem={({ item: p, index: i }) => (
                <FeedCard
                  post={p}
                  height={height}
                  state={state}
                  busy={busy}
                  selected={i === active}
                  onPrevious={i > 0 ? () => jump(i - 1) : undefined}
                  onNext={i < posts.length - 1 ? () => jump(i + 1) : undefined}
                  perform={perform}
                  onOpen={() => onOpen(p.id)}
                  onComments={() => setDiscussion(p.id)}
                />
              )}
            />
          )
        )}
      </View>
      {post && (
        <Modal transparent visible animationType={modalAnimation} onRequestClose={() => setDiscussion(undefined)}>
          <KeyboardAvoidingView
            style={styles.overlay}
            behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Yorumları kapat")}
              style={StyleSheet.absoluteFill}
              onPress={() => setDiscussion(undefined)}
            />
            <SafeAreaView edges={['bottom']} style={styles.sheet}>
              <View style={layout.between}>
                <View style={layout.flex}>
                  <Text style={layout.section}>{t("Yorumlar")}</Text>
                  <Text style={layout.small}>{productTitle(post)}</Text>
                </View>
                <IconButton label={t("Kapat")} icon={X} onPress={() => setDiscussion(undefined)} />
              </View>
              <FeedDiscussion key={post.id} {...{post,state,busy,perform,error}}/>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </View>
  );
}

function FeedDiscussion({post,state,busy,perform,error}:Pick<Props,'state'|'busy'|'perform'|'error'> & {post:Post}) {
  const {layout}=useTheme();
  const discussion=useCommentTarget();
  const allowed=canRespond(post,state.me);
  return <>
    <ScrollView keyboardShouldPersistTaps="handled">
      {!!error&&<Notice message={error}/>}
      {!allowed&&<Text style={layout.muted}>{t('Profilin bu sorunun yanıt koşullarıyla eşleşmiyor.')}</Text>}
      <CommentList {...{post,state,busy,perform}} allowReply={allowed} onReply={discussion.reply} inlineSafety/>
    </ScrollView>
    {allowed&&<CommentComposer {...{post,state,busy,perform,discussion}}/>}
  </>;
}

const makeStyles = (color: Palette) => StyleSheet.create({
  toolbar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',columnGap:4,
    paddingHorizontal:12,backgroundColor:color.paper,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:color.line},
  filters:{flexDirection:'row',alignItems:'center',gap:12,flexShrink:1},
  filter:{minHeight:44,justifyContent:'center',paddingHorizontal:2},
  filterText:{color:color.muted,fontSize:13.5,...regularFace(color)},
  filterSelected:{color:color.ink,...strongFace(color)},
  filterLine:{position:'absolute',left:0,right:0,bottom:0,height:2.5,borderTopLeftRadius:3,borderTopRightRadius:3,backgroundColor:color.accent},
  iconGroup:{flexDirection:'row',alignItems:'center',gap:2},
  kindToggle:{
    flexDirection:'row',alignItems:'center',gap:5,
    paddingHorizontal:9,paddingVertical:5,borderRadius:999,
    borderWidth:1,
  },
  kindToggleText:{fontSize:12,lineHeight:15,color:color.muted,...regularFace(color)},
  kindBar:{
    flexDirection:'row',alignItems:'center',gap:6,
    paddingHorizontal:12,paddingVertical:7,
    backgroundColor:color.paper,
    borderBottomWidth:1,borderBottomColor:color.line,
  },
  kindPill:{
    flexDirection:'row',alignItems:'center',gap:5,
    paddingHorizontal:10,paddingVertical:5,
    borderRadius:999,borderWidth:1,
    borderColor:color.line,backgroundColor:color.elevated,
  },
  kindText:{fontSize:12,lineHeight:15,color:color.muted,...regularFace(color)},
  list:{paddingHorizontal:14,paddingTop:10,paddingBottom:20},
  overlay: { flex:1,justifyContent:'flex-end',backgroundColor:color.scrim },
  sheet: {
    maxHeight: '85%',
    minHeight: '42%',
    padding: 18,
    gap: 12,
    backgroundColor: color.paper,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
});
