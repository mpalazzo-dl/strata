import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockCma, mockSdk } from '../../test/mocks';
import Dialog from './Dialog';

vi.mock('@contentful/react-apps-toolkit', () => ({
  useSDK: () => mockSdk,
  useCMA: () => mockCma,
}));

describe('Dialog component', () => {
  it('renders the command center with the scope chip from invocation params', () => {
    const { getByText, getAllByText, getByLabelText } = render(<Dialog />);

    expect(getByText('Strata')).toBeTruthy();
    // Scope pre-filled from the entry that opened the dialog (chip + context panel).
    expect(getAllByText('Summer launch post').length).toBeGreaterThan(0);
    expect(getByLabelText('Strata command palette')).toBeTruthy();
  });
});
