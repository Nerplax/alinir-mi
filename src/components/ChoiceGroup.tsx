import { Text, View } from 'react-native';
import { useTheme } from '../design/theme';
import { t } from '../i18n/locale';
import { Chip } from './ui';

export function Choices<T extends string>({ label, values, value, onSelect, clearLabel }: {
  label: string; values: readonly T[]; value?: T; onSelect: (value?: T) => void; clearLabel: string;
}) {
  const { layout } = useTheme();
  return <View style={{ gap: 7 }}>
    <Text style={layout.heading}>{label}</Text>
    <View style={layout.wrap}>
      <Chip compact label={clearLabel} active={!value} onPress={() => onSelect()} />
      {values.map(item => <Chip compact key={item} label={t(item)} active={value === item} onPress={() => onSelect(item)} />)}
    </View>
  </View>;
}

