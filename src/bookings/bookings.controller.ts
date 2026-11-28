import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { BookingStatus } from './booking.model';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

export interface BookingResponse {
  id: string;
  hostId: string;
  startAt: Date;
  endAt: Date;
  guestName: string;
  guestEmail: string;
  status: BookingStatus;
}

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateBookingDto): Promise<BookingResponse> {
    const booking = await this.bookingsService.create(dto);

    return {
      id: booking.id,
      hostId: booking.hostId,
      startAt: booking.startAt,
      endAt: booking.endAt,
      guestName: booking.guestName,
      guestEmail: booking.guestEmail,
      status: booking.status,
    };
  }
}
