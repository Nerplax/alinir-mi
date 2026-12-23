import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { AlertCircle, AtSign, Check, Clock } from 'lucide-react-native';
import {
  normalizeUsername,
  USERNAME_MAX,
  usernameCooldownRemainingDays,
  validateUsername,
} from '../../shared/username';
import { regularFace, strongFace, useTheme, useThemedStyles, type Palette } from '../design/theme';
import { msg, systemMessage, t } from '../i18n/locale';
import type { CheckUsername } from '../services/connection';

type Status =
  | { kind: 'idle' }
  | { kind: 'unchanged' }
  | { kind: 'locked'; days: number }
  | { kind: 'checking' }
  | { kind: 'available'; normalized: string }
  | { kind: 'invalid'; message: string };

export function UsernameField({
  value,
  onChangeText,
  currentUsername,
  usernameChangedAt,
  checkUsername,
  onValidityChange,
  showCooldownHint = false,
}: {
  value: string;
  onChangeText: (next: string) => void;
  currentUsername?: string;
  usernameChangedAt?: number;
  checkUsername?: CheckUsername;
  onValidityChange?: (valid: boolean) => void;
  showCooldownHint?: boolean;
}) {
  const { color, layout } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const remainingDays = usernameCooldownRemainingDays(usernameChangedAt);
  const locked = remainingDays > 0 && Boolean(currentUsername);

  useEffect(() => {
    if (locked) {
      setStatus({ kind: 'locked', days: remainingDays });
      onValidityChange?.(true);
      return;
    }
    const normalized = normalizeUsername(value);
    if (!normalized) {
      setStatus({ kind: 'idle' });
      onValidityChange?.(false);
      return;
    }
    if (currentUsername && normalized === currentUsername) {
      setStatus({ kind: 'unchanged' });
      onValidityChange?.(true);
      return;
    }
    const local = validateUsername(normalized);
    if (!local.ok) {
      setStatus({ kind: 'invalid', message: systemMessage(local.message) });
      onValidityChange?.(false);
      return;
    }
    if (!checkUsername) {
      setStatus({ kind: 'available', normalized: local.normalized });
      onValidityChange?.(true);
      return;
    }

    setStatus({ kind: 'checking' });
    onValidityChange?.(false);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void checkUsername(local.normalized, controller.signal)
        .then(res => {
          if (controller.signal.aborted) return;
          if (res.available) {
            setStatus({ kind: 'available', normalized: res.normalized || local.normalized });
            onValidityChange?.(true);
          } else {
            setStatus({
              kind: 'invalid',
              message: systemMessage(res.reason || 'Bu kullanıcı adı zaten alınmış.'),
            });
            onValidityChange?.(false);
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          // If transient network failure occurs, allow form submit to perform authoritative server check.
          setStatus({ kind: 'idle' });
          onValidityChange?.(true);
        });
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, currentUsername, locked, remainingDays, checkUsername, onValidityChange]);

  const borderColor =
    status.kind === 'invalid'
      ? color.skip
      : status.kind === 'available'
        ? color.scoreHigh
        : focused
          ? color.primary
          : color.lineStrong;

  return (
    <View style={{ gap: 6 }}>
      <View style={layout.row}>
        <AtSign size={15} color={focused ? color.primary : color.muted} strokeWidth={2} />
        <Text style={[styles.label, focused && { color: color.ink }]}>{t('Kullanıcı adı')}</Text>
      </View>

      <View
        style={[
          styles.inputWrap,
          { borderColor },
          locked && { opacity: 0.72, backgroundColor: color.elevated },
        ]}
      >
        <Text style={[styles.prefix, { color: focused ? color.primary : color.muted }]} accessible={false}>
          @
        </Text>
        <TextInput
          accessibilityLabel={t('Kullanıcı adı')}
          editable={!locked}
          value={locked ? currentUsername ?? '' : value}
          onChangeText={raw => onChangeText(raw.replace(/^@+/, '').replace(/\s+/g, '').toLowerCase())}
          placeholder={t('kullanici_adi')}
          placeholderTextColor={color.muted}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          maxLength={USERNAME_MAX}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { color: color.ink }]}
        />
        {status.kind === 'checking' && <ActivityIndicator size="small" color={color.primary} />}
        {status.kind === 'available' && <Check size={16} color={color.scoreHigh} strokeWidth={2.5} />}
        {status.kind === 'invalid' && <AlertCircle size={16} color={color.skip} strokeWidth={2.2} />}
        {status.kind === 'locked' && <Clock size={15} color={color.muted} strokeWidth={2} />}
      </View>

      <View style={styles.statusRow} accessibilityLiveRegion="polite">
        {status.kind === 'checking' && (
          <Text style={layout.small}>{t('Kullanıcı adı kontrol ediliyor…')}</Text>
        )}
        {status.kind === 'available' && (
          <Text style={[layout.small, { color: color.scoreHigh, ...strongFace(color, '600') }]}>
            {msg('@{0} kullanılabilir', status.normalized)}
          </Text>
        )}
        {status.kind === 'invalid' && (
          <Text accessibilityRole="alert" style={[layout.small, { color: color.skip }]}>
            {status.message}
          </Text>
        )}
        {status.kind === 'locked' && (
          <Text style={layout.small}>
            {msg('Kullanıcı adını 14 günde bir değiştirebilirsin. {0} gün sonra tekrar değiştirebilirsin.', status.days)}
          </Text>
        )}
        {(status.kind === 'idle' || status.kind === 'unchanged') && (
          <Text style={layout.small}>
            {showCooldownHint
              ? t(
                  usernameChangedAt
                    ? 'Kullanıcı adını 14 günde bir değiştirebilirsin.'
                    : 'İlk değişiklikten sonra kullanıcı adını 14 günde bir değiştirebilirsin.',
                )
              : t('3–20 karakter · küçük harf, rakam, nokta ve alt çizgi')}
          </Text>
        )}
      </View>
    </View>
  );
}

const makeStyles = (color: Palette) =>
  StyleSheet.create({
    label: { fontSize: 13, lineHeight: 18, color: color.muted, ...strongFace(color, '600') },
    inputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 46,
      borderRadius: 12,
      borderWidth: 1,
      backgroundColor: color.paper,
      paddingHorizontal: 13,
      gap: 6,
    },
    prefix: {
      fontSize: 16,
      lineHeight: 20,
      ...strongFace(color, '700'),
    },
    input: {
      flex: 1,
      minWidth: 0,
      fontSize: 15,
      lineHeight: 20,
      paddingVertical: 10,
      ...regularFace(color),
    },
    statusRow: {
      minHeight: 18,
      justifyContent: 'center',
    },
  });
