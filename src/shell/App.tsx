import { msg, t, useDeviceLanguage } from '../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../design/theme';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bell, LogIn, Search, SquarePen, ThumbsUp, Trophy, WandSparkles, X } from 'lucide-react-native';
import { modelIndex } from '../../shared/products';
import { productKey } from '../../shared/model';
import { ProductNavigation, ProductPage } from '../features/products/ProductPages';
import { RecommendationWizard } from '../features/discovery/RecommendationWizard';
import { Shortlist } from '../features/products/BuyingTools';
import { policyVersion } from '../../shared/policy';
import { currentLanguage } from '../i18n/locale';
import { GuestDeletion, LegalLinks, Welcome } from '../features/account/Legal';
import { LanguageSettings } from '../features/account/LanguageSettings';
import { ThemeProvider } from '../design/theme';
import { FeedScreen } from '../features/feed/FeedScreen';
import { AccountPanel, RecoveryNotice } from '../features/account/Account';
import { OwnedProducts } from '../features/products/OwnedProducts';
import { Updates } from '../features/activity/Notifications';
import { CommunityHub, WeeklyAnswers } from '../features/activity/CommunityHub';
import { useConnection, type Perform } from '../services/connection';
import { MediaSession } from '../services/media';
import { QuestionForm } from '../features/questions/QuestionForm';
import { QuestionRow } from '../features/questions/QuestionSummary';
import { ProfileEditor } from '../features/profile/ProfileEditor';
import { Detail } from '../features/questions/QuestionDetail';
import { Explore, SearchFeed } from '../features/discovery/Discover';
import { Brand, Button, Empty, IconButton, Loading, MemberNavigation, Notice } from '../components/ui';
import { Sheet } from '../components/Sheet';
import { ToastProvider } from '../components/Toast';
import { SectionTabs } from '../components/SectionTabs';
import { MemberProfile } from '../features/profile/MemberProfile';
import { RefreshingScroll } from '../components/RefreshingScroll';
import { AppErrorBoundary, useDiagnostics } from '../services/Diagnostics';
import { SettingsScreen } from '../features/account/SettingsScreen';
import { tabs, titles } from './routes';
import { useAppNavigation } from './useAppNavigation';

function MobileApp() {
  useDeviceLanguage();
  const { color, layout, dark, modalAnimation } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width: viewportWidth } = useWindowDimensions();
  const desktopWeb = Platform.OS === 'web' && viewportWidth >= 640;
  const { welcome, state, error, busy, connect, perform, refresh, readFeed, checkUsername, fetchLinkPreview, fetchSearch, fetchRankings, fetchPost, fetchMember, fetchCollection, fetchProductDetail, clearError, recovery, mediaToken, draftOwner, dismissRecovery } = useConnection();
  useDiagnostics(state?.me);
  const {tab,pages,page,activePost,sharedPage,select,back,open,openPage,openShortlist,openProduct,openMember,
    search,searchSeed,browseCategory,closeSearch,showUpdates,openCreated,editQuestion,removeQuestion}=useAppNavigation({state,busy,recovery,refresh,clearError});
  const isGuestBrowse = Boolean(state && !state.me.account && state.me.guestBrowseReady);
  const canBrowse = Boolean(state && (state.me.account || state.me.guestBrowseReady));
  const [authModalOpen, setAuthModalOpen] = useState(false);
  useEffect(() => {
    if (state?.me.account) setAuthModalOpen(false);
  }, [state?.me.account]);
  const guardedPerform = useCallback<Perform>(
    action => {
      if (isGuestBrowse && action.type !== 'account' && action.type !== 'acceptTerms') {
        setAuthModalOpen(true);
        return Promise.resolve(null);
      }
      return perform(action);
    },
    [isGuestBrowse, perform],
  );
  const models = useMemo(
    () => (state ? modelIndex({ posts: state.posts, photos: state.photos }) : new Map()),
    [state?.posts, state?.photos],
  );
  const productNavValue = useMemo(
    () => ({ open: openProduct, browseCategory, openShortlist, models }),
    [openProduct, browseCategory, openShortlist, models],
  );
  const [askMounted, setAskMounted] = useState(false);
  useEffect(() => {
    if (tab === 'ask' && !isGuestBrowse) setAskMounted(true);
  }, [tab, isGuestBrowse]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    let tag = document.getElementById('alinir-web-polish') as HTMLStyleElement | null;
    if (!tag) {
      tag = document.createElement('style');
      tag.id = 'alinir-web-polish';
      document.head.appendChild(tag);
    }
    const thumb = dark ? 'rgba(244, 245, 246, 0.22)' : 'rgba(20, 21, 21, 0.18)';
    const thumbHover = dark ? 'rgba(244, 245, 246, 0.38)' : 'rgba(20, 21, 21, 0.32)';
    tag.textContent = `
      * { scrollbar-width: thin; scrollbar-color: ${thumb} transparent; }
      ::-webkit-scrollbar { width: 7px; height: 7px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb { background: ${thumb}; border-radius: 999px; }
      ::-webkit-scrollbar-thumb:hover { background: ${thumbHover}; }
      body { background-color: ${color.bg}; }
    `;
  }, [color.bg, dark]);
  const wizardScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const askScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const editScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [wizardSeed,setWizardSeed] = useState({query:'',version:0});
  const [formVersion, setFormVersion] = useState(0);
  const [offlineDraft,setOfflineDraft]=useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [discoverTab, setDiscoverTab] = useState<'products' | 'wizard' | 'answers'>('products');
  const [loadingPostId, setLoadingPostId] = useState<string>();
  const [loadingCollection, setLoadingCollection] = useState(false);
  const motion=useRef(new Animated.Value(1)).current;
  const slideX=useRef(new Animated.Value(0)).current;
  const prevDepth=useRef(0);
  useEffect(()=>{
    if(offlineDraft&&state?.me.account) {select('ask');setOfflineDraft(false);}
    if(welcome)setOfflineDraft(false);
  },[offlineDraft,state?.me.account,welcome]);

  // On-demand server hydration for deep-linked posts, member profiles, and product pages.
  useEffect(() => {
    if (!canBrowse || !page) return;
    const controller = new AbortController();
    if (page.type === 'question' && !state?.posts.some(p => p.id === page.id)) {
      setLoadingPostId(page.id);
      void fetchPost(page.id, controller.signal)
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoadingPostId(cur => (cur === page.id ? undefined : cur));
        });
    } else if (page.type === 'member') {
      void fetchMember(page.memberId, controller.signal).catch(() => {});
    } else if (page.type === 'product') {
      void fetchProductDetail(productKey(page.item), controller.signal).catch(() => {});
    } else if (state?.me.account && (page.type === 'myQuestions' || page.type === 'savedQuestions')) {
      setLoadingCollection(true);
      void fetchCollection(page.type === 'myQuestions' ? 'authored' : 'saved', controller.signal)
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoadingCollection(false);
        });
    }
    return () => controller.abort();
  }, [page, canBrowse, state?.me.account, fetchPost, fetchMember, fetchCollection, fetchProductDetail]);
  useEffect(()=>{
    const depth = pages.length;
    const delta = depth - prevDepth.current;
    prevDepth.current = depth;
    if(modalAnimation==='none'){
      motion.setValue(1);
      slideX.setValue(0);
      return;
    }
    const native = Platform.OS !== 'web';
    motion.setValue(delta !== 0 ? 0.35 : 0.45);
    slideX.setValue(delta > 0 ? 22 : delta < 0 ? -14 : 0);
    const animation = Animated.parallel([
      Animated.timing(motion, { toValue: 1, duration: delta !== 0 ? 185 : 140, useNativeDriver: native }),
      Animated.spring(slideX, { toValue: 0, friction: 11, tension: 150, useNativeDriver: native }),
    ]);
    animation.start();
    return ()=>animation.stop();
  },[tab,pages.length,page?.type,search,modalAnimation,motion,slideX,state?.me.onboardingPending,state?.me.account?.provider]);

  async function requestRefresh() {
    if(refreshing) return;
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  }
  const refreshProps={refreshing,onRefresh:()=>void requestRefresh()};

  const profilePosts=page?.type==='myQuestions'?state?.posts.filter(post=>post.authorId===state.me.id) :
    page?.type==='savedQuestions'&&state ? state.me.saved.flatMap(id=>{
      const post=state.posts.find(item=>item.id===id);
      return post?[post]:[];
    }) : undefined;
  const unread = (state?.me.notices?.filter(notice=>!notice.read).length ?? 0)
    + (state?.me.reportHistory?.filter(report=>!report.read).length ?? 0);
  return <MediaSession.Provider value={canBrowse ? mediaToken : ''}><ProductNavigation.Provider value={productNavValue}><MemberNavigation.Provider value={openMember}><SafeAreaView style={styles.safe}>
    <StatusBar style={dark ? 'light' : 'dark'} />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.frame, desktopWeb && styles.desktopFrame]}>
      {(!state && welcome || state && state.me.terms?.version!==policyVersion) ? <ScrollView contentContainerStyle={[styles.content,styles.authContent]} keyboardShouldPersistTaps="handled"><View style={styles.authHero}><Brand large/></View>
        {!!error && <Notice message={error}/>}<Welcome busy={busy} accept={()=>state?void perform({type:'acceptTerms',version:policyVersion,language:currentLanguage()}):void connect(true)}/><LanguageSettings/>
        </ScrollView> : !state&&draftOwner&&offlineDraft ? <>
          <View style={styles.header}><Brand/></View>
          <ScrollView ref={askScroll} style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <QuestionForm key={'offline-'+draftOwner} owner={draftOwner} busy={busy} perform={perform} onCreated={open}
              onStep={()=>askScroll.current?.scrollTo({y:0,animated:false})} reconnect={()=>void connect()}/>
          </ScrollView>
        </> : !state ? <View style={styles.load}>
        <Brand large />
        {error ? <>
          <Notice message={error} />
          <Button title={t("Tekrar dene")} onPress={() => void connect()} disabled={busy} />
          {draftOwner&&<Button kind="secondary" title={t('Taslağı aç')} icon={SquarePen} onPress={()=>setOfflineDraft(true)}/>}
        </> : <Loading />}
      </View> : !canBrowse ? (
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.content,styles.authContent]} keyboardShouldPersistTaps="handled">
          <View style={styles.authHero}><Brand large/></View>
          {!!error && <Notice message={error} dismiss={clearError} />}
          <AccountPanel key={state.me.id} recovery={recovery} dismissRecovery={dismissRecovery} me={state.me} busy={busy} perform={perform} checkUsername={checkUsername} />
          <LanguageSettings/>
          <LegalLinks />
          <GuestDeletion key={'guest-deletion-'+state.me.id} perform={perform} busy={busy} />
        </ScrollView>
      ) : state.me.onboardingPending ? <View style={[styles.content,styles.onboarding]}>
        <Brand/>
        {!!error && <Notice message={error} dismiss={clearError}/>}
        {recovery && <RecoveryNotice recovery={recovery} dismissRecovery={dismissRecovery}/>}
        <ProfileEditor key={state.me.id} intro me={state.me} busy={busy} perform={perform} checkUsername={checkUsername}/>
      </View> : <>
        <View style={styles.header}>
          {page ? <View style={[layout.row,layout.flex]}>
            <IconButton compact label={t("Geri dön")} icon={ArrowLeft} onPress={back} />
            <Text style={[layout.heading,layout.flex]} accessibilityRole="header">{t(titles[page.type])}</Text>
          </View> : <>
            <Brand />
            <View style={styles.headerActions}>
              {isGuestBrowse ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('Giriş yap')}
                  onPress={() => setAuthModalOpen(true)}
                  style={({ pressed }) => [styles.guestLoginPill, pressed && { opacity: 0.72 }]}
                >
                  <LogIn size={14} color={color.actionInk} strokeWidth={2.2} />
                  <Text style={styles.guestLoginText}>{t('Giriş yap')}</Text>
                </Pressable>
              ) : (
                <View>
                  <IconButton compact label={unread ? msg('Bildirimler, {0} okunmamış',unread) : t('Bildirimler')}
                    icon={Bell} onPress={showUpdates}/>
                  {!!unread && <View pointerEvents="none" style={styles.unread}/>}
                </View>
              )}
              <IconButton compact label={search ? t('Aramayı kapat') : t('Ara')} icon={search ? X : Search}
                onPress={() => {
                  if (search) { closeSearch(); return; }
                  browseCategory();
                }} />
            </View>
          </>}
        </View>
        {!!error && <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
          <Notice message={error} dismiss={clearError} />
        </View>}
        <Animated.View style={[layout.flex,{opacity:motion,transform:[{translateX:slideX}]}]}>
        <View style={[layout.flex, (tab !== 'feed' || page || search) && styles.hidden]}>
          <FeedScreen key={state.me.id} state={state} busy={busy} perform={guardedPerform} error={error} onOpen={open}
            onAsk={()=>isGuestBrowse ? setAuthModalOpen(true) : select('ask')}
            visible={tab === 'feed' && !page && !search} onHelp={()=>openPage('community')}
            readFeed={readFeed} refreshing={refreshing} onRefresh={requestRefresh}
            onProfile={() => isGuestBrowse ? setAuthModalOpen(true) : openPage('profileEdit')} />
        </View>
        {/* On Android, RefreshControl wraps the scroll view and owns its flex space. */}
        <View style={[layout.flex, (page || !search) && styles.hidden]}>
          <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" {...refreshProps}>
            {search && <SearchFeed key={searchSeed.version} initialCategory={searchSeed.category} initialSub={searchSeed.sub} onWizard={query=>{setWizardSeed(s=>({query,version:s.version+1})); setDiscoverTab('wizard'); select('explore');}} state={state} onOpen={open} perform={guardedPerform} busy={busy} fetchSearch={fetchSearch} />}
          </RefreshingScroll>
        </View>
        {tab === 'explore' && !page && !search && <View style={layout.flex}>
          <RefreshingScroll ref={wizardScroll} style={styles.scroll} contentContainerStyle={styles.content} {...refreshProps} keyboardShouldPersistTaps="handled">
            <Pressable
              accessibilityRole="search"
              accessibilityLabel={t('Ürün, marka veya soru ara')}
              onPress={() => browseCategory()}
              style={({ pressed }) => [styles.exploreSearchBar, pressed && { opacity: 0.72 }]}
            >
              <Search size={17} color={color.muted} strokeWidth={2} />
              <Text numberOfLines={1} style={[layout.body, { color: color.muted, flex: 1 }]}>
                {t('Ürün, marka veya soru ara...')}
              </Text>
            </Pressable>
            <SectionTabs label={t('Keşfet')} value={discoverTab} onChange={setDiscoverTab} items={[
              {value:'products',label:t('Sıralama'),icon:Trophy},
              {value:'wizard',label:t('Bütçeme göre'),icon:WandSparkles},
              {value:'answers',label:t('Haftanın yanıtları'),icon:ThumbsUp},
            ]}/>
            {discoverTab === 'products' && <Explore state={state} onOpen={open} fetchRankings={fetchRankings}/>}
            {discoverTab === 'wizard' && <RecommendationWizard me={state.me} busy={busy} perform={guardedPerform} fetchSearch={fetchSearch} key={state.me.id+'-'+wizardSeed.version} initialQuery={wizardSeed.query} onStep={()=>requestAnimationFrame(()=>wizardScroll.current?.scrollTo({y:0,animated:false}))} count={state.me.shortlist?.length ?? 0}/>}
            {discoverTab === 'answers' && <WeeklyAnswers standalone state={state} onOpen={open} fetchRankings={fetchRankings}/>}
          </RefreshingScroll>
        </View>}
        {isGuestBrowse && (tab === 'ask' || tab === 'profile') && !page && !search && (
          <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, styles.authContent]} keyboardShouldPersistTaps="handled">
            <Text style={layout.muted}>
              {t(tab === 'ask' ? 'Soru sormak ve topluluktan fikir almak için giriş yap veya hesap aç.' : 'Profilini, rozetlerini ve takiplerini görmek için giriş yap veya hesap aç.')}
            </Text>
            <AccountPanel key={'tab-auth-' + state.me.id} recovery={recovery} dismissRecovery={dismissRecovery} me={state.me} busy={busy} perform={perform} checkUsername={checkUsername} />
            <LanguageSettings />
            <LegalLinks />
            <GuestDeletion key={'guest-deletion-' + state.me.id} perform={perform} busy={busy} />
          </ScrollView>
        )}
        {!isGuestBrowse && askMounted && <ScrollView ref={askScroll} style={[styles.scroll, (tab !== 'ask' || page || search) && styles.hidden]}
          key={`ask-${state.me.id}-${formVersion}`} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <QuestionForm perform={guardedPerform} busy={busy} owner={state.me.id} models={tab==='ask'&&!page ? models : undefined}
            fetchLinkPreview={fetchLinkPreview}
            onStep={()=>askScroll.current?.scrollTo({y:0,animated:false})} onCreated={id => {
            setFormVersion(current => current + 1);
            openCreated(id);
          }} />
        </ScrollView>}
        {!isGuestBrowse && tab === 'profile' && !page && !search && <View style={layout.flex}><RefreshingScroll style={styles.scroll}
          contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} {...refreshProps}>
          <MemberProfile memberId={state.me.id} state={state} busy={busy} perform={guardedPerform} onOpen={open}
            personal={{edit:()=>openPage('profileEdit'),settings:()=>openPage('settings'),questions:()=>openPage('myQuestions'),saved:()=>openPage('savedQuestions')}}/>
        </RefreshingScroll></View>}
        {activePost && page?.type==='question' && <Detail key={state.me.id+'-'+activePost.id}
          state={state} post={activePost} perform={guardedPerform} busy={busy} featuredEntry={page.entryId} {...refreshProps}
          onEdit={()=>editQuestion(activePost.id)}
          onDeleted={()=>removeQuestion(activePost.id)}
          onProfile={()=>isGuestBrowse ? setAuthModalOpen(true) : openPage('profileEdit')}/>}
        {sharedPage && !activePost && <View style={styles.content}>
          {page?.type === 'question' && loadingPostId === page.id ? (
            <Loading />
          ) : (
            <>
              <Text style={layout.body}>{t('Paylaşılan soru bu hesapla görüntülenemiyor.')}</Text>
              <Button kind="secondary" title={t('Tekrar dene')} disabled={refreshing} onPress={()=>void requestRefresh()}/>
            </>
          )}
        </View>}
        {activePost && page?.type==='edit' && <ScrollView ref={editScroll} key={'edit-'+activePost.id} style={styles.scroll}
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <QuestionForm existing={activePost} models={models} busy={busy} perform={guardedPerform} onStep={()=>editScroll.current?.scrollTo({y:0,animated:false})} onCreated={back}/>
        </ScrollView>}
        {page?.type === 'product' && <RefreshingScroll key={productKey(page.item)} style={styles.scroll} contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled" {...refreshProps}>
          <ProductPage item={page.item} state={state} perform={guardedPerform} busy={busy} onQuestion={open} />
        </RefreshingScroll>}
        {pages.flatMap(item=>item.type==='member' ? [<View key={item.memberId} style={[layout.flex,item!==page&&styles.hidden]}>
          <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} {...refreshProps}>
            <MemberProfile memberId={item.memberId} state={state} onOpen={open} perform={guardedPerform} busy={busy}/>
          </RefreshingScroll>
        </View>] : [])}
        {page?.type === 'shortlist' && <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} {...refreshProps}><Shortlist state={state} busy={busy} perform={guardedPerform}/></RefreshingScroll>}
        {pages.some(item=>item.type==='community') && <View style={[layout.flex,page?.type!=='community'&&styles.hidden]}>
          <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" {...refreshProps}>
            <CommunityHub state={state} busy={busy} perform={guardedPerform} onOpen={open}
              onOwned={()=>isGuestBrowse ? setAuthModalOpen(true) : openPage('owned')}/>
          </RefreshingScroll>
        </View>}
        {page?.type === 'owned' && <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" {...refreshProps}>
          <OwnedProducts standalone state={state} busy={busy} perform={guardedPerform} onOpen={open}/>
        </RefreshingScroll>}
        {page?.type==='profileEdit'&&<View style={[layout.flex,styles.content]}>
          <ProfileEditor me={state.me} busy={busy} perform={perform} checkUsername={checkUsername} onSaved={back}/>
        </View>}
        {profilePosts&&<RefreshingScroll key={page?.type} style={styles.scroll} contentContainerStyle={styles.content} {...refreshProps}>
          {!profilePosts.length&&(loadingCollection ? <Loading /> : <Empty message={t(page?.type==='myQuestions'?'Henüz bir soru paylaşmadın.':'Henüz kaydettiğin soru yok.')}/>)}
          {profilePosts.map(post=><QuestionRow key={post.id} post={post} onOpen={open}/>)}
        </RefreshingScroll>}
        <SettingsScreen route={page?.type} state={state} busy={busy} perform={perform} checkUsername={checkUsername} recovery={recovery} dismissRecovery={dismissRecovery}
          contentStyle={styles.content} {...refreshProps} openPage={openPage} open={open} openShortlist={openShortlist}/>
        {page?.type === 'updates' && <RefreshingScroll style={styles.scroll} contentContainerStyle={styles.content} {...refreshProps}>
          <Updates state={state} perform={perform} busy={busy} onOpen={open} onFollowed={()=>openPage('followed')} onReports={()=>openPage('reports')}/>
        </RefreshingScroll>}
        </Animated.View>
        {authModalOpen && isGuestBrowse && (
          <Sheet title={t('Devam etmek için giriş yap')} close={() => setAuthModalOpen(false)}>
            {!!error && <Notice message={error} dismiss={clearError} />}
            <AccountPanel key={'sheet-auth-' + state.me.id} recovery={recovery} dismissRecovery={dismissRecovery} me={state.me} busy={busy} perform={perform} checkUsername={checkUsername} />
            <LegalLinks compact />
          </Sheet>
        )}
        <View style={styles.nav}>
          {tabs.map(({ key, label, icon: Icon }) => {
            const active = key === tab;
            const isAsk = key === 'ask';
            return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={t(label)}
              accessibilityState={{ selected: active }} onPress={() => select(key)}
              style={({ pressed }) => [styles.tab, pressed && { opacity: 0.64 }]}>
              <View
                style={[
                  styles.tabIcon,
                  active && (isAsk ? { backgroundColor: color.action } : styles.activeTab),
                  !active && isAsk && { borderWidth: 1, borderColor: color.lineStrong, backgroundColor: color.elevated },
                ]}
              >
                <Icon
                  size={19}
                  color={active ? (isAsk ? color.actionInk : color.primary) : isAsk ? color.primary : color.muted}
                  strokeWidth={active ? 2.35 : 1.9}
                />
              </View>
              <Text style={[styles.tabLabel, active && { color: color.primary }]}>{t(label)}</Text>
            </Pressable>;
          })}
        </View>
      </>}
    </KeyboardAvoidingView>
  </SafeAreaView></MemberNavigation.Provider></ProductNavigation.Provider></MediaSession.Provider>;
}

export default function App() {
  return <GestureHandlerRootView style={{flex:1}}><SafeAreaProvider><ThemeProvider><ToastProvider><AppErrorBoundary><MobileApp /></AppErrorBoundary></ToastProvider></ThemeProvider></SafeAreaProvider></GestureHandlerRootView>;
}

const makeStyles = (color: Palette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.bg },
  frame: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: color.bg },
  desktopFrame: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: color.line },
  header: { flexDirection:'row',minHeight:58,alignItems:'center',justifyContent:'space-between',paddingHorizontal:16,gap:10,backgroundColor:color.paper },
  headerActions:{flexDirection:'row',alignItems:'center',gap:6},
  guestLoginPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    minHeight: 34,
    borderRadius: 999,
    backgroundColor: color.action,
  },
  guestLoginText: {
    color: color.actionInk,
    fontSize: 13,
    lineHeight: 17,
    ...strongFace(color),
  },
  scroll: { flex: 1 },
  hidden: { display: 'none' },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24, gap: 14 },
  authContent: { paddingHorizontal:22,paddingTop:22,gap:16 },
  authHero: { backgroundColor:color.tint,borderRadius:16,paddingHorizontal:17,paddingVertical:19,alignItems:'flex-start' },
  onboarding: { flex:1,minHeight:0 },
  load: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 20 },
  nav: { flexDirection: 'row', backgroundColor: color.paper, borderTopColor: color.line, borderTopWidth: 1, minHeight: 66, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 52 },
  tabIcon: { width: 42, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  activeTab: { backgroundColor: color.primarySoft },
  unread: { position: 'absolute', right: 6, top: 2, width: 9, height: 9, borderRadius: 5, backgroundColor: color.primary, borderWidth: 1, borderColor: color.paper },
  exploreSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: color.elevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  tabLabel: { color:color.muted,...strongFace(color),fontSize:11,lineHeight:17,includeFontPadding:true,textAlign:'center' },
});
