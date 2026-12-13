"use client";

import { createContext, useContext, useReducer, useCallback, ReactNode } from "react";

// Types
interface User {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

interface GlobalState {
  user: User | null;
  isAuthenticated: boolean;
  notificationCount: number;
  messageCount: number;
  theme: "light" | "dim" | "dark";
  fontSize: string;
  accentColor: string;
}

type Action =
  | { type: "SET_USER"; payload: User | null }
  | { type: "SET_NOTIFICATION_COUNT"; payload: number }
  | { type: "SET_MESSAGE_COUNT"; payload: number }
  | { type: "SET_THEME"; payload: "light" | "dim" | "dark" }
  | { type: "SET_FONT_SIZE"; payload: string }
  | { type: "SET_ACCENT_COLOR"; payload: string }
  | { type: "LOGOUT" };

const initialState: GlobalState = {
  user: null,
  isAuthenticated: false,
  notificationCount: 0,
  messageCount: 0,
  theme: "light",
  fontSize: "base",
  accentColor: "blue",
};

function reducer(state: GlobalState, action: Action): GlobalState {
  switch (action.type) {
    case "SET_USER":
      return {
        ...state,
        user: action.payload,
        isAuthenticated: !!action.payload,
      };
    case "SET_NOTIFICATION_COUNT":
      return { ...state, notificationCount: action.payload };
    case "SET_MESSAGE_COUNT":
      return { ...state, messageCount: action.payload };
    case "SET_THEME":
      return { ...state, theme: action.payload };
    case "SET_FONT_SIZE":
      return { ...state, fontSize: action.payload };
    case "SET_ACCENT_COLOR":
      return { ...state, accentColor: action.payload };
    case "LOGOUT":
      return { ...initialState, theme: state.theme, fontSize: state.fontSize, accentColor: state.accentColor };
    default:
      return state;
  }
}

interface GlobalStateContextType {
  state: GlobalState;
  setUser: (user: User | null) => void;
  setNotificationCount: (count: number) => void;
  setMessageCount: (count: number) => void;
  setTheme: (theme: "light" | "dim" | "dark") => void;
  setFontSize: (size: string) => void;
  setAccentColor: (color: string) => void;
  logout: () => void;
}

const GlobalStateContext = createContext<GlobalStateContextType | null>(null);

export function GlobalStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const setUser = useCallback((user: User | null) => {
    dispatch({ type: "SET_USER", payload: user });
  }, []);

  const setNotificationCount = useCallback((count: number) => {
    dispatch({ type: "SET_NOTIFICATION_COUNT", payload: count });
  }, []);

  const setMessageCount = useCallback((count: number) => {
    dispatch({ type: "SET_MESSAGE_COUNT", payload: count });
  }, []);

  const setTheme = useCallback((theme: "light" | "dim" | "dark") => {
    dispatch({ type: "SET_THEME", payload: theme });
    if (typeof window !== "undefined") {
      localStorage.setItem("background", theme);
      document.documentElement.setAttribute("data-theme", theme);
      if (theme === "light") {
        document.documentElement.classList.remove("dark");
      } else {
        document.documentElement.classList.add("dark");
      }
    }
  }, []);

  const setFontSize = useCallback((size: string) => {
    dispatch({ type: "SET_FONT_SIZE", payload: size });
    if (typeof window !== "undefined") {
      localStorage.setItem("fontSize", size);
    }
  }, []);

  const setAccentColor = useCallback((color: string) => {
    dispatch({ type: "SET_ACCENT_COLOR", payload: color });
    if (typeof window !== "undefined") {
      localStorage.setItem("accentColor", color);
    }
  }, []);

  const logout = useCallback(() => {
    dispatch({ type: "LOGOUT" });
    if (typeof window !== "undefined") {
      localStorage.removeItem("userId");
      localStorage.removeItem("username");
      localStorage.removeItem("displayName");
      localStorage.removeItem("accessToken");
    }
  }, []);

  return (
    <GlobalStateContext.Provider
      value={{
        state,
        setUser,
        setNotificationCount,
        setMessageCount,
        setTheme,
        setFontSize,
        setAccentColor,
        logout,
      }}
    >
      {children}
    </GlobalStateContext.Provider>
  );
}

export function useGlobalState() {
  const context = useContext(GlobalStateContext);
  if (!context) {
    throw new Error("useGlobalState must be used within GlobalStateProvider");
  }
  return context;
}
