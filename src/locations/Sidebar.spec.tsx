import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCma, mockSdk } from '../../test/mocks';
import Sidebar from './Sidebar';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

describe('Sidebar component', () => {
  it('renders the Strata widget with stub stats and launcher', () => {
    const { getByText, getByRole } = render(<Sidebar />);

    expect(getByText('Strata')).toBeTruthy();
    expect(getByText('referenced by')).toBeTruthy();
    expect(getByRole('button', { name: /Open Strata/ })).toBeTruthy();
  });

  it('starts the auto-resizer on mount', () => {
    render(<Sidebar />);
    expect(mockSdk.window.startAutoResizer).toHaveBeenCalled();
  });
});
