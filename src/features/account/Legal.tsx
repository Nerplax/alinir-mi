import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ArrowRight,
  Ban,
  Check,
  Circle,
  Ellipsis,
  ExternalLink,
  Flag,
  ShieldCheck,
  Sparkles,
  Tag,
  ThumbsUp,
} from 'lucide-react-native';
import { policyText, policyTitles, policyVersion, type PolicyKind } from '../../../shared/policy';
import { currentLanguage } from '../../i18n/locale';
import { Button, Field, IconButton, LinkButton, SectionTitle, SettingsRow } from '../../components/ui';
import { Sheet } from '../../components/Sheet';
import { strongFace, useTheme, useThemedStyles, type Palette } from '../../design/theme';
import { apiAddress, isStandaloneDemoMode, type Perform } from '../../services/connection';
import type { AppState } from '../../../shared/model';

export function LegalLinks({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<PolicyKind>();
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const lang = currentLanguage();
  const en = lang === 'en';
  const kinds: PolicyKind[] = compact
    ? ['terms', 'privacy', 'rules', 'deletion']
    : ['terms', 'privacy', 'rules', 'deletion', 'support'];

  const openPolicy = (kind: PolicyKind) => {
    if (isStandaloneDemoMode) {
      setViewing(kind);
      return;
    }
    void Linking.openURL(apiAddress + '/legal/' + kind + '?lang=' + lang).catch(() => {});
  };

  const sheet = viewing ? (
    <Sheet title={policyTitles[lang][viewing]} close={() => setViewing(undefined)}>
      <View style={layout.stack}>
        {policyText[lang][viewing].map((paragraph, idx) => (
          <Text key={idx} style={layout.body}>
            {paragraph}
          </Text>
        ))}
        <Text style={layout.small}>{(en ? 'Version ' : 'Sürüm ') + policyVersion}</Text>
      </View>
    </Sheet>
  ) : null;

  if (compact) {
    return (
      <>
        <View style={styles.compactLinks}>
          {kinds.map(kind => (
            <Pressable
              key={kind}
              accessibilityRole="link"
              accessibilityLabel={policyTitles[lang][kind]}
              onPress={() => openPolicy(kind)}
              style={({ pressed }) => [styles.inlineLink, pressed && { opacity: 0.65 }]}
            >
              <Text style={styles.inlineLinkText}>{policyTitles[lang][kind]}</Text>
              <ExternalLink size={12} color={color.primary} />
            </Pressable>
          ))}
        </View>
        {sheet}
      </>
    );
  }

  return (
    <View style={layout.stack}>
      <Button
        kind="secondary"
        icon={ShieldCheck}
        title={en ? 'Legal and support' : 'Sözleşmeler ve destek'}
        onPress={() => setOpen(!open)}
      />
      {open &&
        kinds.map(kind =>
          isStandaloneDemoMode ? (
            <Button key={kind} kind="secondary" title={policyTitles[lang][kind]} onPress={() => setViewing(kind)} />
          ) : (
            <LinkButton key={kind} title={policyTitles[lang][kind]} url={apiAddress + '/legal/' + kind + '?lang=' + lang} />
          ),
        )}
      {sheet}
    </View>
  );
}

export function Welcome({ accept, busy }: { accept: () => void; busy: boolean }) {
  const { layout, color } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const en = currentLanguage() === 'en';

  const highlights = [
    {
      icon: ThumbsUp,
      title: en ? 'Buy / Skip votes & side-by-side polls' : 'Al / Alma oyları ve ikili karşılaştırmalar',
      subtitle: en ? 'Get clear verdicts before spending money.' : 'Harcamadan önce topluluktan net fikir al.',
    },
    {
      icon: Tag,
      title: en ? 'Target price & price drop alerts' : 'Hedef fiyat önerisi ve fiyat takibi',
      subtitle: en ? 'See what price people think is actually fair.' : 'Ürünün ederi ne, düşünce hemen haberin olsun.',
    },
    {
      icon: Sparkles,
      title: en ? 'Real owner notes & 1-month reviews' : 'Gerçek kullanıcı deneyimi ve 1 ay sonrası',
      subtitle: en ? 'Learn who would actually buy it again.' : 'Ürünü gerçekten kullananların yorumlarını gör.',
    },
  ];

  return (
    <View style={layout.stack}>
      <View style={styles.valueCard}>
        <Text accessibilityRole="header" style={styles.heroHeadline}>
          {en ? 'Decide smarter before you buy' : 'Almadan önce topluluğa sor'}
        </Text>
        <Text style={layout.muted}>
          {en
            ? 'Share the product, price, and how you will use it — let real people weigh in.'
            : 'Ürünü, fiyatını ve kullanım amacını paylaş; gerçekten değer mi birlikte karar verelim.'}
        </Text>
        <View style={styles.sampleCard} accessible={false}>
          <View style={layout.between}>
            <Text style={styles.sampleProduct}>Sony WH-1000XM5</Text>
            <View style={styles.samplePricePill}>
              <Text style={styles.samplePrice}>11.490 TL</Text>
            </View>
          </View>
          <Text style={layout.small}>
            {en ? 'Worth it for daily office focus and commuting?' : 'Günlük ofis ve yolculuk için bu fiyata alınır mı?'}
          </Text>
          <View style={styles.sampleTrack}>
            <View style={{ flex: 78, backgroundColor: color.buyBar }} />
            <View style={{ flex: 22, backgroundColor: color.skipBar }} />
          </View>
          <View style={layout.between}>
            <Text style={[layout.small, { color: color.buy, ...strongFace(color) }]}>
              {en ? '78% Buy · 32 votes' : '%78 Al · 32 oy'}
            </Text>
            <Text style={layout.small}>{en ? 'Target: 9.800 TL' : 'Hedef: 9.800 TL'}</Text>
          </View>
        </View>
        <View style={styles.highlights}>
          {highlights.map(({ icon: Icon, title, subtitle }) => (
            <View key={title} style={styles.highlightRow}>
              <View style={styles.highlightBadge}>
                <Icon size={17} color={color.primary} strokeWidth={2.1} />
              </View>
              <View style={layout.flex}>
                <Text style={styles.highlightTitle}>{title}</Text>
                <Text style={layout.small}>{subtitle}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={layout.panel}>
        <SectionTitle icon={ShieldCheck}>{en ? 'Before you start' : 'Başlamadan önce'}</SectionTitle>
        <Text style={layout.muted}>
          {en
            ? 'The Türkiye beta is for people aged 18 and over. After accepting the terms you can browse the feed right away; sign in whenever you want to ask, vote or comment.'
            : 'Türkiye betası 18 yaş ve üzeri üyeler içindir. Koşulları onayladıktan sonra akışı hemen gezebilir; soru sormak, oy vermek veya yorum yazmak istediğinde giriş yapabilirsin.'}
        </Text>
        <Button
          title={en ? 'Accept terms and explore' : 'Koşulları kabul et ve keşfet'}
          icon={ArrowRight}
          onPress={accept}
          disabled={busy}
        />
        <LegalLinks compact />
        <Text style={[layout.small, { textAlign: 'center', opacity: 0.78 }]}>
          {(en ? 'Version ' : 'Sürüm ') + policyVersion}
        </Text>
      </View>
    </View>
  );
}

export function GuestDeletion({ perform, busy }: { perform: Perform; busy: boolean }) {
  const { layout } = useTheme();
  const en = currentLanguage() === 'en';
  const word = en ? 'DELETE' : 'SİL';
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  return (
    <View style={layout.stack}>
      <Button
        kind="secondary"
        title={en ? 'Delete guest data' : 'Misafir verilerimi sil'}
        onPress={() => {
          setOpen(!open);
          setCode('');
        }}
      />
      {open && (
        <>
          <Text style={layout.body}>
            {en ? 'Your profile and contributions will be permanently removed.' : 'Profilin ve paylaşımların kalıcı olarak silinecek.'}
          </Text>
          <Field label={en ? 'Type DELETE to confirm' : 'Onaylamak için SİL yaz'} value={code} onChangeText={setCode} />
          <Button
            title={en ? 'Delete permanently' : 'Kalıcı olarak sil'}
            disabled={busy || code !== word}
            onPress={() => void perform({ type: 'account', op: 'delete', code: 'SİL' })}
          />
        </>
      )}
    </View>
  );
}

const reasons = [
  ['spam', 'Spam veya sahte öneri', 'Spam or fake recommendation'],
  ['abuse', 'Taciz veya nefret', 'Harassment or hate'],
  ['rights', 'Hak ihlali', 'Rights infringement'],
  ['unsafe', 'Güvenlik riski', 'Safety concern'],
  ['other', 'Başka bir neden', 'Other reason'],
] as const;

export function reportReason(id: string) {
  const reason = reasons.find(item => item[0] === id) ?? reasons[4];
  return currentLanguage() === 'en' ? reason[2] : reason[1];
}

export function SafetyMenu({
  subject,
  postId,
  entryId,
  state,
  perform,
  busy,
  compact = false,
  inline = false,
  anchor,
}: {
  subject: string;
  postId?: string;
  entryId?: string;
  state: AppState;
  perform: Perform;
  busy: boolean;
  compact?: boolean;
  inline?: boolean;
  anchor?: (trigger: ReactNode) => ReactNode;
}) {
  const { layout, color } = useTheme();
  const en = currentLanguage() === 'en';
  const [page, setPage] = useState<'actions' | 'report' | 'block' | 'sent'>();
  const [reason, setReason] = useState('');
  if (state.me.id === subject) return anchor?.(null) ?? null;
  const title = en ? 'Report or block' : 'Bildir veya engelle';
  const close = () => {
    setPage(undefined);
    setReason('');
  };
  const options =
    page === 'actions' ? (
      <View>
        <SettingsRow icon={Flag} title={en ? 'Report' : 'Bildir'} onPress={() => setPage('report')} />
        <View style={layout.divider} />
        <SettingsRow icon={Ban} title={en ? 'Block this user' : 'Bu kullanıcıyı engelle'} onPress={() => setPage('block')} />
      </View>
    ) : page === 'report' ? (
      <>
        <View accessibilityRole="radiogroup">
          {reasons.map(([id, tr, eng], index) => (
            <View key={id}>
              {index > 0 && <View style={layout.divider} />}
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: reason === id }}
                onPress={() => setReason(id)}
                style={[layout.row, { minHeight: 48, paddingVertical: 8 }]}
              >
                <Text style={[layout.body, layout.flex]}>{en ? eng : tr}</Text>
                {reason === id ? <Check size={19} color={color.primary} /> : <Circle size={18} color={color.muted} />}
              </Pressable>
            </View>
          ))}
        </View>
        <Button
          title={en ? 'Send report' : 'Bildirimi gönder'}
          disabled={busy || !reason}
          onPress={async () => {
            if (await perform({ type: 'report', subject, postId, entryId, reason })) setPage('sent');
          }}
        />
      </>
    ) : page === 'block' ? (
      <>
        <Text style={layout.body}>
          {en ? 'Hide this user and their contributions?' : 'Bu kullanıcı ve paylaşımları gizlensin mi?'}
        </Text>
        <Button
          title={en ? 'Block this user' : 'Bu kullanıcıyı engelle'}
          disabled={busy}
          onPress={async () => {
            if (await perform({ type: 'block', subject, enabled: true })) close();
          }}
        />
      </>
    ) : (
      <Text style={layout.body} accessibilityLiveRegion="polite">
        {en ? 'Report received for review.' : 'Bildirimin inceleme için kaydedildi.'}
      </Text>
    );
  const trigger = compact ? (
    <IconButton compact largeTarget label={title} icon={Ellipsis} onPress={() => (page ? close() : setPage('actions'))} />
  ) : (
    <SettingsRow icon={Flag} title={title} onPress={() => (page ? close() : setPage('actions'))} />
  );
  return (
    <>
      {anchor ? anchor(trigger) : trigger}
      {page &&
        (inline ? (
          <View style={[layout.stack, { padding: 12, backgroundColor: color.paper, borderRadius: 12 }]}>
            {options}
            <Button kind="secondary" title={en ? 'Close' : 'Kapat'} onPress={close} />
          </View>
        ) : (
          <Sheet title={page === 'report' ? (en ? 'Report reason' : 'Bildirme nedeni') : title} close={close}>
            {options}
          </Sheet>
        ))}
    </>
  );
}

export function BlockedUsers({ state, perform, busy }: { state: AppState; perform: Perform; busy: boolean }) {
  const ids = state.me.blocked ?? [];
  const { layout } = useTheme();
  const en = currentLanguage() === 'en';
  if (!ids.length) return null;
  return (
    <View style={layout.panel}>
      <Text style={layout.heading}>{en ? 'Blocked users' : 'Engellenen kullanıcılar'}</Text>
      {ids.map(id => (
        <Button
          kind="secondary"
          key={id}
          title={(state.people[id]?.name ?? id) + ' · ' + (en ? 'Unblock' : 'Engeli kaldır')}
          disabled={busy}
          onPress={() => void perform({ type: 'block', subject: id, enabled: false })}
        />
      ))}
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    valueCard: {
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: 18,
      backgroundColor: color.paper,
      padding: 18,
      gap: 10,
    },
    heroHeadline: {
      fontSize: 22,
      lineHeight: 28,
      letterSpacing: -0.5,
      color: color.ink,
      ...strongFace(color, '800'),
    },
    sampleCard: {
      marginTop: 4,
      padding: 13,
      borderRadius: 14,
      backgroundColor: color.elevated,
      borderWidth: 1,
      borderColor: color.lineStrong,
      gap: 7,
    },
    sampleProduct: {
      fontSize: 15,
      lineHeight: 20,
      color: color.ink,
      ...strongFace(color),
    },
    samplePricePill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: color.tint,
    },
    samplePrice: {
      fontSize: 13,
      lineHeight: 17,
      color: color.primary,
      fontVariant: ['tabular-nums'],
      ...strongFace(color),
    },
    sampleTrack: {
      height: 5,
      flexDirection: 'row',
      borderRadius: 999,
      overflow: 'hidden',
      gap: 2,
    },
    highlights: {
      marginTop: 6,
      gap: 12,
    },
    highlightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    highlightBadge: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: color.tint,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    highlightTitle: {
      fontSize: 14,
      lineHeight: 19,
      color: color.ink,
      ...strongFace(color),
    },
    compactLinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingTop: 2,
    },
    inlineLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 8,
      minHeight: 36,
      borderRadius: 8,
      backgroundColor: color.tint,
    },
    inlineLinkText: {
      fontSize: 12,
      lineHeight: 16,
      color: color.primary,
      ...strongFace(color),
    },
  });
