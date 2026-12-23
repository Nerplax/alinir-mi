import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Clock3, MessageSquareText, Tag, X } from 'lucide-react-native';
import {
  canRespond,
  consultationIsOver,
  productKey,
  productTitle,
  targetSummary,
  validPrice,
  voteReasons,
  voteTotals,
} from '../../../shared/model';
import type { VoteChoice, VoteReason } from '../../../shared/model';
import { dateLabel, editablePrice, msg, parsePrice, priceLabel, t } from '../../i18n/locale';
import { useTheme } from '../../design/theme';
import { Sheet } from '../../components/Sheet';
import { ActionPill, Button, Chip, Field, Notice, VoteBox } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { ConsultationStatus, useConsultationClock } from './Consultation';
import { ComparisonPoll, type PollProps } from './ComparisonPoll';

export { Sheet } from '../../components/Sheet';
export { PriceHistory } from './PriceHistory';

export function Poll(props: PollProps & { detail?: boolean; compact?: boolean }) {
  const { post } = props;
  const now = useConsultationClock(post.consultation?.endsAt);
  const closed = consultationIsOver(post, now);
  return (
    <View style={{ gap: 7 }}>
      {post.consultation && <ConsultationStatus consultation={post.consultation} now={now} detail={props.detail} />}
      {post.contender ? (
        <ComparisonPoll {...props} closed={closed} />
      ) : (
        <PurchasePoll key={post.rounds?.length ?? 0} {...props} closed={closed} />
      )}
    </View>
  );
}

function PurchasePoll({
  post,
  state,
  busy,
  perform,
  detail,
  closed,
  compact,
}: PollProps & { detail?: boolean; closed: boolean; compact?: boolean }) {
  const { color, layout } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState<VoteChoice>();
  const [inlinePrompt, setInlinePrompt] = useState<VoteChoice>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [watch, setWatch] = useState(true);
  const [editingDefer, setEditingDefer] = useState(false);
  const [deferNote, setDeferNote] = useState('');
  const [deferError, setDeferError] = useState(false);
  const vote = post.votes[state.me.id];
  const round = post.rounds?.length ?? 0;
  const allowed = !closed && canRespond(post, state.me);
  const total = voteTotals(post);
  const targets = targetSummary(post.votes, post.voteSummary);
  const reasons = new Map<VoteReason, number>();
  if (detail) {
    if (post.voteSummary?.reasons) {
      for (const [key, count] of Object.entries(post.voteSummary.reasons)) {
        if (count) reasons.set(key as VoteReason, count);
      }
    } else {
      for (const value of Object.values(post.votes)) {
        if (value.reason) reasons.set(value.reason, (reasons.get(value.reason) ?? 0) + 1);
      }
    }
  }

  function edit() {
    setError('');
    setEditingDefer(false);
    setWatch(!vote?.target || !!state.me.watches?.some(w => productKey(w.item) === productKey(post)));
    setDraft(vote?.target ? editablePrice(vote.target) : '');
    setOpen('skip');
  }

  async function choose(choice: VoteChoice) {
    const next = choice === vote?.choice ? null : choice;
    if (next === null) {
      setInlinePrompt(undefined);
      setOpen(undefined);
    } else if (next === 'buy') {
      setInlinePrompt('buy');
      setOpen(undefined);
    } else if (compact) {
      setInlinePrompt('skip');
      setOpen(undefined);
    } else {
      setInlinePrompt(undefined);
    }
    const result = await perform({ type: 'vote', postId: post.id, choice: next, round });
    if (result && next === 'skip' && !compact) edit();
  }

  async function setReason(reason: VoteReason) {
    if (!vote || busy) return;
    const next = vote.reason === reason ? null : reason;
    if (await perform({ type: 'voteReason', postId: post.id, round, choice: vote.choice, reason: next })) {
      if (next) toast(t('Oy gerekçen kaydedildi.'));
      if (open === 'buy') setOpen(undefined);
      if (inlinePrompt) setInlinePrompt(undefined);
    }
  }

  async function save(value: number | null) {
    if (value !== null && (!validPrice(value) || value >= post.price)) {
      setError('Mevcut fiyattan düşük, geçerli bir tutar gir.');
      return;
    }
    if (await perform({ type: 'target', postId: post.id, round, value, watch: value !== null && watch })) {
      setOpen(undefined);
      setInlinePrompt(undefined);
      toast(t(value !== null ? 'Hedef fiyatın kaydedildi.' : 'Hedef fiyatın kaldırıldı.'));
    } else {
      setError('Fiyat kaydedilemedi. Güncel oyu ve fiyatı kontrol et.');
    }
  }

  async function saveDefer(note: string | null) {
    if (busy) return;
    setDeferError(false);
    if (await perform({ type: 'defer', postId: post.id, round, note })) setEditingDefer(false);
    else setDeferError(true);
  }

  return (
    <View style={{ gap: 9 }}>
      {detail && (
        <View style={layout.between}>
          <Text style={layout.section}>{t('Alınır mı?')}</Text>
          <Text style={layout.small}>
            {total.total ? msg('%{0} Al · {1} oy', total.percent, total.total) : t('Henüz oy yok')}
          </Text>
        </View>
      )}
      <VoteBox
        post={post}
        selected={vote?.choice}
        disabled={closed || busy || post.authorId === state.me.id}
        showBreakdown={!compact}
        miniBreakdown={!!compact}
        canChoose={allowed}
        onVote={choice => void choose(choice)}
      />
      {!closed && allowed && inlinePrompt && vote?.choice === inlinePrompt && (
        <View
          style={{
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 12,
            backgroundColor: color.elevated,
            borderWidth: 1,
            borderColor: color.line,
          }}
        >
          <View style={layout.between}>
            <Text style={layout.small}>
              {t(inlinePrompt === 'buy' ? 'Neden Al dedin? (isteğe bağlı)' : 'Kısa gerekçe veya hedef fiyat')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Kapat')}
              hitSlop={8}
              onPress={() => setInlinePrompt(undefined)}
            >
              <X size={14} color={color.muted} />
            </Pressable>
          </View>
          <View style={[layout.wrap, { gap: 6 }]}>
            {voteReasons[inlinePrompt].map(reason => (
              <Chip
                key={reason}
                compact
                label={t(reason)}
                active={vote.reason === reason}
                onPress={() => void setReason(reason)}
              />
            ))}
            {inlinePrompt === 'skip' && (
              <ActionPill icon={Tag} title={t(vote.target ? 'Hedef fiyatı düzenle' : 'Hedef fiyat ekle')} onPress={edit} />
            )}
          </View>
        </View>
      )}
      {detail && (
        <>
          <View style={layout.divider} />
          <View style={{ gap: 4 }}>
            <Text style={layout.heading}>{t('Kaç liraya alınır?')}</Text>
            <Text style={layout.muted}>
              {targets.median === null
                ? t('Henüz hedef fiyat paylaşılmadı.')
                : priceLabel(targets.median) + t(' ortanca hedef fiyat · ') + targets.count + t(' kişinin yanıtı')}
            </Text>
          </View>
          {allowed && (vote?.choice === 'skip' || vote?.choice === 'buy') && (
            <View style={layout.wrap}>
              {vote.choice === 'skip' && (
                <ActionPill
                  icon={Tag}
                  active={!!vote.target}
                  title={t(vote.deferred ? 'Alma seçenekleri' : vote.target ? 'Hedef fiyatımı düzenle' : 'Hedef fiyatımı ekle')}
                  onPress={edit}
                />
              )}
              {vote.choice === 'buy' && (
                <ActionPill
                  icon={MessageSquareText}
                  active={!!vote.reason}
                  title={t(vote.reason ? 'Gerekçemi düzenle' : 'Gerekçe ekle')}
                  onPress={() => setInlinePrompt(current => (current === 'buy' ? undefined : 'buy'))}
                />
              )}
            </View>
          )}
          {reasons.size > 0 && (
            <View style={layout.wrap}>
              {[...reasons]
                .sort((a, b) => b[1] - a[1])
                .map(([reason, count]) => (
                  <View key={reason} style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: color.tint }}>
                    <Text style={layout.small}>{msg('{0} · {1} oy', t(reason), count)}</Text>
                  </View>
                ))}
            </View>
          )}
        </>
      )}
      {!closed && open && vote?.choice === open && (
        <Sheet title={t(open === 'buy' ? 'Neden Al dedin?' : 'Kaç lira olsa “Al” derdin?')} close={() => setOpen(undefined)}>
          {open === 'skip' && (
            <>
              <Text style={layout.muted}>
                {productTitle(post)}
                {t(' · Şu an ')}
                {priceLabel(post.price)}
              </Text>
              <Field label={t('Hedef fiyatın (TL)')} value={draft} onChangeText={setDraft} keyboardType="decimal-pad" maxLength={15} />
              {!!error && <Notice message={error} />}
              <Chip active={watch} label={t('Bu fiyata ulaştığında bildir')} onPress={() => setWatch(!watch)} />
              <Button title={t('Hedef fiyatı kaydet')} disabled={busy} onPress={() => void save(parsePrice(draft))} />
              {vote.target !== undefined && (
                <Button kind="secondary" title={t('Hedef fiyatımı kaldır')} disabled={busy} onPress={() => void save(null)} />
              )}
            </>
          )}
          <Text style={layout.small}>{t('Oy gerekçesi · isteğe bağlı')}</Text>
          <View style={layout.wrap}>
            {voteReasons[open].map(reason => (
              <Chip key={reason} compact label={t(reason)} active={vote.reason === reason} onPress={() => void setReason(reason)} />
            ))}
          </View>
          {open === 'skip' && (
            <View style={layout.stack}>
              <Button
                kind="secondary"
                icon={Clock3}
                title={t(vote.deferred ? 'Ertelemeyi düzenle' : 'Şimdilik ertele')}
                onPress={() => {
                  setDeferNote(vote.deferred?.note ?? '');
                  setDeferError(false);
                  setEditingDefer(!editingDefer);
                }}
              />
              {vote.deferred && (
                <Text style={layout.small}>
                  {msg('Ertelendi · {0} · {1}', dateLabel(vote.deferred.at), priceLabel(vote.deferred.price))}
                </Text>
              )}
              {editingDefer && (
                <>
                  <Field optional label={t('Erteleme notu')} value={deferNote} onChangeText={setDeferNote} maxLength={280} multiline />
                  <Text style={layout.small}>{t('Bu not yalnızca sana görünür.')}</Text>
                  {deferError && <Notice message="Erteleme kaydedilemedi. Güncel oyu ve fiyatı kontrol et." />}
                  <Button title={t('Ertelemeyi kaydet')} disabled={busy} onPress={() => void saveDefer(deferNote)} />
                  {vote.deferred && (
                    <Button kind="secondary" title={t('Ertelemeyi kaldır')} disabled={busy} onPress={() => void saveDefer(null)} />
                  )}
                </>
              )}
            </View>
          )}
          <Button kind="secondary" title={t(vote.reason || vote.deferred ? 'Bitti' : 'Geç')} onPress={() => setOpen(undefined)} />
        </Sheet>
      )}
    </View>
  );
}
