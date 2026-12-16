import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const CALL_CHANNELS = ['web', 'app'] as const;

/** "Ara" düğmesine basıldığı yer */
export class QuoteCallDto {
  @ApiProperty({ enum: CALL_CHANNELS })
  @IsIn(CALL_CHANNELS)
  channel!: (typeof CALL_CHANNELS)[number];
}
