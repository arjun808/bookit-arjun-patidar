import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { Booking, BookingStatus } from './booking.model';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto';

export interface BookingResponse {
  id: string;
  hostId: string;
  startAt: Date;
  endAt: Date;
  guestName: string;
  guestEmail: string;
  status: BookingStatus;
}

function toBookingResponse(booking: Booking): BookingResponse {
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

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateBookingDto): Promise<BookingResponse> {
    const booking = await this.bookingsService.create(dto);
    return toBookingResponse(booking);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<BookingResponse> {
    const booking = await this.bookingsService.cancel(id);
    return toBookingResponse(booking);
  }

  @Get()
  async list(@Query() query: ListBookingsQueryDto): Promise<BookingResponse[]> {
    const bookings = await this.bookingsService.list(query);
    return bookings.map(toBookingResponse);
  }
}
