import { useState } from 'react';
import { Text, View } from 'react-native';
import { History } from 'lucide-react-native';
import { targetSummary, validPrice, voteTotals } from '../../../shared/model';
import { validSeenOn, type PriceInfo } from '../../../shared/priceFreshness';
import { msg, parsePrice, priceLabel, t } from '../../i18n/locale';
import { useTheme } from '../../design/theme';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Notice, SectionTitle } from '../../components/ui';
import { PriceInfoFields } from './PriceFreshness';
import type { PollProps } from './ComparisonPoll';

export function PriceHistory({ post, state, perform, busy }: PollProps) {
  const { layout } = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [priceInfo, setPriceInfo] = useState<PriceInfo>({});
  const [error, setError] = useState('');
  const [editingRound, setEditingRound] = useState(0);
  const rounds = post.rounds ?? [];
  const own = state.me.id === post.authorId;
  if (post.contender || (!rounds.length && !own)) return null;

  async function save() {
    const price = parsePrice(draft);
    if (!validPrice(price) || price === post.price) {
      setError('Öncekinden farklı, geçerli bir fiyat gir.');
      return;
    }
    if (priceInfo.seenOn && !validSeenOn(priceInfo.seenOn.trim())) {
      setError('Görülme tarihi geçerli ve bugün veya öncesi olmalı.');
      return;
    }
    if (await perform({ type: 'reprice', postId: post.id, price, round: editingRound, priceInfo })) setOpen(false);
    else setError('Fiyat güncellenemedi. Pencereyi kapatıp güncel fiyatı kontrol et.');
  }

  return (
    <View style={layout.panel}>
      <SectionTitle icon={History}>{t('Fiyata göre oylar')}</SectionTitle>
      {[...rounds, { price: post.price, votes: post.votes, voteSummary: post.voteSummary }].reverse().map((r, i) => {
        const { buy, skip } = voteTotals(r);
        const target = targetSummary(r.votes, r.voteSummary);
        return (
          <View key={rounds.length - i} style={{ gap: 3 }}>
            <View style={layout.between}>
              <Text style={layout.body}>
                {priceLabel(r.price)}
                {i === 0 ? t(' · Güncel') : ''}
              </Text>
              <Text style={layout.small}>
                {buy}
                {t(' Al · ')}
                {skip}
                {t(' Alma')}
              </Text>
            </View>
            {i > 0 && target.median !== null && (
              <Text style={layout.small}>
                {t('Hedef ')}
                {priceLabel(target.median)} · {target.count}
                {t(' kişi')}
              </Text>
            )}
          </View>
        );
      })}
      {own && (
        <Button
          title={t('Fiyatı güncelle')}
          kind="secondary"
          onPress={() => {
            setDraft('');
            setPriceInfo({ store: post.priceInfo?.store });
            setError('');
            setEditingRound(rounds.length);
            setOpen(true);
          }}
        />
      )}
      {open && (
        <Sheet title={t('Yeni fiyatta tekrar oylansın')} close={() => setOpen(false)}>
          <Text style={layout.muted}>
            {t('Mevcut fiyat ')}
            {priceLabel(post.price)}
            {t('. Önceki oylar bu fiyatın yanında kalır.')}
          </Text>
          {post.consultation && (
            <Text style={layout.small}>{msg('Yeni oylama {0} saat sürecek.', post.consultation.hours)}</Text>
          )}
          <Field label={t('Yeni fiyat (TL)')} value={draft} onChangeText={setDraft} keyboardType="decimal-pad" maxLength={15} />
          <PriceInfoFields value={priceInfo} onChange={setPriceInfo} />
          {!!error && <Notice message={error} />}
          <Button title={t('Yeni oylamayı başlat')} disabled={busy} onPress={() => void save()} />
        </Sheet>
      )}
    </View>
  );
}
