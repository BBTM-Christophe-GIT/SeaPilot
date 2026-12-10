import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DesignPreviewSwitch } from './DesignPreviewSwitch';
import { applyDesignPreviewAppearance, readDesignPreviewAppearance } from './designPreviewAppearance';

afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.seapilotDesign;
  sessionStorage.clear();
});

describe('comparaison des apparences dans la préversion', () => {
  it('ouvre le rendu Apple, commute dans la page et retrouve le choix après remontage', () => {
    applyDesignPreviewAppearance(readDesignPreviewAppearance());
    const first = render(<DesignPreviewSwitch />);
    expect(screen.getByRole('button', { name: 'Apple' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Actuel' }));
    expect(document.documentElement).toHaveAttribute('data-seapilot-design', 'current');
    first.unmount();
    applyDesignPreviewAppearance(readDesignPreviewAppearance());
    render(<DesignPreviewSwitch />);
    expect(screen.getByRole('button', { name: 'Actuel' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Apple' }));
    expect(readDesignPreviewAppearance()).toBe('apple');
  });

  it('permet de comparer les apparences avec le stockage désactivé', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('stockage indisponible'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('stockage indisponible'); });
    expect(readDesignPreviewAppearance()).toBe('apple');
    render(<DesignPreviewSwitch />);
    fireEvent.click(screen.getByRole('button', { name: 'Actuel' }));
    expect(document.documentElement).toHaveAttribute('data-seapilot-design', 'current');
    expect(screen.getByRole('button', { name: 'Actuel' })).toHaveAttribute('aria-pressed', 'true');
  });
});
