import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import { Check, KeyRound, LockKeyhole, LogOut, Mail, ShieldCheck, Trash2 } from 'lucide-react-native';
import type { AccountAction, Profile } from '../../../shared/model';
import type { CheckUsername, Perform } from '../../services/connection';
import { currentLanguage, displayName, t } from '../../i18n/locale';
import { strongFace, useTheme } from '../../design/theme';
import {
  Avatar,
  Button,
  Field,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
  SettingsSectionLabel,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { AuthForm } from './AuthForm';

export function RecoveryNotice({ recovery, dismissRecovery }: { recovery: string; dismissRecovery: () => void }) {
  const { layout, color } = useTheme();
  return (
    <View style={[layout.panel, { backgroundColor: color.primarySoft, borderColor: color.primary }]}>
      <View style={layout.row}>
        <ShieldCheck size={19} color={color.primary} />
        <Text style={[layout.heading, layout.flex]}>{t('Kurtarma anahtarını sakla')}</Text>
      </View>
      <Text selectable style={layout.heading}>
        {recovery}
      </Text>
      <Text style={layout.small}>{t('Şifreni unutursan bu tek kullanımlık anahtarla yenileyebilirsin.')}</Text>
      <Button kind="secondary" title={t('Anahtarı kaydettim')} onPress={dismissRecovery} />
    </View>
  );
}

export function AccountPanel({
  me,
  busy,
  perform,
  checkUsername,
  recovery,
  dismissRecovery,
}: {
  me: Profile;
  busy: boolean;
  perform: Perform;
  checkUsername?: CheckUsername;
  recovery: string;
  dismissRecovery: () => void;
}) {
  const { layout, color } = useTheme();
  const toast = useToast();
  const [verifying, setVerifying] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [remove, setRemove] = useState(false);
  const [changing, setChanging] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');

  async function run(action: AccountAction) {
    const reply = await perform(action);
    if (!reply) return false;
    setPassword('');
    setCode('');
    setRemove(false);
    setChanging(false);
    setNewPassword('');
    setRepeatPassword('');
    return true;
  }

  async function sendEmailVerifyCode() {
    const reply = await perform({ type: 'account', op: 'emailVerifyStart', email: '', language: currentLanguage() });
    if (reply) setVerifying(true);
  }

  if (!me.account) {
    return (
      <View style={layout.panel}>
        {!!recovery && <RecoveryNotice recovery={recovery} dismissRecovery={dismissRecovery} />}
        <AuthForm me={me} busy={busy} perform={perform} checkUsername={checkUsername} />
      </View>
    );
  }

  const providerLabel =
    me.account.provider === 'google' ? 'Google' : me.account.provider === 'apple' ? 'Apple' : t('E-posta');
  const needsEmailVerify = me.account.provider === 'password' && !me.account.emailVerified && me.emailRecoveryReady;

  return (
    <View style={layout.stack}>
      {!!recovery && <RecoveryNotice recovery={recovery} dismissRecovery={dismissRecovery} />}
      <SettingsGroup>
        <View style={[layout.row, { padding: 15, gap: 13 }]}>
          <Avatar large name={displayName(me.name)} image={me.avatar} />
          <View style={[layout.flex, { gap: 3, minWidth: 0 }]}>
            <Text numberOfLines={1} style={layout.section}>
              {displayName(me.name)}
            </Text>
            {!!me.username && (
              <Text numberOfLines={1} style={[layout.small, { color: color.primary, ...strongFace(color, '600') }]}>
                @{me.username}
              </Text>
            )}
            <Text numberOfLines={1} style={layout.small}>
              {me.account.email}
            </Text>
            <View style={[layout.wrap, { gap: 6, paddingTop: 3 }]}>
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                  backgroundColor: color.elevated,
                  borderWidth: 1,
                  borderColor: color.line,
                }}
              >
                <Text style={[layout.small, { color: color.ink, ...strongFace(color, '600') }]}>{providerLabel}</Text>
              </View>
              {me.account.provider === 'password' && me.account.emailVerified && (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: color.scoreHighBg,
                  }}
                >
                  <Check size={11} color={color.scoreHigh} strokeWidth={2.7} />
                  <Text style={[layout.small, { color: color.scoreHigh, ...strongFace(color) }]}>
                    {t('E-posta doğrulandı')}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </SettingsGroup>

      {me.account.provider === 'password' && (
        <View style={{ gap: 8 }}>
          <SettingsSectionLabel>{t('Güvenlik')}</SettingsSectionLabel>
          <SettingsGroup>
            {needsEmailVerify && (
              <>
                <SettingsRow
                  grouped
                  icon={Mail}
                  title={t('E-postayı doğrula')}
                  expanded={verifying}
                  onPress={() => {
                    if (!verifying && !busy) void sendEmailVerifyCode();
                    else setVerifying(false);
                  }}
                />
                {verifying && (
                  <View style={[layout.stack, { paddingHorizontal: 14, paddingBottom: 14 }]}>
                    <Text style={layout.small}>{t('E-postana gelen doğrulama kodunu gir.')}</Text>
                    <Field
                      label={t('6 haneli doğrulama kodu')}
                      placeholder="000000"
                      value={verifyCode}
                      onChangeText={setVerifyCode}
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                      autoCorrect={false}
                      maxLength={8}
                    />
                    <Button
                      title={t('E-postayı doğrula')}
                      disabled={busy || verifyCode.replace(/\D/g, '').length < 6}
                      onPress={() => void perform({ type: 'account', op: 'emailVerifyFinish', code: verifyCode })}
                    />
                    <Button
                      title={t('Kodu tekrar iste')}
                      kind="secondary"
                      disabled={busy}
                      onPress={() => void sendEmailVerifyCode()}
                    />
                  </View>
                )}
                <SettingsInsetDivider />
              </>
            )}

            <SettingsRow
              grouped
              title={t('Şifre değiştir')}
              subtitle={t('Diğer cihazlardaki oturumlar kapatılır')}
              icon={KeyRound}
              expanded={changing}
              onPress={() => {
                setChanging(!changing);
                setRemove(false);
                setPassword('');
                setNewPassword('');
                setRepeatPassword('');
              }}
            />
            {changing && (
              <View style={[layout.stack, { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 4 }]}>
                <Field
                  icon={LockKeyhole}
                  label={t('Mevcut şifre')}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="current-password"
                  maxLength={128}
                />
                <Field
                  icon={LockKeyhole}
                  label={t('Yeni şifre')}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  autoComplete="new-password"
                  maxLength={128}
                />
                <Field
                  label={t('Yeni şifreyi tekrar yaz')}
                  value={repeatPassword}
                  onChangeText={setRepeatPassword}
                  secureTextEntry
                  maxLength={128}
                />
                {!!repeatPassword && repeatPassword !== newPassword && (
                  <Text style={[layout.small, { color: color.rust }]}>{t('Şifreler eşleşmiyor.')}</Text>
                )}
                <Button
                  title={t('Şifreyi kaydet')}
                  icon={KeyRound}
                  disabled={busy || password.length < 8 || newPassword.length < 8 || repeatPassword !== newPassword}
                  onPress={async () => {
                    Keyboard.dismiss();
                    if (
                      await run({
                        type: 'account',
                        op: 'changePassword',
                        currentPassword: password,
                        password: newPassword,
                      })
                    ) {
                      toast(t('Şifren güncellendi.'));
                    }
                  }}
                />
              </View>
            )}
          </SettingsGroup>
        </View>
      )}

      <View style={{ gap: 8 }}>
        <SettingsSectionLabel>{t('Oturum')}</SettingsSectionLabel>
        <SettingsGroup>
          <SettingsRow
            grouped
            hideChevron
            icon={LogOut}
            title={t('Çıkış yap')}
            onPress={() => {
              if (!busy) void run({ type: 'account', op: 'logout' });
            }}
          />
          <SettingsInsetDivider />
          <SettingsRow
            grouped
            icon={Trash2}
            tone="danger"
            title={t('Hesabımı sil')}
            expanded={remove}
            onPress={() => {
              setRemove(!remove);
              setChanging(false);
            }}
          />
          {remove && (
            <View style={[layout.stack, { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 4 }]}>
              <Text style={layout.muted}>
                {t('Profilin, soruların, bu sorulardaki yanıtlar ve diğer katkıların kalıcı olarak silinecek.')}
              </Text>
              <Field label={t('Onaylamak için SİL yaz')} value={code} onChangeText={setCode} />
              <Button
                kind="danger"
                icon={Trash2}
                title={t('Kalıcı olarak sil')}
                disabled={busy || code !== t('SİL')}
                onPress={() => void run({ type: 'account', op: 'delete', code: code === t('SİL') ? 'SİL' : code })}
              />
            </View>
          )}
        </SettingsGroup>
      </View>
    </View>
  );
}
