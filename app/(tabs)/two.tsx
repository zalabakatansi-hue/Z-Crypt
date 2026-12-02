import { View, Text, StyleSheet } from 'react-native';
import { Theme } from '../../constants/theme';

export default function SwapPlaceholder() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Z-Crypt Swap Engine — Coming Next</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg, justifyContent: 'center', alignItems: 'center' },
  text: { color: Theme.neonGreen, fontSize: 16, fontWeight: '700' },
});
