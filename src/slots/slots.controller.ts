import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { GetSlotsQueryDto } from './dto/get-slots-query.dto';
import { type AvailableSlotsResponse, SlotsService } from './slots.service';

@Controller('hosts')
export class SlotsController {
  constructor(private readonly slotsService: SlotsService) {}

  @Get(':id/slots')
  getAvailableSlots(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: GetSlotsQueryDto,
  ): Promise<AvailableSlotsResponse> {
    return this.slotsService.getAvailableSlots(id, query.date);
  }
}
