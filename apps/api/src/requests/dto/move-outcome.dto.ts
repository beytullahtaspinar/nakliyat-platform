import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { MoveOutcome } from '../../generated/prisma/enums.js';

/** "Taşındın mı, hangi firmayla?" yanıtı */
export class MoveOutcomeDto {
  @ApiProperty({ enum: MoveOutcome, description: 'PLATFORM_COMPANY: teklif veren bir firmayla, OTHER_COMPANY: başka firmayla, NOT_MOVED: henüz taşınmadım, GAVE_UP: vazgeçtim' })
  @IsEnum(MoveOutcome)
  outcome: MoveOutcome;

  @ApiPropertyOptional({ description: 'PLATFORM_COMPANY yanıtında, isteğe bağlı: teklif vermiş firmalardan hangisiyle taşındığı' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  companyId?: string;
}
