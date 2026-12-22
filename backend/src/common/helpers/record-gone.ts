import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Fiche effacée entre sa lecture et son écriture (double appui sur « Supprimer ») : 404, pas 500. */
export const rethrowGone =
  (message: string) =>
  (error: unknown): never => {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    ) {
      throw new NotFoundException(message);
    }
    throw error;
  };
