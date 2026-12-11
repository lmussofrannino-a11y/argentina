import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { flushSync } from 'react-dom';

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
export type ViewTransitionMode = 'auto' | 'none';

interface SetViewOptions {
  transition?: ViewTransitionMode;
}

type ScreenTransitionDirection = 'forward' | 'back' | 'menu-in' | 'menu-out';
type ActiveScreenTransition = { finished: Promise<void>; skipTransition?: () => void };

let screenTransitionSequence = 0;
let activeScreenTransition: ActiveScreenTransition | null = null;
let activeFallbackAnimation: Animation | null = null;

function getScreenTransitionDirection(from: AppView, to: AppView): ScreenTransitionDirection {
  if (to === 'menu') return 'menu-in';
  if (from === 'menu') return 'menu-out';
  if (to === 'home' || to === 'login') return 'back';
  return 'forward';
}

function transitionScreen(
  from: AppView,
  to: AppView,
  options: SetViewOptions | undefined,
  commit: () => void,
) {
  if (from === to) {
    commit();
    return;
  }

  const sequence = ++screenTransitionSequence;
  if (options?.transition === 'none' || typeof document === 'undefined') {
    activeScreenTransition?.skipTransition?.();
    activeScreenTransition = null;
    activeFallbackAnimation?.cancel();
    activeFallbackAnimation = null;
    if (typeof document !== 'undefined') delete document.documentElement.dataset.screenTransition;
    commit();
    return;
  }

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const transitionDocument = document as Document & {
    startViewTransition?: (update: () => void) => ActiveScreenTransition;
  };

  if (prefersReducedMotion) {
    activeScreenTransition?.skipTransition?.();
    activeScreenTransition = null;
    activeFallbackAnimation?.cancel();
    activeFallbackAnimation = null;
    delete document.documentElement.dataset.screenTransition;
    commit();
    return;
  }

  activeScreenTransition?.skipTransition?.();
  activeScreenTransition = null;
  activeFallbackAnimation?.cancel();
  activeFallbackAnimation = null;
  const direction = getScreenTransitionDirection(from, to);
  const root = document.documentElement;
  root.dataset.screenTransition = direction;
  const clearTransition = () => {
    if (sequence !== screenTransitionSequence) return;
    delete root.dataset.screenTransition;
    activeScreenTransition = null;
    activeFallbackAnimation = null;
  };

  if (!transitionDocument.startViewTransition) {
    commit();
    requestAnimationFrame(() => {
      if (sequence !== screenTransitionSequence) return;
      const shell = document.querySelector('.app-shell');
      if (!shell) {
        clearTransition();
        return;
      }
      const fromTransform = direction === 'back' || direction === 'menu-in'
        ? 'translateX(-100%)'
        : direction === 'menu-out'
          ? 'translateX(16%)'
          : 'translateX(100%)';
      const animation = shell.animate(
        [{ transform: fromTransform }, { transform: 'translateX(0)' }],
        { duration: direction.startsWith('menu') ? 494 : 546, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
      activeFallbackAnimation = animation;
      void animation.finished.then(clearTransition, clearTransition);
    });
    return;
  }

  let committed = false;
  try {
    const transition = transitionDocument.startViewTransition(() => {
      flushSync(() => {
        commit();
        committed = true;
      });
    });
    activeScreenTransition = transition;
    void transition.finished.then(clearTransition, clearTransition);
  } catch {
    clearTransition();
    if (!committed) commit();
  }
}

interface AppState {
  view: AppView;
  user: UserData | null;
  isLoading: boolean;
  error: string | null;
  _hasHydrated: boolean;

  setView: (view: AppView, options?: SetViewOptions) => void;
  setUser: (user: UserData | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  logout: (options?: SetViewOptions) => void;
  setHasHydrated: (v: boolean) => void;
  updateDni: (dni: Partial<DniData>) => void;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      view: 'login' as AppView,
      user: null,
      isLoading: false,
      error: null,
      _hasHydrated: false,

      setView: (view, options) => transitionScreen(get().view, view, options, () => set({ view, error: null })),
      setUser: (user) => set({ user }),
      setLoading: (isLoading) => set({ isLoading }),
      setError: (error) => set({ error, isLoading: false }),
      logout: (options) => transitionScreen(get().view, 'login', options, () => set({ view: 'login', user: null, error: null })),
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
