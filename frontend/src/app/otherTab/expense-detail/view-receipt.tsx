import React from 'react';
import { View, StyleSheet, Image, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Colors } from '@/constants/colors';

export default function ExpenseDetailViewReceipt() {
  const { receiptImageUrl } = useLocalSearchParams<{ receiptImageUrl?: string }>();
  return (
    <View style={styles.screen}>
      <View style={styles.center}>
        {receiptImageUrl ? <Image source={{ uri: receiptImageUrl }} style={styles.img} resizeMode="contain" /> : <Text style={{ color: 'white' }}>Receipt image unavailable.</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  img: { width: '100%', height: '100%' },
});
