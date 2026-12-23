import { dateTimeLabel, decisionLabel, displayName, t, msg, audienceLabels, parsePrice, priceLabel, relativeTime } from '../../i18n/locale';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import {ComparisonTabs, comparisonLabel, comparisonSlides, describeComparison, PhotoField, PhotoGallery, type PickedPhoto} from '../../components/PhotoField';
import {BrandField} from '../discovery/CatalogPicker';
import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import {
  Bookmark, Check, CircleCheck, Ellipsis, ExternalLink, Pencil, Plus, Send, Sparkles, Star, Trash2, SlidersHorizontal,
} from 'lucide-react-native';
import { canRespond, criteria, photoPaths, productTitle, ratingSummaryOf, validPrice } from '../../../shared/model';
import { resolveCardBadge } from '../../../shared/badges';
import type { AppState, Decision, Entry, Post } from '../../../shared/model';
import type { Perform } from '../../services/connection';
import { BadgePill } from '../../components/BadgePill';
import { ActionPill, Avatar, Button, CategoryIcon, Empty, Field, IconButton, LinkButton, Notice, Pill, PostTypeBadge, ProductImage, ProfileName } from '../../components/ui';
import { RatingMeterRow, RatingSummaryHeader, ScoreScalePicker } from '../../components/FeatureRatings';
import { useToast } from '../../components/Toast';
import { SectionTabs } from '../../components/SectionTabs';

import { Poll, PriceHistory, Sheet } from './Polls';
import { OwnButtons } from '../products/OwnedProducts';
import { SafetyMenu } from '../account/Legal';
import { ProductLink } from '../products/ProductPages';
import { MonthReview } from './MonthReview';
import { Compare, Experience, Follow } from './QuestionEngagement';
import { PriceFreshness } from './PriceFreshness';
import { ShareQuestion } from './ShareQuestion';
import { CommentComposer, CommentList, CommentReactions, useCommentTarget } from './Comments';
import { RefreshingScroll } from '../../components/RefreshingScroll';
import { PushPromptBanner } from '../activity/DeviceNotifications';

const FALLBACK_PERSON = { name: 'Yeni üye', helpful: 0 } as const;

type Props = { post: Post; state: AppState; busy: boolean; perform: Perform };

function AlternativeCard({ entry, state, post, busy, perform }: Props & { entry: Entry }) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const person = state.people[entry.authorId] ?? FALLBACK_PERSON;
  const categoryContribution = person.helpfulByCategory?.[post.category];
  const cardBadge = resolveCardBadge(person, post.category);
  const isOwner = entry.authorId === post.authorId;
  const priceDiff = entry.price !== undefined ? entry.price - post.price : undefined;
  const cheaper = priceDiff !== undefined && priceDiff < 0;
  const pricier = priceDiff !== undefined && priceDiff > 0;

  return (
    <View style={[layout.panel, styles.alternative]}>
      {entry.product && (
        <View style={styles.altTopRow}>
          <View style={[layout.flex, { gap: 4, minWidth: 0 }]}>
            <Text style={layout.section}>{productTitle({ ...entry, product: entry.product })}</Text>
            {priceDiff !== undefined && (
              <View style={[layout.wrap, { gap: 6 }]}>
                <View style={styles.altPricePill}>
                  <Text style={styles.altPriceText}>{priceLabel(entry.price!)}</Text>
                </View>
                <View
                  style={[
                    styles.diffBadge,
                    cheaper
                      ? { backgroundColor: color.scoreHighBg }
                      : pricier
                        ? { backgroundColor: color.skipBg }
                        : { backgroundColor: color.tint },
                  ]}
                >
                  <Text
                    style={[
                      styles.diffText,
                      { color: cheaper ? color.scoreHigh : pricier ? color.skip : color.muted },
                    ]}
                  >
                    {cheaper
                      ? msg('-{0} daha ucuz', priceLabel(Math.abs(priceDiff)))
                      : pricier
                        ? msg('+{0} daha pahalı', priceLabel(priceDiff))
                        : t('Aynı fiyat')}
                  </Text>
                </View>
              </View>
            )}
          </View>
          <SafetyMenu compact {...{ state, perform, busy }} subject={entry.authorId} postId={post.id} entryId={entry.id} />
        </View>
      )}

      <View style={layout.row}>
        <Avatar compact image={person.avatar} name={displayName(person.name)} />
        <View style={[layout.flex, { minWidth: 0, gap: 2 }]}>
          <View style={[layout.wrap, { gap: 5, alignItems: 'center' }]}>
            <ProfileName compact name={displayName(person.name)} person={person} memberId={entry.authorId} />
            <Text style={[layout.small, { flexShrink: 0 }]}>· {relativeTime(entry.createdAt ?? post.createdAt)}</Text>
          </View>
          {categoryContribution?.answers ? (
            <Text style={layout.small}>
              {msg('{0} · Faydalı yanıt {1}', t(post.category), categoryContribution.answers)}
            </Text>
          ) : (
            person.helpful > 0 && <Text style={layout.small}>{person.helpful}{t(' faydalı tepki')}</Text>
          )}
        </View>
      </View>

      {(entry.owns || isOwner || cardBadge) && (
        <View style={[layout.wrap, { gap: 6 }]}>
          {entry.owns && (
            <View style={[styles.diffBadge, { backgroundColor: color.scoreHighBg }]}>
              <Check size={11} color={color.scoreHigh} strokeWidth={2.7} />
              <Text style={[styles.diffText, { color: color.scoreHigh }]}>{t('Ürünü kullanıyor')}</Text>
            </View>
          )}
          {isOwner && <Pill>{t('Soru sahibi')}</Pill>}
          {cardBadge && <BadgePill badge={cardBadge} />}
        </View>
      )}

      <Text style={layout.body}>{entry.text}</Text>
      <PhotoGallery paths={photoPaths(entry)} height={170} />

      <View style={layout.divider} />
      <View style={[layout.between, { flexWrap: 'wrap', gap: 8 }]}>
        <CommentReactions {...{ entry, post, state, perform, busy }} />
        <View style={[layout.wrap, { gap: 6 }]}>
          {entry.product && (
            <ProductLink
              item={{ category: post.category, subcategory: post.subcategory, product: entry.product, brand: entry.brand }}
            />
          )}
          {entry.url && (
            <ActionPill
              icon={ExternalLink}
              title={t('Muadili incele')}
              onPress={() => void Linking.openURL(entry.url!).catch(() => {})}
            />
          )}
        </View>
      </View>
    </View>
  );
}

function AlternativeForm({ post, busy, perform }: Props) {
  const { layout, color } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [brand, setBrand] = useState('');
  const [product, setProduct] = useState('');
  const [priceText, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [owns, setOwns] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    const price = parsePrice(priceText);
    if (!text.trim() || !product.trim() || !validPrice(price)) {
      setError('Ürün adını, geçerli fiyatı ve öneri gerekçeni ekle.');
      return;
    }
    setError('');
    if (
      await perform({
        type: 'entry',
        postId: post.id,
        entry: { text, owns, photos: photos.map(item => item.data), product, brand, price, url },
      })
    ) {
      setText('');
      setProduct('');
      setPhotos([]);
      setBrand('');
      setPrice('');
      setUrl('');
      setOwns(false);
      setOpen(false);
      toast(t('Muadil önerin paylaşıldı.'));
    }
  }

  return (
    <>
      <View style={{ alignItems: 'flex-start' }}>
        <Button title={t('Muadil öner')} icon={Plus} onPress={() => setOpen(true)} />
      </View>
      {open && (
        <Sheet title={t('Muadil öner')} close={() => setOpen(false)}>
          <Field label={t('Önerdiğin ürün')} value={product} onChangeText={setProduct} maxLength={80} />
          <BrandField category={post.category} sub={post.subcategory} value={brand} onChange={setBrand} />
          <Field label={t('Muadil fiyatı (TL)')} value={priceText} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={15} />
          <Field
            label={t('Muadil ürün bağlantısı')}
            optional
            value={url}
            onChangeText={setUrl}
            maxLength={600}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field label={t('Neden öneriyorsun?')} value={text} onChangeText={setText} maxLength={600} multiline />
          <PhotoField photos={photos} onChange={setPhotos} />
          <View style={layout.between}>
            <Text style={layout.body}>{t('Bu ürünü kullanıyorum')}</Text>
            <Switch
              accessibilityLabel={t('Bu ürünü kullanıyorum')}
              value={owns}
              onValueChange={setOwns}
              trackColor={{ true: color.scoreHigh }}
            />
          </View>
          {!!error && <Notice message={error} />}
          <Button title={t('Öneriyi gönder')} icon={Send} onPress={() => void send()} disabled={busy} />
        </Sheet>
      )}
    </>
  );
}

function AlternativeCards({ entries, ...props }: Props & { entries: Entry[] }) {
  if (!entries.length) return <Empty icon={Sparkles} message={t('Henüz muadil önerilmedi.')} />;
  return (
    <View style={{ gap: 12 }}>
      {entries.map(entry => (
        <AlternativeCard key={entry.id} {...props} entry={entry} />
      ))}
    </View>
  );
}

function RatingsPanel({ post, state, busy, perform }: Props) {
  const { layout } = useTheme();
  const toast = useToast();
  const own = post.authorId === state.me.id;
  const allowed = !own && canRespond(post, state.me);
  const [edit, setEdit] = useState(false);
  const [scores, setScores] = useState<Record<string, number>>({});
  const ratingSum = ratingSummaryOf(post);
  const labels = criteria(post.category, post.subcategory);
  const average = ratingSum.average;
  const myRating = post.ratings[state.me.id];
  return (
    <View style={layout.panel}>
      <Text accessibilityRole="header" style={layout.section}>
        {t('Özellik puanları')}
      </Text>
      <RatingSummaryHeader average={average} count={ratingSum.count} />
      <View style={{ gap: 11 }}>
        {labels.map(label => {
          const stat = ratingSum.byCriterion[label];
          const value = stat && stat.count > 0 ? stat.sum / stat.count : 0;
          return <RatingMeterRow key={label} label={label} value={value} count={stat?.count ?? 0} />;
        })}
      </View>
      {allowed && !edit && (
        <Button
          kind={myRating ? 'secondary' : 'primary'}
          title={myRating ? t('Puanlarımı düzenle') : t('Özellikleri puanla')}
          icon={Star}
          onPress={() => {
            setScores(myRating?.scores ?? {});
            setEdit(true);
          }}
        />
      )}
      {allowed && edit && (
        <>
          <View style={layout.divider} />
          <Text style={layout.muted}>{t('Bildiğin özellikleri 1 ile 10 arasında puanla.')}</Text>
          <View style={{ gap: 14 }}>
            {labels.map(label => (
              <ScoreScalePicker
                key={label}
                label={label}
                value={scores[label]}
                onChange={next => {
                  if (next === undefined) {
                    const remaining = { ...scores };
                    delete remaining[label];
                    setScores(remaining);
                  } else {
                    setScores({ ...scores, [label]: next });
                  }
                }}
              />
            ))}
          </View>
          <View style={layout.wrap}>
            <Button
              title={t('Puanları kaydet')}
              disabled={busy || !Object.keys(scores).length}
              onPress={async () => {
                if (await perform({ type: 'rating', postId: post.id, scores })) {
                  setEdit(false);
                  toast(t('Özellik puanların kaydedildi.'));
                }
              }}
            />
            <Button title={t('Kapat')} kind="secondary" onPress={() => setEdit(false)} />
          </View>
        </>
      )}
    </View>
  );
}

function DecisionPanel({ post, state, busy, perform }: Props) {
  const { color, layout } = useTheme();
  const [open, setOpen] = useState(false);
  const own = post.authorId === state.me.id;
  if (!own && !post.decision) return null;
  const options = post.entries.filter(entry => entry.product);
  async function choose(decision: Decision) {
    if (await perform({ type: 'decision', postId: post.id, decision })) setOpen(false);
  }
  return <View style={layout.panel}>
    {post.decision && <View style={layout.row}>
      <CircleCheck size={20} color={color.primary} />
      <View style={layout.flex}><Text style={layout.small}>{t("Paylaşılan karar")}</Text>
        <Text style={layout.heading}>{decisionLabel(post) ?? t('Karar paylaşıldı')}</Text></View>
    </View>}
    {own && <Button title={open ? t('Karar seçeneklerini kapat') : post.decision ? t('Kararı güncelle') : t('Kararını paylaş')}
      kind="secondary" onPress={() => setOpen(!open)} />}
    {open && <View style={layout.wrap}>
      <Button title={post.contender ? msg('{0} aldım',productTitle(post)) : t('Bu ürünü aldım')} disabled={busy} onPress={() => void choose({ kind: 'bought' })} />
      {post.contender && <Button title={msg('{0} aldım',productTitle(post.contender))} disabled={busy} onPress={() => void choose({ kind: 'second' })} />}
      <Button title={t("Vazgeçtim")} kind="secondary" disabled={busy} onPress={() => void choose({ kind: 'passed' })} />
      {options.map(entry => <Button key={entry.id} kind="secondary" title={msg("{0} aldım", productTitle({product:entry.product??'',brand:entry.brand}))} disabled={busy}
        onPress={() => void choose({ kind: 'alternative', entryId: entry.id })} />)}
    </View>}
  </View>;
}

const sections = ['Yorumlar', 'Muadiller', 'Puanlar'] as const;

export function Detail({ onProfile, onEdit, onDeleted, featuredEntry, refreshing, onRefresh, ...props }: Props & {
  onProfile:()=>void;onEdit:()=>void;onDeleted:()=>void;featuredEntry?:string;refreshing:boolean;onRefresh:()=>void;
}) {
  const { color,layout } = useTheme();
  const toast = useToast();
  const { post, state, busy, perform } = props;
  const [section, setSection] = useState<typeof sections[number]>(()=>
    !post.contender && post.entries.some(entry=>entry.id===featuredEntry && entry.product) ? 'Muadiller' : 'Yorumlar');
  const [menu,setMenu]=useState<'actions'|'delete'>();
  const discussion=useCommentTarget();
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const jumped=useRef<string>(undefined);
  const person = state.people[post.authorId] ?? FALLBACK_PERSON;
  const allowed = canRespond(post, state.me);
  const saved = state.me.saved.includes(post.id);
  const rules = audienceLabels(post.audience);
  const comments = post.entries.filter(entry => !entry.product);
  const alternatives = post.entries.filter(entry => entry.product);
  const owner=post.authorId===state.me.id;
  const slides=post.contender ? comparisonSlides(post,post.contender) : [];
  if (post.audience.ownersPreferred) {
    alternatives.sort((a, b) => Number(b.owns) - Number(a.owns));
  }
  if (featuredEntry) {
    const first = (a:Entry,b:Entry) => Number(b.id===featuredEntry)-Number(a.id===featuredEntry);
    alternatives.sort(first);
  }

  return <View style={layout.flex}>
  <RefreshingScroll ref={scroll} refreshing={refreshing} onRefresh={onRefresh} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{paddingHorizontal:14,paddingTop:8,paddingBottom:12,gap:12}}>
    <View style={layout.panel}>
      <View style={layout.between}>
        <View style={[layout.row, layout.flex]}>
          <Avatar image={person.avatar} name={displayName(person.name)} />
          <View style={layout.flex}><ProfileName name={displayName(person.name)} person={person} memberId={post.authorId}/>
            <Text style={layout.small}>{relativeTime(post.createdAt)} · {dateTimeLabel(post.createdAt)}{person.helpful ? msg(" · {0} faydalı tepki", person.helpful) : ''}</Text>
          </View>
        </View>
        <ShareQuestion id={post.id}/>
        <IconButton compact tone="gold" filled label={saved ? t('Kaydı kaldır') : t('Soruyu kaydet')} icon={Bookmark} active={saved} disabled={busy}
          onPress={() => {
            void perform({ type: 'save', postId: post.id });
            if (state.me.account) toast(t(saved ? 'Kayıt kaldırıldı.' : 'Soru kaydedildi.'));
          }} />
        {owner ? (
          <IconButton compact label={t('Soru işlemleri')} icon={Ellipsis} onPress={()=>setMenu('actions')}/>
        ) : (
          <SafetyMenu compact {...props} subject={post.authorId} postId={post.id}/>
        )}
      </View>
      <View style={[layout.between, { flexWrap: 'wrap', gap: 6 }]}>
        <View style={[layout.row, layout.flex, { minWidth: 0 }]}>
          <CategoryIcon category={post.category} sub={post.subcategory}/>
          <Text style={[layout.small, layout.flex]}>{t(post.category)} › {t(post.subcategory)}</Text>
        </View>
        <PostTypeBadge comparison={!!post.contender} />
      </View>
      <Text accessibilityRole="header" style={layout.title}>{post.question}</Text>
      {!post.contender && <View style={layout.row}>
        {!post.image && <ProductImage product={post} size={56} />}
        <View style={[layout.flex, { gap: 3 }]}>
          <Text style={layout.heading}>{productTitle(post)}</Text>
          <Text style={[layout.section, layout.green]}>{post.rounds?.length ? t('Güncel fiyat · ') : ''}{priceLabel(post.price)}</Text>
        </View>
      </View>}
      {slides.length ? <PhotoGallery paths={slides.map(slide=>slide.path)} height={220}
        describe={index=>describeComparison(slides[index])}
        controls={(index,move)=><ComparisonTabs side={slides[index].side} onSelect={side=>{
          if(side!==slides[index].side)move(slides.findIndex(slide=>slide.side===side));
        }}/>}
        caption={index=>{
        const {item,side}=slides[index];
        return <View style={{gap:6}}><Text style={layout.small}>{comparisonLabel(side)}</Text><View style={layout.between}>
          <Text style={[layout.heading,layout.flex]}>{productTitle(item)}</Text><Text style={layout.green}>{priceLabel(item.price)}</Text>
        </View>{!!item.specs && <Text style={layout.muted}>{item.specs}</Text>}
          <PriceFreshness post={post} side={side===1?'first':'second'} me={state.me} busy={busy} perform={perform}/>
          <ProductLink item={{...post,...item,brand:item.brand}}/>
        </View>;
      }}/> : <PhotoGallery paths={photoPaths(post)} height={215}/>}
      {!post.contender&&<PriceFreshness post={post} me={state.me} busy={busy} perform={perform}/>}
      <Text style={layout.body}>{post.details}</Text>
      {!post.contender && !!post.specs && <View style={layout.row}><SlidersHorizontal size={16} color={color.primary}/><Text style={[layout.muted,layout.flex]}>{post.specs}</Text></View>}
      {post.url && <LinkButton url={post.url} title={t("Ürünü incele")} />}
      {!!rules.length && <View style={layout.wrap}>{rules.map(rule => <Pill key={rule}>{rule}</Pill>)}</View>}
      <View style={layout.divider} />
      <View style={layout.wrap}>
        <Follow {...props}/>
        <OwnButtons {...props}/>
        {!post.contender && <ProductLink item={post}/>}
      </View>
    </View>
    <View style={layout.panel}>
      <Poll {...props} detail />
      {!allowed && <>
        <Text style={layout.muted}>{t("Profilin bu sorunun yanıt koşullarına uymuyor.")}</Text>
        <Button title={t("Profil ayarlarına git")} kind="secondary" onPress={onProfile} />
      </>}
    </View>
    {(owner || state.me.following?.includes(post.id)) && (
      <PushPromptBanner me={state.me} perform={perform} />
    )}
    <PriceHistory {...props} />
    {menu && <Sheet title={t(menu==='delete'?'Soruyu sil':'Soru işlemleri')} close={()=>setMenu(undefined)}>
      {menu==='actions' ? <>
        <Button title={t('Soruyu düzenle')} kind="secondary" icon={Pencil} onPress={()=>{setMenu(undefined);onEdit();}}/>
        <Button title={t('Soruyu sil')} icon={Trash2} kind="secondary" onPress={()=>setMenu('delete')}/>
      </> : <>
        <Text style={layout.body}>{t('Soru, oylar ve yorumlar kalıcı olarak silinecek.')}</Text>
        <Button title={t('Kalıcı olarak sil')} kind="danger" icon={Trash2} disabled={busy} onPress={async()=>{
          if(await perform({type:'deleteQuestion',postId:post.id})){setMenu(undefined);onDeleted();}
        }}/>
        <Button title={t('Vazgeç')} kind="secondary" onPress={()=>setMenu(undefined)}/>
      </>}
    </Sheet>}
    <DecisionPanel {...props} />
    <Experience {...props} />
    <MonthReview key={post.purchasedAt} {...props} />
    {post.contender ? <Text accessibilityRole="header" style={layout.section}>{msg('Yorumlar ({0})',comments.length)}</Text> :
      <SectionTabs label={t('Soru detayı')} value={section} onChange={setSection} items={[
        {value:'Yorumlar',label:msg('Yorumlar ({0})',comments.length)},
        {value:'Muadiller',label:msg('Muadiller ({0})',alternatives.length)},
        {value:'Puanlar',label:t('Puanlar'),icon:Star},
      ]}/>}
    {section === 'Yorumlar' && <View onLayout={event=>{
      if(!featuredEntry||jumped.current===featuredEntry||!comments.some(entry=>entry.id===featuredEntry))return;
      jumped.current=featuredEntry;
      const y=event.nativeEvent.layout.y;
      requestAnimationFrame(()=>scroll.current?.scrollTo({y,animated:false}));
    }}>
      <CommentList {...props} allowReply={allowed} featured={featuredEntry} onReply={discussion.reply}/>
    </View>}
    {section === 'Muadiller' && <>
      {allowed && <AlternativeForm {...props}/>}
      <AlternativeCards {...props} entries={alternatives} />
      <Compare {...props} />
    </>}
    {section === 'Puanlar' && <RatingsPanel {...props} />}
  </RefreshingScroll>
  {section==='Yorumlar' && allowed && <CommentComposer {...props} discussion={discussion}/>}
  </View>;
}

const makeStyles = (color: Palette) => StyleSheet.create({
  alternative: { backgroundColor: color.paper, borderColor: color.line },
  altTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  altPricePill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8, backgroundColor: color.tint },
  altPriceText: { fontSize: 14, lineHeight: 19, color: color.ink, fontVariant: ['tabular-nums'], ...strongFace(color) },
  diffBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  diffText: { fontSize: 11, lineHeight: 15, ...strongFace(color) },
});
