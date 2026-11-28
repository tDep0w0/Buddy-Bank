import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Colors } from '@/constants/colors';
import SectionTitle from './SectionTitle';
import ItemRow from './ItemRow';
import { router } from 'expo-router';
import { reviewStore } from '@/services/reviewStore';
import type { Item } from '@/types/reviewItem';

type Props = {
  items: Item[];
  draftId: string;
};

export default function ItemsList({ items, draftId }: Props) {
  return (
    <View>
      <View style={styles.headerRow}>
        <SectionTitle>Items</SectionTitle>

        <TouchableOpacity
          onPress={() => {
            router.push({ pathname: '/otherTab/review-item/add-missing-item', params: { draftId } });
          }}
        >
          <Text style={styles.addLink}>+ Add item</Text>
        </TouchableOpacity>
      </View>

      <View>
        {items.map((it) => (
          <View key={it.id}>
            <ItemRow item={it} onEdit={() => router.push({ pathname: '/otherTab/review-item/edit-item', params: { draftId, itemId: it.id } })} />
            <TouchableOpacity onPress={() => Alert.alert('Remove item?', `Remove ${it.name} from this receipt?`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: () => reviewStore.changeItems(draftId, (rows) => rows.filter((row) => row.id !== it.id)) },
            ])} style={styles.remove}><Text style={styles.removeText}>Remove item</Text></TouchableOpacity>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    marginBottom: 8 
  },
  addLink: { 
    color: Colors.primary, 
    fontWeight: '700' 
  },
  remove: { alignSelf: 'flex-end', paddingHorizontal: 8, paddingBottom: 8 },
  removeText: { color: '#ff8f8f', fontSize: 12 },
});
