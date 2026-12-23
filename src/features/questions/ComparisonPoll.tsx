import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { Check, MessageSquareText, X } from 'lucide-react-native';
import { canRespond, photoPaths, productTitle } from '../../../shared/model';
import type { AppState, Post, Side } from '../../../shared/model';
import type { Perform } from '../../services/connection';
import { displayName, msg, priceLabel, relativeTime, t } from '../../i18n/locale';
import { strongFace, useTheme } from '../../design/theme';
import { tapHaptic } from '../../services/haptics';
import { Sheet } from '../../components/Sheet';
import { PhotoEditor, PhotoGallery, type PickedPhoto } from '../../components/PhotoField';
import { ActionPill, Button, Field, Notice, ProfileName } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { SafetyMenu } from '../account/Legal';

export type PollProps = { post: Post; state: AppState; busy: boolean; perform: Perform };

export function ComparisonPoll({
  post,
  state,
  busy,
  perform,
  detail,
  closed,
  compact,
}: PollProps & { detail?: boolean; closed: boolean; compact?: boolean }) {
  const { layout, color, modalAnimation } = useTheme();
  const toast = useToast();
  const mine = post.ballots?.[state.me.id];
  const ballots = Object.entries(post.ballots ?? {});
  const [editingSide, setEditingSide] = useState<Side>();
  const [inlinePrompt, setInlinePrompt] = useState<Side>();
  const [reason, setReason] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState('');
  const firstScale = useRef(new Animated.Value(1)).current;
  const secondScale = useRef(new Animated.Value(1)).current;
  const items = { first: post, second: post.contender! };

  const firstCount = ballots.filter(([, v]) => v.side === 'first').length;
  const secondCount = ballots.length - firstCount;
  const total = ballots.length;
  const firstPercent = total ? Math.round((firstCount / total) * 100) : 0;
  const secondPercent = total ? 100 - firstPercent : 0;
  const allowed = !closed && post.authorId !== state.me.id && canRespond(post, state.me);

  function pulse(side: Side) {
    tapHaptic(modalAnimation !== 'none', 'medium');
    if (modalAnimation === 'none') return;
    const anim = side === 'first' ? firstScale : secondScale;
    anim.setValue(0.95);
    Animated.spring(anim, {
      toValue: 1,
      friction: 6,
      tension: 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }

  async function tapSide(side: Side) {
    if (!allowed || busy) return;
    pulse(side);
    const next = mine?.side === side ? null : side;
    if (next === null) {
      setInlinePrompt(undefined);
      setEditingSide(undefined);
    } else {
      setInlinePrompt(next);
    }
    const ok = await perform({
      type: 'ballot',
      postId: post.id,
      side: next,
      reason: next && mine?.side === next ? mine.reason : '',
    });
    if (!ok) {
      setInlinePrompt(undefined);
    }
  }

  function openReasonSheet(side: Side) {
    setPhotos([]);
    setRemove(false);
    setReason(mine?.side === side ? mine.reason : '');
    setError('');
    setEditingSide(side);
  }

  async function saveDetails(selection: Side | null) {
    if (
      await perform({
        type: 'ballot',
        postId: post.id,
        side: selection,
        reason,
        photos: selection ? photos.map(item => item.data) : undefined,
        removePhoto: remove,
      })
    ) {
      setEditingSide(undefined);
      setInlinePrompt(undefined);
      toast(t(selection ? 'Tercih gerekçen kaydedildi.' : 'Tercihin geri alındı.'));
    } else {
      setError('Tercih kaydedilemedi. Tekrar deneyebilirsin.');
    }
  }

  const sides = [
    {
      key: 'first' as const,
      badge: '1',
      item: items.first,
      count: firstCount,
      idleTone: color.first,
      idleBg: color.firstBg,
      idleBorder: color.firstBorder,
      activeBg: color.firstActive,
      activeInk: color.firstActiveInk,
      scale: firstScale,
    },
    {
      key: 'second' as const,
      badge: '2',
      item: items.second,
      count: secondCount,
      idleTone: color.second,
      idleBg: color.secondBg,
      idleBorder: color.secondBorder,
      activeBg: color.secondActive,
      activeInk: color.secondActiveInk,
      scale: secondScale,
    },
  ];

  return (
    <View style={{ gap: 8 }}>
      {detail && (
        <View style={layout.between}>
          <Text style={layout.section}>{t('İkisi arasında kaldım')}</Text>
          <Text style={layout.small}>{total ? msg('{0} oy', total) : t('Henüz oy yok')}</Text>
        </View>
      )}
      <View style={[layout.row, { alignItems: 'stretch' }]}>
        {sides.map(({ key, badge, item, count, idleTone, idleBg, idleBorder, activeBg, activeInk, scale }) => {
          const picked = mine?.side === key;
          const disabled = closed || busy || (!allowed && !picked);
          const tone = picked ? activeInk : idleTone;
          const titleInk = picked ? activeInk : color.ink;
          return (
            <Animated.View key={key} style={[layout.flex, { transform: [{ scale }] }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={msg('{0} ürününü seç', productTitle(item))}
                accessibilityState={{ selected: picked, disabled }}
                disabled={disabled}
                onPress={() => void tapSide(key)}
                style={({ pressed }) => [
                  {
                    flex: 1,
                    gap: 5,
                    paddingHorizontal: 11,
                    paddingVertical: 10,
                    minHeight: 58,
                    borderWidth: 1.5,
                    borderRadius: 13,
                    borderColor: picked ? activeBg : idleBorder,
                    backgroundColor: picked ? activeBg : idleBg,
                    justifyContent: 'space-between',
                  },
                  pressed && { opacity: 0.78 },
                  disabled && !picked && { opacity: 0.55 },
                ]}
              >
                <View style={layout.between}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: picked ? 'rgba(255,255,255,0.20)' : 'rgba(128,128,128,0.12)',
                    }}
                  >
                    {picked && <Check size={11} color={activeInk} strokeWidth={2.8} />}
                    <Text style={{ fontSize: 11, color: tone, ...strongFace(color) }}>
                      {msg('{0}. ürün', badge)}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 999,
                      minWidth: 24,
                      alignItems: 'center',
                      backgroundColor: picked ? 'rgba(255,255,255,0.20)' : 'rgba(128,128,128,0.12)',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontVariant: ['tabular-nums'], color: tone, ...strongFace(color) }}>
                      {count}
                    </Text>
                  </View>
                </View>
                <View style={{ gap: 2 }}>
                  <Text
                    numberOfLines={detail ? 2 : 1}
                    style={{ fontSize: 14, lineHeight: 19, color: titleInk, ...strongFace(color) }}
                  >
                    {productTitle(item)}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      lineHeight: 16,
                      fontVariant: ['tabular-nums'],
                      color: picked ? 'rgba(255,255,255,0.88)' : tone,
                      ...strongFace(color),
                    }}
                  >
                    {priceLabel(item.price)}
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      {total > 0 && (
        <View style={{ gap: compact ? 3 : 4 }}>
          <View
            accessibilityLabel={msg('%{0} 1. ürün · %{1} 2. ürün', firstPercent, secondPercent)}
            style={{
              height: compact ? 4 : 6,
              flexDirection: 'row',
              borderRadius: 999,
              overflow: 'hidden',
              backgroundColor: color.line,
              gap: 2,
            }}
          >
            {firstCount > 0 && <View style={{ flex: firstCount, backgroundColor: color.firstBar }} />}
            {secondCount > 0 && <View style={{ flex: secondCount, backgroundColor: color.secondBar }} />}
          </View>
          <View style={layout.between}>
            <Text style={[layout.small, { fontSize: compact ? 11 : 12, color: color.first, ...strongFace(color) }]}>
              {msg('%{0} · 1. ürün', firstPercent)}
            </Text>
            <Text style={[layout.small, { fontSize: compact ? 11 : 12 }]}>{msg('{0} oy', total)}</Text>
            <Text style={[layout.small, { fontSize: compact ? 11 : 12, color: color.second, ...strongFace(color) }]}>
              {msg('%{0} · 2. ürün', secondPercent)}
            </Text>
          </View>
        </View>
      )}

      {!closed && allowed && inlinePrompt && mine?.side === inlinePrompt && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 12,
            backgroundColor: color.elevated,
            borderWidth: 1,
            borderColor: color.line,
          }}
        >
          <ActionPill
            icon={MessageSquareText}
            tone={inlinePrompt === 'first' ? 'primary' : 'violet'}
            title={t(mine.reason ? 'Gerekçeni düzenle' : 'Gerekçe veya fotoğraf ekle')}
            onPress={() => openReasonSheet(inlinePrompt)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Kapat')}
            hitSlop={8}
            onPress={() => setInlinePrompt(undefined)}
          >
            <X size={14} color={color.muted} />
          </Pressable>
        </View>
      )}

      {detail && !closed && allowed && mine && !inlinePrompt && (
        <View style={layout.wrap}>
          <ActionPill
            icon={MessageSquareText}
            tone={mine.side === 'first' ? 'primary' : 'violet'}
            active={!!mine.reason}
            title={t(mine.reason ? 'Tercih gerekçeni düzenle' : 'Tercih gerekçesi ekle')}
            onPress={() => openReasonSheet(mine.side)}
          />
        </View>
      )}

      {detail &&
        ballots
          .filter(([, v]) => v.reason || v.image)
          .map(([id, v]) => (
            <View
              key={id}
              style={{
                gap: 6,
                padding: 12,
                borderRadius: 14,
                backgroundColor: color.elevated,
                borderWidth: 1,
                borderColor: color.line,
              }}
            >
              <View style={layout.between}>
                <View style={[layout.wrap, layout.flex, { gap: 6 }]}>
                  <ProfileName compact name={displayName(state.people[id]?.name)} person={state.people[id]} memberId={id} />
                  {!!v.at && <Text style={layout.small}>· {relativeTime(v.at)}</Text>}
                </View>
                <SafetyMenu {...{ state, busy, perform }} subject={id} postId={post.id} compact />
              </View>
              <View
                style={{
                  alignSelf: 'flex-start',
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                  backgroundColor: v.side === 'first' ? color.firstBg : color.secondBg,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    color: v.side === 'first' ? color.first : color.second,
                    ...strongFace(color),
                  }}
                >
                  {productTitle(items[v.side])}
                </Text>
              </View>
              {!!v.reason && <Text style={layout.body}>{v.reason}</Text>}
              <PhotoGallery paths={photoPaths(v)} />
            </View>
          ))}

      {!closed && editingSide && (
        <Sheet title={productTitle(items[editingSide])} close={() => setEditingSide(undefined)}>
          <Text style={layout.green}>{priceLabel(items[editingSide].price)}</Text>
          <Field label={t('Neden bunu seçtin?')} optional value={reason} onChangeText={setReason} multiline maxLength={280} />
          {!!error && <Notice message={error} />}
          <PhotoEditor
            existing={editingSide === mine?.side ? photoPaths(mine) : []}
            photos={photos}
            onChange={setPhotos}
            remove={remove}
            onRemove={setRemove}
          />
          <Button title={t('Tercihimi kaydet')} disabled={busy} onPress={() => void saveDetails(editingSide)} />
          {mine && (
            <Button
              kind="secondary"
              title={t('Tercihimi geri al')}
              disabled={busy}
              onPress={() => void saveDetails(null)}
            />
          )}
        </Sheet>
      )}
    </View>
  );
}
