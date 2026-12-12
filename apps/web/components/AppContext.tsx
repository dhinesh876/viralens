'use client';
import { createContext, useContext } from 'react';
import type { Conv } from '@/lib/api';

export interface AppCtx {
  user: { id: string; email: string; name: string | null; username: string | null; phone: string | null; created_at: string };
  convs: Conv[];
  refreshConvs: () => Promise<void>;
}
export const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
};
