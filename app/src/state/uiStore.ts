// Transient UI state only (server state lives in React Query).
import type { Side } from '@free-sleep/shared';
import { create } from 'zustand';

type UiState = {
  /** The side picked in this session; undefined until one is picked (see useSelectedSide). */
  side: Side | undefined;
  setSide: (side: Side) => void;
  /** Set when the server answers UNAUTHORIZED; the token prompt is open while true. */
  tokenRequired: boolean;
  setTokenRequired: (required: boolean) => void;
};

export const useUiStore = create<UiState>((set) => ({
  side: undefined,
  setSide: (side) => {
    set({ side });
  },
  tokenRequired: false,
  setTokenRequired: (tokenRequired) => {
    set({ tokenRequired });
  },
}));
