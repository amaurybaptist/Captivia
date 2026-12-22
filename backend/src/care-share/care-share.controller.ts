import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GuestForbidden, NoGuestGuard } from '../common/guest';
import { CareShareService } from './care-share.service';
import { CreateCareShareDto, UpdateCareShareDto } from './dto/care-share.dto';

type AuthRequest = { user: { id: string } };

@ApiTags('care-shares')
@Controller('users/me/care-shares')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CareShareController {
  constructor(private readonly shares: CareShareService) {}

  @Get()
  @ApiOperation({ summary: 'Liens de garde, du plus récent au plus ancien' })
  list(@Request() req: AuthRequest) {
    return this.shares.list(req.user.id);
  }

  @Post()
  @UseGuards(NoGuestGuard)
  @GuestForbidden('care_share')
  @ApiOperation({
    summary: 'Crée un lien de garde',
    description:
      "L'adresse n'est rendue qu'ici et au renouvellement : la base n'en garde que l'empreinte.",
  })
  @ApiResponse({ status: 400, description: 'CARE_SHARE_PERIOD' })
  @ApiResponse({ status: 403, description: 'GUEST_ACCOUNT' })
  @ApiResponse({ status: 409, description: 'CARE_SHARE_LIMIT' })
  create(@Request() req: AuthRequest, @Body() dto: CreateCareShareDto) {
    return this.shares.create(req.user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Modifie ou prolonge une garde ; le lien reste le même',
  })
  @ApiResponse({ status: 409, description: 'CARE_SHARE_REVOKED' })
  update(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: UpdateCareShareDto,
  ) {
    return this.shares.update(req.user.id, id, dto);
  }

  @Post(':id/link')
  @HttpCode(200)
  @ApiOperation({ summary: "Nouvelle adresse ; l'ancienne cesse aussitôt" })
  renewLink(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.shares.renewLink(req.user.id, id);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Arrête le lien ; mots et soins faits restent lisibles',
  })
  revoke(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.shares.revoke(req.user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Efface la garde et ses mots' })
  remove(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.shares.remove(req.user.id, id);
  }
}
