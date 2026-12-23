import { useEffect, useState } from 'react';
import { BackHandler, Linking, Platform } from 'react-native';
import type { AppState, Category, ProductRef } from '../../shared/model';
import { policyVersion } from '../../shared/policy';
import { questionIdFromAppLink, questionIdFromPath } from '../../shared/questionLinks';
import { useOpenNotification } from '../features/activity/DeviceNotifications';
import type { Page, SimplePage, Tab } from './routes';

export function useAppNavigation({state,busy,recovery,refresh,clearError}:{
  state:AppState|null|undefined; busy:boolean; recovery:string; refresh:()=>Promise<void>; clearError:()=>void;
}) {
  const [tab, setTab] = useState<Tab>('feed');
  const [pages, setPages] = useState<Page[]>([]);
  const page = pages.at(-1);
  const postId = page?.type === 'question' || page?.type === 'edit' ? page.id : undefined;
  const [pendingShare,setPendingShare] = useState(() =>
    Platform.OS==='web' && globalThis.location ? questionIdFromPath(globalThis.location.pathname) : undefined);
  const [searchSeed,setSearchSeed] = useState<{category?:Category; sub:string; version:number}>({sub:'',version:0});
  const [search, setSearch] = useState(false);
  useEffect(()=>{setTab('feed');setPages([]);setSearch(false);},[state?.me.id]);
  useEffect(()=>{if(recovery&&state?.me.account&&!state.me.onboardingPending){
    setTab('profile');setPages([{type:'settings'},{type:'accountSettings'}]);
  }},[recovery,state?.me.id,state?.me.account?.provider,state?.me.onboardingPending]);
  const activePost = state?.posts.find(post => post.id === postId);
  const sharedPage = page?.type==='question' && page.shared;
  useEffect(()=>{if(postId && state && !activePost && !sharedPage)setPages(list=>list.filter(p=>!('id' in p)||p.id!==postId));},[postId,state,activePost,sharedPage]);
  useEffect(() => {
    if (Platform.OS==='web') return;
    let active=true;
    let receivedLink=false;
    const read = (url: string | null | undefined) => {
      const id = url && questionIdFromAppLink(url);
      if (active && id) { receivedLink=true; setPendingShare(id); }
    };
    const subscription = Linking.addEventListener('url',event=>read(event.url));
    void Linking.getInitialURL().then(url=>{if(!receivedLink)read(url);}).catch(()=>{});
    return () => { active=false; subscription.remove(); };
  },[]);
  useEffect(() => {
    const canRead = Boolean(state?.me.account || state?.me.guestBrowseReady);
    if (!pendingShare || busy || !canRead || state?.me.onboardingPending || state?.me.terms?.version!==policyVersion) return;
    setTab('feed');
    setSearch(false);
    setPages([{type:'question',id:pendingShare,shared:true}]);
    setPendingShare(undefined);
    if (!state.posts.some(post=>post.id===pendingShare)) void refresh();
  },[pendingShare,state,busy,refresh]);
  function open(id: string, entryId?: string) {
    clearError();
    setPages(list => [...list,{type:'question',id,entryId}]);
  }

  useOpenNotification(state,id=>{
    clearError();
    setSearch(false);
    setTab('feed');
    setPages([{type:'question',id}]);
  },refresh);

  function openPage(type:SimplePage) {
    clearError();
    setPages(list=>[...list,{type}]);
  }
  const openShortlist=()=>openPage('shortlist');

  function browseCategory(category?:Category, sub = '') {
    clearError();
    setPages([]);
    if (tab === 'ask' || tab === 'profile') setTab('explore');
    setSearchSeed(s=>({category,sub,version:s.version+1}));
    setSearch(true);
  }

  function openProduct(item: ProductRef) {
    clearError();
    const { category, subcategory, product, brand } = item;
    setPages(list => [...list,{type:'product',item:{ category, subcategory, product, brand }}]);
  }

  function openMember(memberId:string) {
    const person=state?.people[memberId];
    if (!person || person.profileVisible===false) return;
    if (memberId===state?.me.id) { select('profile'); return; }
    clearError();
    setPages(list=>{
      const previous=list.findIndex(item=>item.type==='member' && item.memberId===memberId);
      return previous>=0 ? list.slice(0,previous+1) : [...list,{type:'member',memberId}];
    });
  }

  function back() {
    clearError();
    setPages(list => list.slice(0,-1));
  }

  function select(next: Tab) {
    clearError();
    setTab(next);
    setPages([]);
    setSearch(false);
  }

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page) { back(); return true; }
      if (search) { setSearch(false); return true; }
      if (tab !== 'feed') { setTab('feed'); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [page, search, tab]);

  function showUpdates() {
    clearError();
    setPages([{type:'updates'}]);
    void refresh();
  }

  function openCreated(id:string) {
    select('feed');
    setSearch(false);
    open(id);
  }

  function editQuestion(id:string) {
    setPages(list=>[...list,{type:'edit',id}]);
  }

  function removeQuestion(id:string) {
    setPages(list=>list.filter(item=>!('id' in item)||item.id!==id));
  }

  return {tab,pages,page,activePost,sharedPage,select,back,open,openPage,openShortlist,openProduct,openMember,
    search,searchSeed,browseCategory,closeSearch:()=>setSearch(false),showUpdates,openCreated,editQuestion,removeQuestion};
}
