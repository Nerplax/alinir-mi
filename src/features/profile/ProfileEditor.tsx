import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import { Check, Mail, Shapes, UserRound } from 'lucide-react-native';
import { ageGroups, categories, genders, type Profile } from '../../../shared/model';
import { normalizeUsername, usernameCooldownRemainingDays } from '../../../shared/username';
import { Choices } from '../../components/ChoiceGroup';
import { PhotoEditor, type PickedPhoto } from '../../components/PhotoField';
import { UsernameField } from '../../components/UsernameField';
import {
  Button,
  CategoryIcon,
  Field,
  SectionHeading,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsRow,
  SettingsSectionLabel,
  SurfaceCard,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useTheme } from '../../design/theme';
import { currentLanguage, t } from '../../i18n/locale';
import type { CheckUsername, Perform } from '../../services/connection';
import { alphabetic, PickerRow } from '../discovery/CatalogPicker';

export function ProfileEditor({
  me,
  busy,
  perform,
  checkUsername,
  onSaved,
  intro = false,
}: {
  me: Profile;
  busy: boolean;
  perform: Perform;
  checkUsername?: CheckUsername;
  onSaved?: () => void;
  intro?: boolean;
}) {
  const { color, layout } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(me.name);
  const [username, setUsername] = useState(me.username ?? '');
  const [usernameValid, setUsernameValid] = useState(true);
  const [verifyCode, setVerifyCode] = useState('');
  const [gender, setGender] = useState(me.gender);
  const [age, setAge] = useState(me.age);
  const [interests, setInterests] = useState(me.interests);
  const [publicInfo, setPublicInfo] = useState(me.shareDemographics === true);
  const [avatar, setAvatar] = useState<PickedPhoto[]>([]);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [interestList, setInterestList] = useState(false);

  const normalizedUsername = normalizeUsername(username);
  const usernameLocked = usernameCooldownRemainingDays(me.usernameChangedAt) > 0 && Boolean(me.username);
  const usernameChanged = !usernameLocked && normalizedUsername !== (me.username ?? '');
  const dirty =
    name.trim() !== me.name ||
    usernameChanged ||
    gender !== me.gender ||
    age !== me.age ||
    publicInfo !== (me.shareDemographics === true) ||
    interests.length !== me.interests.length ||
    interests.some(value => !me.interests.includes(value)) ||
    !!avatar.length ||
    removeAvatar;

  async function save(skip = false) {
    Keyboard.dismiss();
    const profile = skip
      ? {
          name: me.name,
          gender: me.gender,
          age: me.age,
          interests: me.interests,
          shareDemographics: me.shareDemographics === true,
        }
      : {
          name,
          ...(usernameChanged ? { username: normalizedUsername } : {}),
          gender,
          age,
          interests,
          shareDemographics: publicInfo,
        };
    const reply = await perform({
      type: 'profile',
      profile,
      photo: skip ? undefined : avatar[0]?.data,
      removePhoto: !skip && removeAvatar,
    });
    if (reply) onSaved?.();
  }

  return (
    <KeyboardAvoidingView
      style={layout.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[layout.stack, { paddingBottom: 18 }]}
      >
        {intro ? (
          <>
            <Text accessibilityRole="header" style={layout.title}>
              {t('Sana uygun soruları bul')}
            </Text>
            <Text style={layout.muted}>
              {t('Kullanıcı adını şimdi belirleyebilir veya tercihlerini istediğin zaman profilden değiştirebilirsin.')}
            </Text>
            <View style={{ gap: 8 }}>
              <SectionHeading>{t('Profil')}</SectionHeading>
              <SurfaceCard style={{ gap: 14 }}>
                <Field icon={UserRound} label={t('İsim')} value={name} onChangeText={setName} maxLength={40} />
                <UsernameField
                  value={username}
                  onChangeText={setUsername}
                  currentUsername={me.username}
                  usernameChangedAt={me.usernameChangedAt}
                  checkUsername={checkUsername}
                  onValidityChange={setUsernameValid}
                  showCooldownHint
                />
              </SurfaceCard>
            </View>
            {me.account?.provider === 'password' && me.emailRecoveryReady && !me.account.emailVerified && (
              <SurfaceCard style={{ gap: 10 }}>
                <SectionHeading icon={Mail}>{t('E-postayı doğrula')}</SectionHeading>
                <Text style={layout.small}>
                  {t('Doğrulama kodu e-posta adresine gönderildi. İstediğin zaman ayarlardan da doğrulayabilirsin.')}
                </Text>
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
                <View style={layout.row}>
                  <View style={layout.flex}>
                    <Button
                      title={t('Kodu doğrula')}
                      disabled={busy || verifyCode.replace(/\D/g, '').length < 6}
                      onPress={async () => {
                        Keyboard.dismiss();
                        const reply = await perform({ type: 'account', op: 'emailVerifyFinish', code: verifyCode });
                        if (reply?.state?.me.account?.emailVerified || reply?.me?.account?.emailVerified) {
                          setVerifyCode('');
                          toast(t('E-posta adresin doğrulandı.'));
                        }
                      }}
                    />
                  </View>
                  <Button
                    kind="secondary"
                    title={t('Kodu tekrar iste')}
                    disabled={busy}
                    onPress={() =>
                      void perform({ type: 'account', op: 'emailVerifyStart', email: '', language: currentLanguage() })
                    }
                  />
                </View>
              </SurfaceCard>
            )}
          </>
        ) : (
          <View style={{ gap: 8 }}>
            <SettingsSectionLabel>{t('Profil')}</SettingsSectionLabel>
            <SettingsGroup style={{ padding: 14, gap: 14 }}>
              <PhotoEditor
                label={t('Profil fotoğrafı ekle')}
                existing={me.avatar ? [me.avatar] : []}
                photos={avatar}
                onChange={setAvatar}
                remove={removeAvatar}
                onRemove={setRemoveAvatar}
                limit={1}
              />
              <Field icon={UserRound} label={t('İsim')} value={name} onChangeText={setName} maxLength={40} />
              <UsernameField
                value={username}
                onChangeText={setUsername}
                currentUsername={me.username}
                usernameChangedAt={me.usernameChangedAt}
                checkUsername={checkUsername}
                onValidityChange={setUsernameValid}
                showCooldownHint
              />
            </SettingsGroup>
          </View>
        )}

        <View style={{ gap: 8 }}>
          <SettingsSectionLabel>{t('Kişisel bilgiler')}</SettingsSectionLabel>
          <SettingsGroup style={{ padding: 14, gap: 14 }}>
            <Choices label={t('Cinsiyet')} values={genders} clearLabel={t('Belirtme')} value={gender} onSelect={setGender} />
            <SettingsInsetDivider inset={0} />
            <Choices label={t('Yaş aralığı')} values={ageGroups} clearLabel={t('Belirtme')} value={age} onSelect={setAge} />
            <SettingsInsetDivider inset={0} />
            <View style={layout.between}>
              <View style={layout.flex}>
                <Text style={layout.heading}>{t('Yaş ve cinsiyeti göster')}</Text>
                <Text style={layout.small}>{t('Sorularında ve yorumlarında görünür.')}</Text>
              </View>
              <Switch
                accessibilityLabel={t('Yaş ve cinsiyeti göster')}
                value={publicInfo}
                onValueChange={setPublicInfo}
                trackColor={{ true: color.primary }}
              />
            </View>
          </SettingsGroup>
        </View>

        <View style={{ gap: 8 }}>
          <SettingsSectionLabel>{t('İlgi alanları')}</SettingsSectionLabel>
          <SettingsGroup>
            <SettingsRow
              grouped
              icon={Shapes}
              title={t('İlgi alanları')}
              badge={String(interests.length)}
              onPress={() => setInterestList(!interestList)}
              expanded={interestList}
            />
            {interestList && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
                <SettingsInsetDivider inset={0} />
                {alphabetic(categories).map(category => (
                  <PickerRow
                    key={category}
                    label={t(category)}
                    icon={<CategoryIcon category={category} />}
                    selected={interests.includes(category)}
                    onPress={() =>
                      setInterests(current =>
                        current.includes(category) ? current.filter(item => item !== category) : [...current, category],
                      )
                    }
                  />
                ))}
              </View>
            )}
            {!interestList && !!interests.length && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                <Text style={layout.small}>{alphabetic(interests).map(t).join(' · ')}</Text>
              </View>
            )}
          </SettingsGroup>
        </View>
      </ScrollView>

      {(intro || dirty) && (
        <View style={{ paddingTop: 12, borderTopWidth: 1, borderColor: color.line, gap: 8, backgroundColor: color.bg }}>
          <Button
            icon={Check}
            title={t(intro ? 'Devam et' : 'Değişiklikleri kaydet')}
            disabled={busy || !name.trim() || (usernameChanged && !usernameValid)}
            onPress={() => void save()}
          />
          {intro && <Button kind="secondary" title={t('Şimdilik geç')} disabled={busy} onPress={() => void save(true)} />}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
