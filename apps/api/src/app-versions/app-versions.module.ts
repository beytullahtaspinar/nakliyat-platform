import { Module } from '@nestjs/common';
import { AdminAppVersionsController, AppVersionsController } from './app-versions.controller.js';
import { AppVersionsService } from './app-versions.service.js';

@Module({
  controllers: [AppVersionsController, AdminAppVersionsController],
  providers: [AppVersionsService],
})
export class AppVersionsModule {}
