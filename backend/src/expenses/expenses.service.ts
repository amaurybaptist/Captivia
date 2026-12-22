import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createOnce } from '../common/client-id';
import {
  afterKeyset,
  decodeKeyset,
  toKeysetPage,
} from '../common/pagination/keyset';
import {
  CreateExpenseDto,
  EXPENSES_DEFAULT_LIMIT,
  ExpensesSummaryQueryDto,
  ListExpensesQueryDto,
  NO_ANIMAL,
  UpdateExpenseDto,
} from './dto/expense.dto';
import {
  type ExpenseBucket,
  summarizeExpenses,
  twelveMonths,
} from './expenses-summary';

const EXPENSE_SELECT = {
  id: true,
  category: true,
  amountCents: true,
  currency: true,
  spentAt: true,
  label: true,
  createdAt: true,
  animal: { select: { id: true, name: true } },
} as const satisfies Prisma.ExpenseSelect;

type ExpenseRow = Prisma.ExpenseGetPayload<{ select: typeof EXPENSE_SELECT }>;

/** `spentAt` est un jour civil : il sort sans heure, aucun fuseau ne peut le décaler. */
function toExpense({ spentAt, ...row }: ExpenseRow) {
  return { ...row, spentAt: spentAt.toISOString().slice(0, 10) };
}

const yearStart = (year: number) => new Date(Date.UTC(year, 0, 1));

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, query: Partial<ListExpensesQueryDto> = {}) {
    const limit = query.limit ?? EXPENSES_DEFAULT_LIMIT;
    const { year, animalId, category } = query;
    const rows = await this.prisma.expense.findMany({
      where: {
        userId,
        ...(year
          ? { spentAt: { gte: yearStart(year), lt: yearStart(year + 1) } }
          : {}),
        ...(animalId
          ? { animalId: animalId === NO_ANIMAL ? null : animalId }
          : {}),
        ...(category ? { category } : {}),
        ...afterKeyset(
          ['spentAt', 'createdAt', 'id'],
          decodeKeyset(query.cursor, 2),
        ),
      },
      orderBy: [{ spentAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: EXPENSE_SELECT,
    });
    const page = toKeysetPage(rows, limit, (row) => [
      row.spentAt,
      row.createdAt,
      row.id,
    ]);
    return { ...page, items: page.items.map(toExpense) };
  }

  /** Totaux de l'année et du mois, répartition et douze derniers mois, un bloc par devise. */
  async summary(userId: string, query: ExpensesSummaryQueryDto = {}) {
    const now = new Date();
    const year = query.year ?? now.getUTCFullYear();
    const month =
      query.month ??
      (year === now.getUTCFullYear() ? now.getUTCMonth() + 1 : 12);
    const windowStart = new Date(`${twelveMonths(year, month)[0]}-01`);
    const from = windowStart < yearStart(year) ? windowStart : yearStart(year);

    const filters = [Prisma.sql`"userId" = ${userId}`];
    if (query.animalId === NO_ANIMAL) {
      filters.push(Prisma.sql`"animalId" IS NULL`);
    } else if (query.animalId) {
      filters.push(Prisma.sql`"animalId" = ${query.animalId}`);
    }
    if (query.category) {
      filters.push(Prisma.sql`"category" = ${query.category}`);
    }

    const [rows, years] = await Promise.all([
      this.prisma.$queryRaw<
        (Omit<ExpenseBucket, 'cents'> & { cents: bigint })[]
      >`
        SELECT "currency", "category",
               to_char("spentAt" AT TIME ZONE 'UTC', 'YYYY-MM') AS "month",
               SUM("amountCents")::bigint AS "cents",
               COUNT(*)::int AS "count"
        FROM "Expense"
        WHERE ${Prisma.join(filters, ' AND ')}
          AND "spentAt" >= ${from} AND "spentAt" < ${yearStart(year + 1)}
        GROUP BY 1, 2, 3`,
      // Sans les filtres : la liste des années ne change pas quand on choisit un animal.
      this.prisma.$queryRaw<{ year: number }[]>`
        SELECT DISTINCT EXTRACT(YEAR FROM "spentAt" AT TIME ZONE 'UTC')::int AS "year"
        FROM "Expense" WHERE "userId" = ${userId} ORDER BY 1 DESC`,
    ]);
    const buckets = rows.map((row) => ({ ...row, cents: Number(row.cents) }));
    return {
      year,
      month,
      years: years.map((row) => row.year),
      currencies: summarizeExpenses(buckets, year, month),
    };
  }

  async findOne(id: string, userId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, userId },
      select: EXPENSE_SELECT,
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return toExpense(expense);
  }

  async create(userId: string, dto: CreateExpenseDto) {
    await this.assertOwnAnimal(dto.animalId, userId);
    const { id, createdAt } = dto;
    const data = {
      animalId: dto.animalId || null,
      category: dto.category,
      amountCents: dto.amountCents,
      currency: dto.currency,
      spentAt: new Date(dto.spentAt),
      label: dto.label ?? null,
      ...(createdAt ? { createdAt: new Date(createdAt) } : {}),
    };
    return createOnce(
      id,
      async () =>
        toExpense(
          await this.prisma.expense.create({
            data: { ...data, id, userId },
            select: EXPENSE_SELECT,
          }),
        ),
      (known) =>
        this.prisma.expense.updateMany({ where: { id: known, userId }, data }),
      (known) => this.findOne(known, userId),
    );
  }

  async update(id: string, userId: string, dto: UpdateExpenseDto) {
    await this.findOne(id, userId);
    await this.assertOwnAnimal(dto.animalId, userId);
    const expense = await this.prisma.expense.update({
      where: { id },
      data: {
        category: dto.category,
        amountCents: dto.amountCents,
        currency: dto.currency,
        spentAt: dto.spentAt ? new Date(dto.spentAt) : undefined,
        // `undefined` : inchangé ; `null` ou vide : retiré.
        animalId: dto.animalId === undefined ? undefined : dto.animalId || null,
        label: dto.label,
      },
      select: EXPENSE_SELECT,
    });
    return toExpense(expense);
  }

  async remove(id: string, userId: string): Promise<void> {
    const { count } = await this.prisma.expense.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Expense not found');
  }

  /** Animal d'un autre compte ou inconnu : même 404, son existence n'est pas révélée. */
  private async assertOwnAnimal(
    animalId: string | null | undefined,
    userId: string,
  ): Promise<void> {
    if (!animalId) return;
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, userId },
      select: { id: true },
    });
    if (!animal) throw new NotFoundException('Animal not found');
  }
}
