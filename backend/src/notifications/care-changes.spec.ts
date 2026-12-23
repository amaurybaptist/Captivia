import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { CareChanges, CareChangesInterceptor } from './care-changes';

describe('CareChangesInterceptor', () => {
  const run = async (
    req: { method: string; user?: { id: string } },
    next: CallHandler = { handle: () => of('ok') },
  ) => {
    const changes = new CareChanges();
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    await lastValueFrom(
      new CareChangesInterceptor(changes).intercept(context, next),
    ).catch(() => undefined);
    return changes.take();
  };
  const user = { id: 'u1' };

  it('une écriture réussie signale le compte, une seule fois', async () => {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      await expect(run({ method, user })).resolves.toEqual(['u1']);
    }
  });

  it('ni une lecture, ni un échec, ni un appel anonyme', async () => {
    await expect(run({ method: 'GET', user })).resolves.toEqual([]);
    await expect(run({ method: 'POST' })).resolves.toEqual([]);
    await expect(
      run(
        { method: 'POST', user },
        { handle: () => throwError(() => new Error('refusé')) },
      ),
    ).resolves.toEqual([]);
  });

  it('la liste se vide à la lecture', () => {
    const changes = new CareChanges();
    changes.mark('a');
    changes.mark('a');
    expect(changes.pending).toBe(true);
    expect(changes.take()).toEqual(['a']);
    expect(changes.pending).toBe(false);
  });
});
