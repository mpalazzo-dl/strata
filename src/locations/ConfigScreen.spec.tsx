import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCma, mockSdk } from '../../test/mocks';
import ConfigScreen from './ConfigScreen';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

describe('Config Screen component', () => {
  it('renders the Strata configuration with the app-identity connection and scope', async () => {
    const { getByText, findByText } = render(<ConfigScreen />);

    expect(getByText('Strata configuration')).toBeTruthy();
    expect(getByText('Observation scope')).toBeTruthy();
    // app-identity connection, no secrets stored
    await findByText('App identity');
    expect(getByText('Space')).toBeTruthy();
  });

  it('registers an onConfigure handler that persists the current config', async () => {
    render(<ConfigScreen />);

    const handler = mockSdk.app.onConfigure.mock.calls[0][0];
    const result = await handler();

    expect(result.parameters).toMatchObject({
      version: 1,
      scope: { contentTypes: 'all' },
    });
  });
});
