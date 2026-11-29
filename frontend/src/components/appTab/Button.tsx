import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from "react";
import {TouchableOpacity, Text, StyleSheet} from "react-native";

type ButtonType = "logout" | "change";

interface Props {
    type: ButtonType;
    onPress: () => void;
    symbol: React.ReactNode
}

const ActionButton: React.FC<Props> = ({type, onPress, symbol}) => {
  const styles = useThemedStyles(createStyles);
    const isLogout = type === "logout";
    const label = isLogout ? "Log Out" : "Change Password";

    return (
        <TouchableOpacity
            style={[
                styles.button,
                isLogout ? styles.logoutButton : styles.changeButton,
                { flexDirection: 'row' }, {justifyContent: 'center'}, {gap: 6}
            ]}
            onPress={onPress}
        >
            {symbol}
            <Text style={[ styles.text, isLogout ? styles.logoutText : styles.changeText, ]} >
        {label}
      </Text>
        </TouchableOpacity>
    );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
    button: {
        backgroundColor: themeColors.primary,
        paddingHorizontal: 16,
        paddingVertical: 16,
        borderRadius: 12,
        alignItems: "center",
        marginVertical: 8,
        width: '90%'
    },
    text: {
        color: themeColors.onPrimary,
        fontSize: 16,
        fontWeight: "600",
    },
    logoutButton: {
        backgroundColor: themeColors.background,
        borderWidth: 1,
        borderColor: themeColors.danger,
    },
    logoutText: {
        color: themeColors.danger,
    },
    changeButton: {
        backgroundColor: themeColors.primary,
    },
    changeText: {
        color: themeColors.onPrimary,
    },
});

export default ActionButton;
