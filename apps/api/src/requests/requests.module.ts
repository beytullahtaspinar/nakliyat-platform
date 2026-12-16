import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';
import { RouteService } from './route-service.js';
import { RequestFollowUpService } from './request-follow-up.service.js';

@Module({
  imports: [MediaModule, VerificationModule],
  controllers: [RequestsController],
  providers: [RequestsService, RouteService, RequestFollowUpService],
})
export class RequestsModule {}
