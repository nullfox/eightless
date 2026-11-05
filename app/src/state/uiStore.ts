// Transient UI state only (server state lives in React Query), plus the selected side, which is
// remembered in this browser as the old app did (same key, so an existing choice carries over).
import { SideSchema, type Side } from '@free-sleep/shared';
import { create } from 'zustand';

const SIDE_KEY = 'side';

/** The saved side, or left when there is none, it is not a side, or storage is unavailable. */
function readSide(): Side {
  try {
    return SideSchema.safeParse(localStorage.getItem(SIDE_KEY)).data ?? 'left';
  } catch {
    return 'left';
  }
}

function writeSide(side: Side): void {
  try {
    localStorage.setItem(SIDE_KEY, side);
  } catch {
    // Without storage the side lasts until reload.
  }
}

type UiState = {
  side: Side;
  setSide: (side: Side) => void;
  /** Set when the server answers UNAUTHORIZED; the token prompt is open while true. */
  tokenRequired: boolean;
  setTokenRequired: (required: boolean) => void;
};

export const useUiStore = create<UiState>((set) => ({
  side: readSide(),
  setSide: (side) => {
    writeSide(side);
    set({ side });
  },
  tokenRequired: false,
  setTokenRequired: (tokenRequired) => {
    set({ tokenRequired });
  },
}));
