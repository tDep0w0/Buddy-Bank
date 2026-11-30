import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/theme/themeContext";

type ToastKind = "success" | "info";
type Toast = { id: number; message: string; kind: ToastKind };
type ToastContextValue = { show: (message: string, kind?: ToastKind) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const { tokens } = useTheme();

  const show = useCallback((message: string, kind: ToastKind = "success") => {
    const id = nextId.current++;
    setToasts((current) => [...current.filter((toast) => toast.message !== message), { id, message, kind }]);
    timers.current.push(setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 3000));
  }, []);

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <View pointerEvents="box-none" style={styles.host} accessibilityRole="text" accessibilityLiveRegion="polite">
        {toasts.map((toast) => (
          <View
            key={toast.id}
            style={[styles.toast, { backgroundColor: tokens.colors.surface, borderColor: tokens.colors.primary }]}
          >
            <Text style={{ color: tokens.colors.text }}>{toast.message}</Text>
          </View>
        ))}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  return value ?? { show: () => undefined };
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: 12, right: 12, bottom: 24, gap: 8 },
  toast: { borderWidth: 1, borderRadius: 10, padding: 12 },
});
