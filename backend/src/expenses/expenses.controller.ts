import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExpensesService } from './expenses.service';
import {
  CreateExpenseDto,
  ExpensesSummaryQueryDto,
  ListExpensesQueryDto,
  UpdateExpenseDto,
} from './dto/expense.dto';

type AuthRequest = { user: { id: string } };

@ApiTags('expenses')
@Controller('users/me/expenses')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @ApiOperation({ summary: 'List expenses, latest first (cursor pagination)' })
  findAll(@Req() req: AuthRequest, @Query() query: ListExpensesQueryDto) {
    return this.expenses.findAll(req.user.id, query);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Totals per currency: month, year, categories, twelve months',
  })
  summary(@Req() req: AuthRequest, @Query() query: ExpensesSummaryQueryDto) {
    return this.expenses.summary(req.user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one expense' })
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.expenses.findOne(id, req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Add an expense' })
  create(@Req() req: AuthRequest, @Body() dto: CreateExpenseDto) {
    return this.expenses.create(req.user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an expense' })
  update(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.expenses.update(id, req.user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an expense' })
  remove(@Req() req: AuthRequest, @Param('id') id: string): Promise<void> {
    return this.expenses.remove(id, req.user.id);
  }
}
