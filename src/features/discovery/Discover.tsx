import { displayName, t, msg, parseBudget, parsePrice, priceLabel, relativeTime, scoreLabel } from '../../i18n/locale';
import { scoreColors, strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { categorySuggestions, searchQuestions } from '../../../shared/search';
import { Poll } from '../questions/Polls';
import { CatalogPicker, PickerRow } from './CatalogPicker';
import { ModelResult, ProductNavigation } from '../products/ProductPages';
import { FollowSearch } from './SearchFollows';
import { filteredModels, featureChoices, sortOptions, inCategory, type ModelOrder } from '../../../shared/recommendations';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ArrowLeftRight, Bookmark, ChevronRight, CircleCheck,
  Image as ImageIcon, MessageCircle, Scale, Search, SlidersHorizontal, Trophy,
} from 'lucide-react-native';
import { participation, criteria, normalize, photoPaths, productKey, productTitle, rankProducts, validPrice, voteTotals } from '../../../shared/model';
import type { AppState, Category, Post, SearchFilters } from '../../../shared/model';
import type { FetchRankings, FetchSearch, Perform } from '../../services/connection';
import {
  Avatar,
  Button,
  CategoryIcon,
  Chip,
  Empty,
  Field,
  IconButton,
  Loading,
  Notice,
  PostTypeBadge,
  ProductImage,
  ProfileName,
  SectionTitle,
  SegmentedControl,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsSectionLabel,
} from '../../components/ui';

type DiscoveryProps = { state: AppState; onOpen: (id: string) => void };

function FeedCard({ post, state, onOpen, perform, busy }: {
  post: Post; state: AppState; onOpen: (id: string) => void; perform: Perform; busy: boolean;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const person = state.people[post.authorId] ?? { name: 'Yeni üye', helpful: 0 };
  const saved = state.me.saved.includes(post.id);
  const votes = voteTotals(post);
  const hasMedia = photoPaths(post).length > 0 || !!post.artwork;
  return <View style={layout.panel}>
    <View style={layout.between}>
      <View style={[layout.row,layout.flex]}>
        <Avatar name={displayName(person.name)} image={person.avatar} />
        <View style={layout.flex}>
          <ProfileName person={person} name={displayName(person.name)} memberId={post.authorId}/>
          <Text style={layout.small}>{relativeTime(post.createdAt)}</Text>
        </View>
      </View>
      <IconButton tone="gold" filled label={saved ? t('Kaydı kaldır') : t('Soruyu kaydet')} icon={Bookmark} active={saved} disabled={busy}
        onPress={() => void perform({ type: 'save', postId: post.id })} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={post.question} onPress={() => onOpen(post.id)}
      style={({ pressed }) => [hasMedia ? styles.productRow : styles.textProduct, pressed && { opacity: 0.64 }]}>
      {hasMedia && <ProductImage product={post} />}
      <View style={[layout.flex, { gap: 4 }]}>
        <View style={[layout.between, { flexWrap: 'wrap', gap: 5 }]}>
          <View style={[layout.row, { flexShrink: 1 }]}>
            <CategoryIcon category={post.category} sub={post.subcategory}/>
            <Text numberOfLines={1} style={[layout.small, { flexShrink: 1 }]}>{t(post.subcategory)}</Text>
          </View>
          <PostTypeBadge comparison={!!post.contender} />
        </View>
        <Text style={styles.cardTitle} numberOfLines={3}>{post.question}</Text>
        <View style={[layout.between, { flexWrap: 'wrap', gap: 6 }]}>
          <Text numberOfLines={1} style={[layout.small, { flexShrink: 1 }]}>
            {post.contender ? productTitle(post) + ' / ' + productTitle(post.contender) : productTitle(post)}
          </Text>
          <Text style={[layout.body, layout.green]}>
            {post.contender ? priceLabel(post.price) + ' / ' + priceLabel(post.contender.price) : priceLabel(post.price)}
          </Text>
        </View>
      </View>
    </Pressable>
    <Poll post={post} state={state} perform={perform} busy={busy} />
    <Pressable accessibilityRole="button" accessibilityLabel={msg("{0} yanıtı gör", post.entries.length)}
      style={styles.cardFooter} onPress={() => onOpen(post.id)}>
      <View style={layout.row}>
        <MessageCircle color={color.muted} size={15} />
        <Text style={layout.small}>{post.entries.length}{t(" yanıt")}</Text>
        <Text style={layout.small}>·</Text>
        <Text style={layout.small}>{post.contender ? participation(post) + t(' tercih') : votes.total ? msg("%{0} Al · {1} oy", votes.percent, votes.total) : t('İlk oyu bekliyor')}</Text>
        {post.decision && <CircleCheck size={15} color={color.primary} accessibilityLabel={t("Karar paylaşıldı")} />}
      </View>
      <ChevronRight color={color.primary} size={18} />
    </Pressable>
  </View>;
}

const questionOrders=['En yeni','En çok oy','En çok yorum','Fiyat artan','Fiyat azalan'] as const;
function questionSort(a:Post,b:Post,order:typeof questionOrders[number]) {
  switch(order){
    case 'En çok oy':return participation(b)-participation(a)||b.createdAt-a.createdAt;
    case 'En çok yorum':return b.entries.length-a.entries.length||b.createdAt-a.createdAt;
    case 'Fiyat artan':return a.price-b.price||b.createdAt-a.createdAt;
    case 'Fiyat azalan':return b.price-a.price||b.createdAt-a.createdAt;
    default:return b.createdAt-a.createdAt;
  }
}

export function SearchFeed({ state, onOpen, perform, busy, onWizard, initialCategory, initialSub, fetchSearch }: DiscoveryProps & {
  initialCategory?: Category; initialSub: string;
  perform: Perform; busy: boolean; onWizard:(query:string)=>void; fetchSearch?: FetchSearch;
}) {
  const { layout, color } = useTheme();
  const { models } = useContext(ProductNavigation);
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState<Category | undefined>(initialCategory);
  const [sub,setSub] = useState(initialSub);
  const [brand,setBrand] = useState('');
  const [floor,setFloor] = useState('');
  const [ceiling,setCeiling] = useState('');
  const [minScore,setMinScore] = useState<number>();
  const [minRatings,setMinRatings]=useState<number>();
  const [withPhotos,setWithPhotos]=useState(false);
  const [postKind,setPostKind]=useState<'all'|'poll'|'comparison'>('all');
  const [features,setFeatures] = useState<string[]>([]);
  const [order,setOrder] = useState<ModelOrder>('Önerilen');
  const [panel,setPanel] = useState<'filter'|'sort'>();
  const [shown,setShown] = useState(4);
  const [searching,setSearching] = useState(false);
  const [questionOrder,setQuestionOrder] = useState<typeof questionOrders[number]>('En yeni');
  const parsed = parseBudget(query);
  const minPrice = floor.trim() ? parsePrice(floor) : undefined;
  const maxPrice = ceiling.trim() ? parsePrice(ceiling) : undefined;
  const budget = parsed && maxPrice !== undefined ? Math.min(parsed.max,maxPrice) : parsed?.max ?? maxPrice;
  const invalid = (minPrice !== undefined && minPrice !== 0 && !validPrice(minPrice))
    || (budget !== undefined && !validPrice(budget)) || (minPrice !== undefined && budget !== undefined && minPrice>budget);
  const base = useMemo<SearchFilters>(()=>({ category,sub,keywords:parsed ? '' : query.trim(),request:parsed?.term }),
    [category,sub,query,parsed?.term]);
  const filters = useMemo<SearchFilters>(()=>({...base,brand:brand.trim(),features,minScore,minRatings,withPhotos,minPrice:minPrice || undefined,budget}),
    [base,brand,features,minScore,minRatings,withPhotos,minPrice,budget]);
  const eligible = useMemo(()=>filteredModels(models.values(),base),[models,base]);
  const brands = useMemo(()=>[...new Set(eligible.map(p=>p.item.brand).filter((b):b is string=>!!b))].sort((a,b)=>a.localeCompare(b,'tr')),[eligible]);
  const choices = useMemo(()=>featureChoices(eligible),[eligible]);
  const results = useMemo(()=>invalid ? [] : filteredModels(models.values(),filters,order),[models,filters,order,invalid]);
  const modelExtras = Number(!!brand.trim())+Number(!!floor.trim())+Number(!!ceiling.trim())+Number(!!minScore)+Number(!!minRatings)+Number(withPhotos)+features.length;
  const extras = modelExtras + Number(postKind !== 'all');
  const suggestions = useMemo(()=>categorySuggestions(query),[query]);
  const featuresKey = features.join('\0');
  useEffect(() => {
    if (!fetchSearch || invalid) return;
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void fetchSearch(
        {
          q: query.trim() || undefined,
          category,
          sub: sub || undefined,
          brand: brand.trim() || undefined,
          minPrice: minPrice || undefined,
          budget,
          minScore,
          minRatings,
          withPhotos: withPhotos || undefined,
          features: features.length ? features : undefined,
          kind: postKind === 'all' ? undefined : postKind,
          order,
          questionOrder,
          limit: 40,
        },
        controller.signal,
      )
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchSearch, invalid, query, category, sub, brand, minPrice, budget, minScore, minRatings, withPhotos, featuresKey, postKind, order, questionOrder]);
  const posts = useMemo(()=>{
    if(invalid) return [];
    const kindMatch = (p: Post) => postKind === 'all' || (postKind === 'comparison' ? !!p.contender : !p.contender);
    const found = searchQuestions(state.posts,parsed?.term ?? query,category,sub);
    if (!modelExtras && !parsed) return found.filter(kindMatch).sort((a,b)=>questionSort(a,b,questionOrder));
    const related = new Set(results.flatMap(p=>p.posts.map(q=>q.id)));
    return state.posts.filter(p=>kindMatch(p)&&related.has(p.id)&&(!withPhotos||photoPaths(p).length>0||photoPaths(p.contender).length>0))
      .sort((a,b)=>questionSort(a,b,questionOrder));
  },[query,parsed?.term,category,sub,state.posts,modelExtras,postKind,invalid,results,withPhotos,questionOrder]);
  function select(c?:Category,s='') {
    setCategory(c); setSub(s); setFeatures([]); setBrand(''); setShown(4);
  }
  function reset() {
    setBrand('');setFloor('');setCeiling('');setMinScore(undefined);setMinRatings(undefined);setWithPhotos(false);setPostKind('all');setFeatures([]);setShown(4);
  }
  return <>
    <Field icon={Search} label={t('Ürün veya soru ara')} placeholder={t('Örn. kulaklık, bot, kahve makinesi')} value={query}
      onChangeText={v=>{setQuery(v);select();}} autoFocus={!initialCategory} returnKeyType="search" maxLength={300}/>
    <View style={layout.wrap}>
      <Chip label={t('Filtrele')+(extras ? ' ('+extras+')' : '')} active={panel==='filter'} onPress={()=>setPanel(panel==='filter'?undefined:'filter')}><SlidersHorizontal size={15} color={panel==='filter'?color.selectionInk:color.muted}/></Chip>
      <Chip label={t('Sırala · ')+t(order)} active={panel==='sort'} onPress={()=>setPanel(panel==='sort'?undefined:'sort')}/>
    </View>
    {panel==='sort' && <View style={layout.panel}><Text style={layout.heading}>{t('Ürün sıralaması')}</Text><View style={layout.wrap}>
      {sortOptions.map(o=><Chip compact key={o} label={t(o)} active={order===o} onPress={()=>{setOrder(o);setShown(4);}}/>)}
      </View><Text style={layout.heading}>{t('Soru sıralaması')}</Text><View style={layout.wrap}>
      {questionOrders.map(o=><Chip compact key={o} label={t(o)} active={questionOrder===o} onPress={()=>setQuestionOrder(o)}/>)}</View>
      <Button title={t('Uygula')} onPress={()=>setPanel(undefined)}/></View>}
    {panel==='filter' && <View style={layout.panel}>
      <View style={layout.between}><Text style={layout.heading}>{t("Ürün filtreleri")}</Text>{extras>0 && <Chip compact label={t("Filtreleri temizle")} onPress={reset}/>}</View>
      <Text style={layout.heading}>{t("İlan türü")}</Text>
      <View style={layout.wrap}>
        {([
          ['all', 'Tümü'],
          ['poll', 'Al / Alma'],
          ['comparison', 'Karşılaştırma'],
        ] as const).map(([value, label]) => (
          <Chip key={value} compact label={t(label)} active={postKind === value} onPress={() => setPostKind(value)}>
            {value === 'poll' ? (
              <Scale size={13} color={postKind === value ? color.selectionInk : color.buy} />
            ) : value === 'comparison' ? (
              <ArrowLeftRight size={13} color={postKind === value ? color.selectionInk : color.second} />
            ) : undefined}
          </Chip>
        ))}
      </View>
      <View style={layout.row}><View style={layout.flex}><Field label={t("En düşük fiyat (TL)")} value={floor} onChangeText={setFloor} keyboardType="decimal-pad" maxLength={15}/></View>
        <View style={layout.flex}><Field label={t("En yüksek fiyat (TL)")} value={ceiling} onChangeText={setCeiling} keyboardType="decimal-pad" maxLength={15}/></View></View>
      <Field label={t("Marka")} placeholder={t("Marka adı")} value={brand} onChangeText={setBrand} maxLength={80}/>
      {!!brands.length && <View style={layout.wrap}>{brands.filter(b=>normalize(b).includes(normalize(brand))).slice(0,12).map(b=>
        <Chip key={b} compact label={b} active={normalize(b)===normalize(brand)} onPress={()=>setBrand(brand===b?'':b)}/>)}</View>}
      <Text style={layout.heading}>{t("En az ürün puanı")}</Text><View style={layout.wrap}>{[7,8,9].map(n=>
        <Chip key={n} compact active={minScore===n} label={n+t('/10 ve üzeri')} onPress={()=>setMinScore(minScore===n?undefined:n)}/>)}</View>
      <View style={layout.wrap}><Chip compact label={t('Fotoğraflı')} active={withPhotos} onPress={()=>setWithPhotos(!withPhotos)}>
        <ImageIcon size={15} color={withPhotos?color.selectionInk:color.primary}/></Chip>
        {[3,5,10].map(count=><Chip key={count} compact label={msg('{0}+ değerlendirme',count)} active={minRatings===count}
          onPress={()=>setMinRatings(minRatings===count?undefined:count)}/>)}</View>
      {!!choices.length && <><Text style={layout.heading}>{t("Özellikler")}</Text><View style={layout.wrap}>{choices.map(f=>
        <Chip compact key={f} label={f} active={features.includes(f)} onPress={()=>setFeatures(old=>old.includes(f)?old.filter(v=>v!==f):[...old,f])}/>)}</View></>}
      <Button title={invalid ? t('Fiyat aralığını kontrol et') : t('Sonuçları göster (')+results.length+')'} disabled={invalid} onPress={()=>setPanel(undefined)}/>
    </View>}
    <CatalogPicker filter category={category} sub={sub} onSelect={select}/>
    {invalid && <Notice message={t("Geçerli bir fiyat aralığı gir. En düşük tutar üst sınırı aşamaz.")}/>}
    {parsed && <Chip label={t("Öneri sihirbazında aç")} onPress={()=>onWizard(query)}/>}
    {!!suggestions.length && !category && <View style={[layout.panel,{gap:4}]}>
      <Text style={layout.heading}>{t("Kategori önerileri")}</Text>
      {suggestions.map(item=><PickerRow key={item.label} icon={<CategoryIcon category={item.category} sub={item.sub}/>}
        label={item.label.split(' › ').map(t).join(' › ')} onPress={()=>select(item.category,item.sub)}/>)}
    </View>}
    {!invalid && <FollowSearch filters={filters} me={state.me} busy={busy} perform={perform}/>}
    <View style={layout.stack}><Text accessibilityRole="header" style={layout.section}>{t("Uygun ürünler (")}{results.length})</Text>
      {results.slice(0,shown).map(p=><ModelResult key={p.key} page={p} features={features.length ? p.specs.join(' · ') : undefined}/>)}
      {results.length>shown && <Chip label={t("Daha fazla model")} onPress={()=>setShown(shown+8)}/>}
      {!invalid && !results.length && (searching ? <Loading /> : <Empty message={t("Filtrelerine uygun ürün bulunamadı.")}/>)}
    </View>
    <SectionTitle icon={MessageCircle}>{query.trim()?t('Sorulmuş sorular'):t('Sorular')} · {posts.length}</SectionTitle>
    <View style={layout.wrap}>
      {([
        ['all', 'Tümü'],
        ['poll', 'Al / Alma'],
        ['comparison', 'Karşılaştırma'],
      ] as const).map(([value, label]) => (
        <Chip key={value} compact label={t(label)} active={postKind === value} onPress={() => setPostKind(value)}>
          {value === 'poll' ? (
            <Scale size={13} color={postKind === value ? color.selectionInk : color.buy} />
          ) : value === 'comparison' ? (
            <ArrowLeftRight size={13} color={postKind === value ? color.selectionInk : color.second} />
          ) : undefined}
        </Chip>
      ))}
    </View>
    {posts.map(post=><FeedCard key={post.id} post={post} state={state} onOpen={onOpen} perform={perform} busy={busy}/>)}
    {!invalid && !posts.length && !searching && <Empty message={t("Bu filtreye uyan bir soru bulunamadı.")}/>}
  </>;
}

const periods = [
  ['24 sa', '1'],
  ['7 gün', '7'],
  ['30 gün', '30'],
  ['90 gün', '90'],
] as const;
const order = ['Puan', 'Al desteği', 'Düşük fiyat', 'Yüksek fiyat', 'En çok değerlendirme', 'En yeni'] as const;

export function Explore({ state, onOpen, fetchRankings }: DiscoveryProps & { fetchRankings?: FetchRankings }) {
  const nav = useContext(ProductNavigation);
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [days, setDays] = useState<number>(7);
  const [category, setCategory] = useState<Category>();
  const [sub, setSub] = useState('');
  const [criterion, setCriterion] = useState('');
  const [sort, setSort] = useState<(typeof order)[number]>('Puan');
  const [more, setMore] = useState(false);
  const [brand, setBrand] = useState('');
  const [budget, setBudget] = useState('');
  const [minimum, setMinimum] = useState('');
  const [minimumScore, setMinimumScore] = useState<number>();
  const [minimumCount, setMinimumCount] = useState<number>();
  const [onlyPhotos, setOnlyPhotos] = useState(false);
  const [onlyBuy, setOnlyBuy] = useState(false);
  const max = parsePrice(budget);
  const min = parsePrice(minimum);
  const invalid = !!(
    (budget.trim() && !validPrice(max)) ||
    (minimum.trim() && !validPrice(min)) ||
    (budget.trim() && minimum.trim() && min > max)
  );
  useEffect(() => {
    if (!fetchRankings || invalid) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchRankings(
        {
          days,
          category,
          sub: sub || undefined,
          criterion: criterion || undefined,
          brand: brand.trim() || undefined,
          sort,
          minPrice: minimum.trim() ? min : undefined,
          budget: budget.trim() ? max : undefined,
          minScore: minimumScore,
          minRatings: minimumCount,
          withPhotos: onlyPhotos || undefined,
          onlyBuy: onlyBuy || undefined,
        },
        controller.signal,
      ).catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchRankings, invalid, days, category, sub, criterion, brand, sort, minimum, min, budget, max, minimumScore, minimumCount, onlyPhotos, onlyBuy]);

  const labels = category && sub ? criteria(category, sub) : ['Fiyat / performans'];
  const entries = invalid
    ? []
    : rankProducts(
        state.posts.filter(
          post => inCategory(post, category, sub) && normalize(post.brand ?? '').includes(normalize(brand)),
        ),
        Date.now() - days * 86_400_000,
        criterion || undefined,
      )
        .filter(
          ({ post, count, average, buyShare }) =>
            (!budget.trim() || post.price <= max) &&
            (!minimum.trim() || post.price >= min) &&
            (!minimumCount || count >= minimumCount) &&
            (!minimumScore || average >= minimumScore) &&
            (!onlyBuy || buyShare >= 0.5) &&
            (!onlyPhotos || !!nav.models.get(productKey(post))?.photos.length),
        )
        .sort((a, b) => {
          if (sort === 'Düşük fiyat') return a.post.price - b.post.price || b.rank - a.rank;
          if (sort === 'Yüksek fiyat') return b.post.price - a.post.price || b.rank - a.rank;
          if (sort === 'En çok değerlendirme') return b.count - a.count || b.rank - a.rank;
          if (sort === 'En yeni') return b.post.createdAt - a.post.createdAt;
          if (sort === 'Al desteği') return b.buyShare - a.buyShare || b.rank - a.rank;
          return b.rank - a.rank || b.count - a.count;
        });

  // Cold-start fallback: when fewer than 3 ratings exist for the chosen filter, surface active posts to rate.
  const activeFallback = useMemo(() => {
    if (invalid || entries.length > 0) return [];
    return state.posts
      .filter(
        post =>
          inCategory(post, category, sub) &&
          normalize(post.brand ?? '').includes(normalize(brand)) &&
          (!budget.trim() || post.price <= max) &&
          (!minimum.trim() || post.price >= min) &&
          (!onlyPhotos || photoPaths(post).length > 0 || photoPaths(post.contender).length > 0),
      )
      .sort((a, b) => participation(b) - participation(a) || b.createdAt - a.createdAt)
      .slice(0, 6);
  }, [invalid, entries.length, state.posts, category, sub, brand, budget, max, minimum, min, onlyPhotos]);

  const activeFilterCount =
    Number(!!brand.trim()) +
    Number(!!minimum.trim()) +
    Number(!!budget.trim()) +
    Number(!!minimumScore) +
    Number(!!minimumCount) +
    Number(onlyPhotos) +
    Number(onlyBuy) +
    Number(!!criterion) +
    Number(sort !== 'Puan');

  return (
    <View style={layout.stack}>
      <View style={styles.exploreHeader}>
        <View style={layout.row}>
          <Trophy size={20} color={color.gold} strokeWidth={2} />
          <Text accessibilityRole="header" style={layout.section}>
            {t('Öne çıkan ürünler')}
          </Text>
        </View>
        <Text style={layout.small}>{t('En az 3 kişinin puanladığı ürünler')}</Text>
      </View>

      <SegmentedControl
        label={t('Zaman aralığı')}
        value={String(days)}
        onChange={next => setDays(Number(next))}
        items={periods.map(([label, value]) => ({ value, label: t(label) }))}
      />

      <CatalogPicker
        filter
        category={category}
        sub={sub}
        onSelect={(c, s) => {
          setCategory(c);
          setSub(s);
          setCriterion('');
          setBrand('');
        }}
      />

      <View style={layout.between}>
        {category ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => nav.browseCategory(category, sub)}
            style={({ pressed }) => [layout.row, { gap: 4, opacity: pressed ? 0.65 : 1 }]}
          >
            <Text style={[layout.small, { color: color.primary, ...strongFace(color) }]}>
              {t('Bu kategorideki ürünleri gör')}
            </Text>
            <ChevronRight size={14} color={color.primary} />
          </Pressable>
        ) : (
          <Text style={layout.small}>{msg('Sıralama · {0}', t(sort))}</Text>
        )}
        <Chip
          compact
          label={t('Filtrele') + (activeFilterCount ? ` (${activeFilterCount})` : '')}
          active={more}
          onPress={() => setMore(!more)}
        >
          <SlidersHorizontal size={14} color={more ? color.selectionInk : color.muted} />
        </Chip>
      </View>

      {more && (
        <SettingsGroup style={{ padding: 14, gap: 12 }}>
          <Text style={layout.heading}>{t('Sıralama ölçütü')}</Text>
          <View style={layout.wrap}>
            {order.map(item => (
              <Chip compact key={item} label={t(item)} active={sort === item} onPress={() => setSort(item)} />
            ))}
          </View>
          <SettingsInsetDivider inset={0} />
          <Text style={layout.heading}>{t('Ürün özelliği')}</Text>
          <View style={layout.wrap}>
            <Chip compact label={t('Genel')} active={!criterion} onPress={() => setCriterion('')} />
            {labels.map(label => (
              <Chip compact key={label} label={t(label)} active={criterion === label} onPress={() => setCriterion(label)} />
            ))}
          </View>
          <SettingsInsetDivider inset={0} />
          <Field label={t('Markaya göre filtrele')} optional value={brand} onChangeText={setBrand} maxLength={80} />
          <View style={layout.row}>
            <View style={layout.flex}>
              <Field label={t('En düşük fiyat (TL)')} value={minimum} onChangeText={setMinimum} keyboardType="decimal-pad" maxLength={14} />
            </View>
            <View style={layout.flex}>
              <Field label={t('En yüksek fiyat (TL)')} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" maxLength={14} />
            </View>
          </View>
          <View style={layout.wrap}>
            {[7, 8, 9].map(score => (
              <Chip
                compact
                key={score}
                label={score + t('/10 ve üzeri')}
                active={minimumScore === score}
                onPress={() => setMinimumScore(minimumScore === score ? undefined : score)}
              />
            ))}
          </View>
          <View style={layout.wrap}>
            {[5, 10, 20].map(count => (
              <Chip
                compact
                key={count}
                label={msg('{0}+ değerlendirme', count)}
                active={minimumCount === count}
                onPress={() => setMinimumCount(minimumCount === count ? undefined : count)}
              />
            ))}
          </View>
          <View style={layout.wrap}>
            <Chip compact label={t('Fotoğraflı')} active={onlyPhotos} onPress={() => setOnlyPhotos(!onlyPhotos)} />
            <Chip compact label={t('En az %50 Al')} active={onlyBuy} onPress={() => setOnlyBuy(!onlyBuy)} />
          </View>
          {invalid && <Notice message={t('Geçerli bir fiyat aralığı gir. En düşük tutar üst sınırı aşamaz.')} />}
          {activeFilterCount > 0 && (
            <Button
              kind="secondary"
              title={t('Filtreleri temizle')}
              onPress={() => {
                setBrand('');
                setBudget('');
                setMinimum('');
                setMinimumCount(undefined);
                setMinimumScore(undefined);
                setOnlyPhotos(false);
                setOnlyBuy(false);
                setCriterion('');
                setSort('Puan');
              }}
            />
          )}
        </SettingsGroup>
      )}

      {entries.length > 0 ? (
        <SettingsGroup>
          {entries.map(({ post, count, average, buyShare }, index) => {
            const tone = scoreColors(average, color);
            const medalBg =
              index === 0 ? color.goldBg : index === 1 ? color.elevated : index === 2 ? color.scoreMidBg : 'transparent';
            const medalFg =
              index === 0 ? color.gold : index === 1 ? color.ink : index === 2 ? color.scoreMid : color.muted;
            return (
              <View key={post.id}>
                {index > 0 && <SettingsInsetDivider inset={14} />}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => nav.open(post)}
                  style={({ pressed }) => [styles.rankRow, pressed && { backgroundColor: color.elevated }]}
                >
                  <View style={[styles.rankBadge, { backgroundColor: medalBg }]}>
                    <Text style={[styles.rankNumber, { color: medalFg }]}>{index + 1}</Text>
                  </View>
                  <ProductImage product={post} size={52} />
                  <View style={[layout.flex, { minWidth: 0, gap: 3 }]}>
                    <Text numberOfLines={1} style={layout.heading}>
                      {productTitle(post)}
                    </Text>
                    <Text numberOfLines={1} style={layout.small}>
                      {t(post.subcategory)} · {priceLabel(post.price)}
                    </Text>
                    {buyShare > 0 && (
                      <Text style={[layout.small, { color: buyShare >= 0.5 ? color.buy : color.skip, ...strongFace(color) }]}>
                        {msg('%{0} Al', Math.round(buyShare * 100))}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <View style={[styles.scorePill, { backgroundColor: tone.bg }]}>
                      <Text style={[styles.scorePillText, { color: tone.fg }]}>{scoreLabel(average)}</Text>
                    </View>
                    <Text style={layout.small}>
                      {count}
                      {t(' kişi')}
                    </Text>
                  </View>
                </Pressable>
              </View>
            );
          })}
        </SettingsGroup>
      ) : activeFallback.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SettingsSectionLabel>{t('İlk değerlendirmeleri bekliyor')}</SettingsSectionLabel>
          <Text style={[layout.small, { paddingHorizontal: 4 }]}>
            {t('Bu filtrede henüz 3 kişinin puanladığı ürün yok. Aktif soruları inceleyip ilk puanı sen verebilirsin.')}
          </Text>
          <SettingsGroup>
            {activeFallback.map((post, index) => {
              const votes = voteTotals(post);
              return (
                <View key={post.id}>
                  {index > 0 && <SettingsInsetDivider inset={14} />}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onOpen(post.id)}
                    style={({ pressed }) => [styles.rankRow, pressed && { backgroundColor: color.elevated }]}
                  >
                    {photoPaths(post).length > 0 || post.artwork ? (
                      <ProductImage product={{ ...post, image: photoPaths(post)[0] }} size={50} />
                    ) : (
                      <View style={styles.fallbackIcon}>
                        <CategoryIcon category={post.category} sub={post.subcategory} size={18} />
                      </View>
                    )}
                    <View style={[layout.flex, { minWidth: 0, gap: 3 }]}>
                      <View style={[layout.row, { gap: 6 }]}>
                        <PostTypeBadge comparison={!!post.contender} />
                        <Text style={layout.small}>{relativeTime(post.createdAt)}</Text>
                      </View>
                      <Text numberOfLines={1} style={layout.heading}>
                        {post.contender ? productTitle(post) + ' / ' + productTitle(post.contender) : productTitle(post)}
                      </Text>
                      <Text numberOfLines={1} style={layout.small}>
                        {priceLabel(post.price)}
                        {!post.contender && votes.total > 0
                          ? ' · ' + msg('%{0} Al · {1} oy', votes.percent, votes.total)
                          : post.contender && participation(post) > 0
                            ? ' · ' + msg('{0} oy', participation(post))
                            : ''}
                      </Text>
                    </View>
                    <ChevronRight size={17} color={color.muted} />
                  </Pressable>
                </View>
              );
            })}
          </SettingsGroup>
        </View>
      ) : (
        <Empty icon={Trophy} message={t('Bu filtrede yeterli puan alan ürün yok.')} />
      )}
    </View>
  );
}

const makeStyles = (color: Palette) => StyleSheet.create({
  productRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  textProduct: { gap: 4 },
  fallbackIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: color.elevated, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  cardTitle: { fontSize:17,lineHeight:22,letterSpacing:-0.27,...strongFace(color),color:color.ink },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  exploreHeader: { gap: 3, paddingHorizontal: 2 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, paddingVertical: 12 },
  rankBadge: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rankNumber: { fontSize: 13, fontVariant: ['tabular-nums'], ...strongFace(color) },
  scorePill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8, minWidth: 42, alignItems: 'center' },
  scorePillText: { fontSize: 13.5, lineHeight: 17, fontVariant: ['tabular-nums'], ...strongFace(color) },
});
