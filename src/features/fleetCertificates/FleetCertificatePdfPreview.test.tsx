import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FleetCertificatePdfPreview } from './FleetCertificatePdfPreview';

const getDocument = vi.hoisted(() => vi.fn());
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument }));

function pdfFixture(pages: number) {
  const destroy = vi.fn().mockResolvedValue(undefined);
  const cancel = vi.fn();
  const getPage = vi.fn(async (page: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: (page === 1 ? 600 : 800) * scale,
      height: (page === 1 ? 800 : 600) * scale,
    }),
    render: () => ({ promise: Promise.resolve(), cancel }),
  }));
  getDocument.mockReturnValueOnce({ promise: Promise.resolve({ numPages: pages, getPage }), destroy });
  return { destroy, cancel, getPage };
}

describe('FleetCertificatePdfPreview', () => {
  it('montre une page à la fois en conservant les proportions en portrait et paysage', async () => {
    const user = userEvent.setup();
    const { getPage, destroy, cancel } = pdfFixture(2);
    const { unmount } = render(<FleetCertificatePdfPreview url="/document.pdf" title="Certificat" />);
    const first = await screen.findByRole('img', { name: 'Certificat · Page 1 sur 2' });
    expect(getDocument).toHaveBeenCalledWith({ url: '/document.pdf' });
    expect(first).toHaveAttribute('width', '1536');
    expect(first).toHaveAttribute('height', '2048');
    const previous = screen.getByRole('button', { name: 'Page précédente' });
    const next = screen.getByRole('button', { name: 'Page suivante' });
    expect(previous).toBeDisabled();
    await user.click(next);
    const second = await screen.findByRole('img', { name: 'Certificat · Page 2 sur 2' });
    expect(second).toHaveAttribute('width', '2048');
    expect(second).toHaveAttribute('height', '1536');
    expect(first).not.toBeInTheDocument();
    expect(next).toBeDisabled();
    await user.click(previous);
    expect(await screen.findByRole('img', { name: 'Certificat · Page 1 sur 2' })).toBeVisible();
    expect(getPage.mock.calls.map(([number]) => number)).toEqual([1, 2, 1]);
    unmount();
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('masque la pagination pour une seule page', async () => {
    pdfFixture(1);
    render(<FleetCertificatePdfPreview url="/document.pdf" title="Certificat" />);
    expect(await screen.findByRole('img')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('permet de revenir à une autre page en cas de problème de rendu', async () => {
    const user = userEvent.setup();
    const { getPage } = pdfFixture(2);
    getPage.mockRejectedValueOnce(new Error('Page illisible'));
    render(<FleetCertificatePdfPreview url="/document.pdf" title="Certificat" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('nouvel onglet');
    await user.click(screen.getByRole('button', { name: 'Page suivante' }));
    expect(await screen.findByRole('img', { name: 'Certificat · Page 2 sur 2' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('libère aussi le lecteur si le fichier ne peut pas être chargé', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    getDocument.mockImplementationOnce(() => ({ promise: Promise.reject(new Error('PDF illisible')), destroy }));
    const { unmount } = render(<FleetCertificatePdfPreview url="/erreur.pdf" title="Certificat" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
