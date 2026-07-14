import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCma, mockSdk } from '../../test/mocks';
import Home from './Home';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

describe('Home component', () => {
  it('renders the same full-page shell as the Page location', () => {
    const { getByText, getAllByText } = render(<Home />);

    expect(getByText('Strata')).toBeTruthy();
    expect(getByText('Graph')).toBeTruthy();
    expect(getAllByText('Overview').length).toBeGreaterThan(0);
  });
});
