import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api';
import { OwnerVisit } from './OwnerVisit';
import { createVaccinationVisit, revokeVaccinationVisit } from '@/lib/vaccination-visit';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
jest.mock('@/lib/vaccination-visit', () => ({
  createVaccinationVisit: jest.fn(), revokeVaccinationVisit: jest.fn(),
}));
jest.mock('@/components/animal-share/QrCode', () => ({ QrCode: ({url}: {url: string}) => <div>{url}</div> }));

describe('accès vétérinaire Premium', () => {
  beforeEach(()=> jest.clearAllMocks());
  it('le compte gratuit peut révoquer sans émettre de QR', async () => {
    (revokeVaccinationVisit as jest.Mock).mockResolvedValue(undefined);
    render(<OwnerVisit animalId="a1" token="token" premium={false} />);
    expect(screen.queryByRole('button', {name:'generate'})).not.toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href','/parametres/abonnement');
    fireEvent.click(screen.getByRole('button',{name:'revoke'}));
    await waitFor(()=>expect(revokeVaccinationVisit).toHaveBeenCalledWith('a1','token'));
    expect(createVaccinationVisit).not.toHaveBeenCalled();
  });
  it('une perte de droit confirmée par le serveur affiche la formule plutôt qu’un QR', async () => {
    (createVaccinationVisit as jest.Mock).mockRejectedValue(new ApiError(403,'Denied','PREMIUM_REQUIRED'));
    render(<OwnerVisit animalId="a1" token="token" premium />);
    fireEvent.click(screen.getByRole('button',{name:'generate'}));
    await waitFor(()=>expect(screen.getByRole('link')).toHaveAttribute('href','/parametres/abonnement'));
    expect(screen.queryByRole('button',{name:'generate'})).not.toBeInTheDocument();
  });
});
