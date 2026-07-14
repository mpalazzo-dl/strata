import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCma, mockSdk } from '../../test/mocks';
import Page from './Page';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

describe('Page component', () => {
  it('renders the full-page shell with rail and the default Overview view', () => {
    const { getByText, getAllByText } = render(<Page />);

    expect(getByText('Strata')).toBeTruthy();
    // Rail items from the view registry.
    expect(getByText('Graph')).toBeTruthy();
    expect(getByText('Webhooks')).toBeTruthy();
    // Default landing view.
    expect(getAllByText('Overview').length).toBeGreaterThan(0);
  });
});
