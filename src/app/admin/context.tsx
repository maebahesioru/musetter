"use client";

import { createContext, useContext } from "react";

interface AdminContextType {
  getAdminToken: () => string | null;
  handleLogout: () => void;
  isReady: boolean;
}

export const AdminContext = createContext<AdminContextType | null>(null);

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("useAdmin must be used within AdminLayout");
  return context;
}
