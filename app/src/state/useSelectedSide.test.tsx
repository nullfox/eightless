import { act, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { settingsFixture } from '@/test/podFixtures';
import { renderWithApi } from '@/test/renderWithApi';
import { useUiStore } from './uiStore.ts';
import { useSelectedSide } from './useSelectedSide.ts';

function Probe() {
  return <p>side {useSelectedSide().side}</p>;
}

afterEach(() => {
  useUiStore.setState({ side: undefined });
});

test("opens on the Pod's my side until a side is picked in this session", async () => {
  renderWithApi(<Probe />, {
    responses: { 'settings.get': { ...settingsFixture, mySide: 'right' } },
  });
  expect(screen.getByText('side left')).toBeDefined();
  expect(await screen.findByText('side right')).toBeDefined();
  act(() => {
    useUiStore.getState().setSide('left');
  });
  expect(screen.getByText('side left')).toBeDefined();
});
