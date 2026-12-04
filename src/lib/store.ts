import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface DniData {
  id: string;
  nombre: string;
  apellido: string;
  dniNumero: string;
  domicilio: string;
  nacimiento: string;
  fechaEmision: string;
  sexo: string;
  firma: string | null;
  foto: string | null;
  userId_value: string;
  tramiteNumero: string;
  ejemplar: string;
}

export interface UserData {
  id: string;
  email: string;
  isActive: boolean;
  tokens: number;
  tokenDebt?: number;
  activatedAt?: string | null;
  dni: DniData | null;
}

export type AppView = 'login' | 'register' | 'home' | 'menu' | 'install-guide' | 'documentos' | 'dni-viewer' | 'admin' | 'novedades' | 'telefonos' | 'trabajo' | 'vehiculos' | 'salud' | 'cobros' | 'hijos' | 'tramites' | 'turnos' | 'tina';

interface AppState {
  view: AppView;
  user: UserData | null;
  isLoading: boolean;
  error: string | null;
  _hasHydrated: boolean;

  setView: (view: AppView) => void;
  setUser: (user: UserData | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  logout: () => void;
  setHasHydrated: (v: boolean) => void;
  updateDni: (dni: Partial<DniData>) => void;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      view: 'login' as AppView,
      user: null,
      isLoading: false,
      error: null,
      _hasHydrated: false,

      setView: (view) => set({ view, error: null }),
      setUser: (user) => set({ user }),
      setLoading: (isLoading) => set({ isLoading }),
      setError: (error) => set({ error, isLoading: false }),
      logout: () => set({ view: 'login', user: null, error: null }),
      setHasHydrated: (_hasHydrated) => set({ _hasHydrated }),
      updateDni: (dniData) => set((state) => ({
        user: state.user ? {
          ...state.user,
          dni: state.user.dni ? { ...state.user.dni, ...dniData } : dniData as DniData,
        } : null,
      })),
      menuOpen: false,
      setMenuOpen: (menuOpen) => set({ menuOpen }),
    }),
    {
      name: 'mi-argentina-session', // localStorage key
      version: 3,
      migrate: (persistedState) => {
        const state = persistedState as Partial<AppState>;
        const persistedView = state.view === 'install-guide' ? 'home' : (state.view ?? 'login');
        if (!state.user) return { view: persistedView, user: null };
        return {
          view: persistedView,
          user: {
            ...state.user,
            dni: state.user.dni ? { ...state.user.dni, foto: null as null, firma: null as null } : null,
          },
        };
      },
      partialize: (state) => ({
        view: state.view === 'install-guide' ? 'home' : state.view,
        user: state.user ? {
          ...state.user,
          dni: state.user.dni ? { ...state.user.dni, foto: null, firma: null } : null,
        } : null,
      }), // Persist profile data, never image payloads.
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
