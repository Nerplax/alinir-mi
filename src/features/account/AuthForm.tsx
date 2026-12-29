import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, Text } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { KeyRound, LockKeyhole, LogIn, Mail, UserRound } from 'lucide-react-native';
import type { AccountAction, Profile } from '../../../shared/model';
import { normalizeUsername } from '../../../shared/username';
import type { CheckUsername, Perform } from '../../services/connection';
import { currentLanguage, t } from '../../i18n/locale';
import { strongFace, useTheme } from '../../design/theme';
import { Button, Field, SegmentedControl } from '../../components/ui';
import { UsernameField } from '../../components/UsernameField';

WebBrowser.maybeCompleteAuthSession();

function googleRedirectUri(): string | undefined {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}/` : undefined;
  }
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    const hostUri = Constants.expoConfig?.hostUri;
    if (hostUri) return `exp://${hostUri}/--/auth/google`;
  }
  return 'alinirmi://auth/google';
}

function extractGoogleCode(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.searchParams.get('code')?.trim() || null;
  } catch {
    return null;
  }
}

export function AuthForm({
  me,
  busy,
  perform,
  checkUsername,
}: {
  me: Profile;
  busy: boolean;
  perform: Perform;
  checkUsername?: CheckUsername;
}) {
  const { layout, dark, color } = useTheme();
  const [mode, setMode] = useState<'register' | 'login' | 'reset' | 'emailReset'>('login');
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameValid, setUsernameValid] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [googleUrl, setGoogleUrl] = useState('');
  const [googleWorking, setGoogleWorking] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleWorking, setAppleWorking] = useState(false);
  const [appleError, setAppleError] = useState(false);
  const applePending = useRef(false);
  const googlePending = useRef(false);

  const appleEnabled =
    Platform.OS === 'ios' && me.appleReady && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
  const showApple = appleEnabled && appleAvailable;
  const showGoogle = me.googleReady && (Platform.OS !== 'ios' || showApple);
  const resetting = mode === 'reset' || mode === 'emailReset';

  useEffect(() => {
    if (!appleEnabled) return;
    let active = true;
    void AppleAuthentication.isAvailableAsync()
      .then(available => {
        if (active) setAppleAvailable(available);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [appleEnabled]);

  useEffect(() => {
    if (!googleUrl || Platform.OS === 'web') return;
    const sub = Linking.addEventListener('url', event => {
      const returnedCode = extractGoogleCode(event.url);
      if (returnedCode && !googlePending.current) {
        void run({ type: 'account', op: 'googleFinish', code: returnedCode });
      }
    });
    return () => sub.remove();
  }, [googleUrl]);

  async function run(action: AccountAction) {
    const reply = await perform(action);
    if (!reply) return;
    if (reply.googleUrl) {
      setGoogleUrl(reply.googleUrl);
      if (Platform.OS !== 'web') void Linking.openURL(reply.googleUrl).catch(() => {});
      return;
    }
    setGoogleUrl('');
    setPassword('');
    setCode('');
    setEmail('');
    setName('');
    setUsername('');
  }

  async function signInWithGoogle() {
    if (busy || appleWorking || googlePending.current) return;
    googlePending.current = true;
    setGoogleWorking(true);
    try {
      const redirectUri = googleRedirectUri();
      const start = await perform({
        type: 'account',
        op: 'googleStart',
        language: currentLanguage(),
        redirectUri,
      });
      if (!start?.googleUrl) return;
      if (redirectUri) {
        try {
          const result = await WebBrowser.openAuthSessionAsync(start.googleUrl, redirectUri);
          if (result.type === 'success' && result.url) {
            const returnedCode = extractGoogleCode(result.url);
            if (returnedCode) {
              await run({ type: 'account', op: 'googleFinish', code: returnedCode });
              return;
            }
          }
          if (result.type === 'cancel' || result.type === 'dismiss') return;
        } catch {
          // Fall back to external browser + verification code if in-app session fails.
        }
      }
      setGoogleUrl(start.googleUrl);
      if (Platform.OS !== 'web') void Linking.openURL(start.googleUrl).catch(() => {});
    } finally {
      googlePending.current = false;
      setGoogleWorking(false);
    }
  }

  async function sendEmailCode() {
    const reply = await perform({ type: 'account', op: 'emailResetStart', email, language: currentLanguage() });
    if (reply) setEmailCodeSent(true);
  }

  async function signInWithApple() {
    if (busy || applePending.current) return;
    applePending.current = true;
    setAppleWorking(true);
    setAppleError(false);
    try {
      const start = await perform({ type: 'account', op: 'appleStart' });
      if (!start?.appleChallenge) return;
      const challenge = start.appleChallenge;
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        ],
        state: challenge,
        nonce: challenge,
      });
      if (credential.state !== challenge || !credential.authorizationCode) {
        setAppleError(true);
        return;
      }
      await run({
        type: 'account',
        op: 'appleFinish',
        challenge,
        code: credential.authorizationCode,
        name: [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' '),
      });
    } catch (error) {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED')) {
        setAppleError(true);
      }
    } finally {
      applePending.current = false;
      setAppleWorking(false);
    }
  }

  return (
    <>
      <Text accessibilityRole="header" style={layout.title}>
        {t(mode === 'login' ? 'Giriş yap' : mode === 'register' ? 'Hesap aç' : 'Şifreni yenile')}
      </Text>
      <SegmentedControl
        label={t('Hesap')}
        value={mode === 'register' ? 'register' : 'login'}
        onChange={value => {
          setMode(value);
          setEmailCodeSent(false);
          setPassword('');
          setCode('');
          setGoogleUrl('');
          setAppleError(false);
        }}
        items={[
          { value: 'login', label: t('Giriş yap') },
          { value: 'register', label: t('Kayıt ol') },
        ]}
      />
      {mode === 'register' && (
        <>
          <Field icon={UserRound} label={t('İsim')} value={name} onChangeText={setName} maxLength={40} />
          <UsernameField
            value={username}
            onChangeText={setUsername}
            checkUsername={checkUsername}
            onValidityChange={setUsernameValid}
          />
        </>
      )}
      <Field
        label={t('E-posta adresi')}
        icon={Mail}
        value={email}
        onChangeText={value => {
          setEmail(value);
          if (emailCodeSent) {
            setEmailCodeSent(false);
            setCode('');
          }
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {resetting && me.emailRecoveryReady && (
        <SegmentedControl
          label={t('Şifreni yenile')}
          value={mode === 'emailReset' ? 'emailReset' : 'reset'}
          onChange={next => {
            setMode(next);
            setCode('');
          }}
          items={[
            { value: 'emailReset', label: t('E-posta koduyla') },
            { value: 'reset', label: t('Kurtarma anahtarıyla') },
          ]}
        />
      )}
      {mode === 'emailReset' && (
        <>
          <Button
            title={t(emailCodeSent ? 'Kodu tekrar iste' : 'E-posta kodu iste')}
            icon={Mail}
            kind="secondary"
            disabled={busy || !email.includes('@')}
            onPress={() => void sendEmailCode()}
          />
          {emailCodeSent && (
            <Text style={layout.small}>{t('E-posta bu yöntem için doğrulanmışsa bir kod alacaksın.')}</Text>
          )}
        </>
      )}
      {(mode === 'reset' || (mode === 'emailReset' && emailCodeSent)) && (
        <Field
          label={t(mode === 'reset' ? 'Kurtarma anahtarı' : '6 haneli doğrulama kodu')}
          placeholder={mode === 'emailReset' ? '000000' : undefined}
          value={code}
          onChangeText={setCode}
          keyboardType={mode === 'emailReset' ? 'number-pad' : 'default'}
          autoComplete={mode === 'emailReset' ? 'one-time-code' : undefined}
          textContentType={mode === 'emailReset' ? 'oneTimeCode' : undefined}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={mode === 'emailReset' ? 8 : 40}
        />
      )}
      {(mode !== 'emailReset' || emailCodeSent) && (
        <>
          <Field
            label={resetting ? t('Yeni şifre') : t('Şifre')}
            icon={LockKeyhole}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            maxLength={128}
            placeholder={mode === 'login' ? undefined : t('En az 8 karakter')}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            title={
              mode === 'register'
                ? t('Hesabı oluştur')
                : resetting
                  ? t('Şifreyi yenile')
                  : t('Hesaba giriş yap')
            }
            disabled={
              busy ||
              appleWorking ||
              googleWorking ||
              (mode === 'register' && (!name.trim() || !usernameValid)) ||
              (mode === 'emailReset' && (code.replace(/\D/g, '').length < 6 || password.length < 8))
            }
            icon={mode === 'login' ? LogIn : mode === 'register' ? UserRound : KeyRound}
            onPress={() =>
              void run({
                type: 'account',
                op: mode === 'emailReset' ? 'emailResetFinish' : mode,
                email,
                password,
                name,
                ...(mode === 'register'
                  ? {
                      username: normalizeUsername(username),
                      language: currentLanguage(),
                      ...(me.emailRecoveryReady ? { sendVerifyEmail: true } : {}),
                    }
                  : {}),
                code,
              })
            }
          />
        </>
      )}
      {mode === 'login' && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setMode(me.emailRecoveryReady ? 'emailReset' : 'reset');
            setEmailCodeSent(false);
            setPassword('');
            setGoogleUrl('');
          }}
          style={{ alignSelf: 'flex-end', paddingVertical: 6 }}
        >
          <Text style={layout.green}>{t('Şifremi unuttum')}</Text>
        </Pressable>
      )}
      {showApple && !resetting && !googleUrl && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            dark
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={12}
          style={{ width: '100%', height: 46, opacity: appleWorking ? 0.55 : 1 }}
          onPress={() => void signInWithApple()}
        />
      )}
      {appleError && (
        <Text accessibilityRole="alert" style={layout.small}>
          {t('Apple hesabı doğrulanamadı. Tekrar dene.')}
        </Text>
      )}
      {showGoogle &&
        !resetting &&
        (googleUrl ? (
          <>
            <Button
              title={t('Google giriş sayfasını aç')}
              onPress={() => void Linking.openURL(googleUrl).catch(() => {})}
            />
            <Text style={layout.small}>{t('Tarayıcıda gösterilen kodu buraya yaz.')}</Text>
            <Field label={t('Google onay kodu')} value={code} onChangeText={setCode} autoCapitalize="characters" />
            <Button
              title={t('Google girişini tamamla')}
              disabled={busy}
              onPress={() => void run({ type: 'account', op: 'googleFinish', code })}
            />
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy || appleWorking || googleWorking}
            onPress={() => void signInWithGoogle()}
            style={({ pressed }) => ({
              minHeight: 46,
              borderWidth: 1,
              borderColor: '#747775',
              borderRadius: 12,
              backgroundColor: '#fff',
              paddingHorizontal: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              opacity: pressed || busy || appleWorking || googleWorking ? 0.6 : 1,
            })}
          >
            <Image
              accessible={false}
              source={require('../../../assets/google-sign-in.png')}
              resizeMode="contain"
              style={{ width: 20, height: 20 }}
            />
            <Text style={{ color: '#1F1F1F', fontSize: 14, lineHeight: 20, ...strongFace(color, '600'), flexShrink: 1 }}>
              {t(googleWorking ? 'Google girişi tamamlanıyor…' : 'Google ile devam et')}
            </Text>
          </Pressable>
        ))}
    </>
  );
}
