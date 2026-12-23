import { View } from 'react-native';
import {
  SegmentedControl,
  SettingsCheckRow,
  SettingsGroup,
  SettingsInsetDivider,
  SettingsSectionLabel,
} from '../../components/ui';
import { chooseLanguage, t, useLanguage } from '../../i18n/locale';

export function LanguageSettings({ embedded = false }: { embedded?: boolean }) {
  const { mode, language } = useLanguage();

  if (embedded) {
    return (
      <SegmentedControl
        label={t('Dil')}
        value={mode}
        onChange={chooseLanguage}
        items={[
          { value: 'auto', label: t('Otomatik') },
          { value: 'tr', label: 'Türkçe' },
          { value: 'en', label: 'English' },
        ]}
      />
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <SettingsSectionLabel>{t('Dil')}</SettingsSectionLabel>
      <SettingsGroup>
        <SettingsCheckRow
          title={t('Otomatik')}
          subtitle={language === 'tr' ? 'Türkçe' : 'English'}
          active={mode === 'auto'}
          onPress={() => chooseLanguage('auto')}
        />
        <SettingsInsetDivider inset={14} />
        <SettingsCheckRow title="Türkçe" active={mode === 'tr'} onPress={() => chooseLanguage('tr')} />
        <SettingsInsetDivider inset={14} />
        <SettingsCheckRow title="English" active={mode === 'en'} onPress={() => chooseLanguage('en')} />
      </SettingsGroup>
    </View>
  );
}
