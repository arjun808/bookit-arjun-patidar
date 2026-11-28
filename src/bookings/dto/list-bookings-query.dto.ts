import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { BookingStatus } from '../booking.model';

export class ListBookingsQueryDto {
  @IsUUID()
  hostId: string;

  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}
