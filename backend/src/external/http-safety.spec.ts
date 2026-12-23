import { AxiosError, AxiosHeaders } from 'axios';
import { describeHttpError } from './http-safety';

describe('http-safety', () => {
  describe('describeHttpError', () => {
    it('ne contient ni header ni token pour une AxiosError', () => {
      const headers = new AxiosHeaders({
        'X-Authentication-Token': 'super-secret-token',
      });
      const error = new AxiosError(
        'Request failed with status code 401',
        'ERR_BAD_REQUEST',
        { headers } as never,
        {},
        {
          status: 401,
          data: {},
          statusText: 'Unauthorized',
          headers: {},
          config: { headers } as never,
        },
      );
      const description = describeHttpError(error);
      expect(description).toBe(
        'Request failed with status code 401 (HTTP 401)',
      );
      expect(description).not.toContain('super-secret-token');
    });

    it('gère une erreur sans statut, une chaîne et une valeur inconnue', () => {
      expect(describeHttpError(new Error('timeout of 5000ms exceeded'))).toBe(
        'timeout of 5000ms exceeded',
      );
      expect(describeHttpError('boom')).toBe('boom');
      expect(describeHttpError(undefined)).toBe('unknown error');
    });
  });
});
