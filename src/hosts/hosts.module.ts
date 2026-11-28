import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { Host } from './host.model';
import { HostsController } from './hosts.controller';
import { HostsService } from './hosts.service';

@Module({
  imports: [SequelizeModule.forFeature([Host])],
  controllers: [HostsController],
  providers: [HostsService],
  exports: [HostsService],
})
export class HostsModule {}
