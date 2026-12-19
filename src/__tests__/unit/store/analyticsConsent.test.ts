import AsyncStorage from '@react-native-async-storage/async-storage';
import { expect, it, vi } from 'vitest';

it('starts off, and an old "send crash reports" choice does not turn it on', async () => {
  const { useAppStore } = await import('@/store/useAppStore');
  expect(useAppStore.getState().profile.analyticsOn).toBe(false);

  vi.mocked(AsyncStorage.getItem).mockResolvedValue(
    JSON.stringify({
      state: { dex: [], persona: 'larva', profile: { name: 'a', networkOn: true, leaderboardOn: true, locationShareOn: false, crashReportingOn: true } },
      version: 0,
    }),
  );
  await useAppStore.persist.rehydrate();
  const { profile } = useAppStore.getState();
  expect(profile).toMatchObject({ name: 'a', networkOn: true, analyticsOn: false });
  expect(profile).not.toHaveProperty('crashReportingOn');
});
