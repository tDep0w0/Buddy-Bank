import React from "react";
import { TouchableOpacity, Text, StyleSheet, View } from "react-native";
import { Colors } from "@/constants/colors";
import { Ionicons } from "@expo/vector-icons";

type Props = {
  onPress: () => void;
  disabled?: boolean;
  label?: string;
}

const AddExpensesButton: React.FC<Props> = ({ onPress, disabled = false, label = "Add Expense" }) => {
  return (
    <View style={styles.container}>
          <TouchableOpacity style={[styles.button, disabled && { opacity: 0.55 }]} onPress={onPress} disabled={disabled}>
            <Ionicons name="add" size={20} color={Colors.background}/>
            <Text style={styles.text}>{label}</Text>
          </TouchableOpacity>
        </View>
  );
};

const styles = StyleSheet.create({
  container: {
    bottom: 30,
    alignItems: 'center',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primary,
    paddingVertical: 18,
    paddingHorizontal: 120,
    borderRadius: 12,
  },
  text: {
    color: Colors.background,
    fontWeight: '700',
    fontSize: 20,
    marginLeft: 2,
  }
});

export default AddExpensesButton;
