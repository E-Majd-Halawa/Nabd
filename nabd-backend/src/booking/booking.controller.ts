import { Body, Controller, Get, Post } from '@nestjs/common';
import { BookingInput, BookingService } from './booking.service';
import { Public } from '../common/decorators';
import { Throttle } from '@nestjs/throttler';
import { THROTTLE_PUBLIC_BOOK_LIMIT } from '../common/throttle.config';

@Controller('public')
export class BookingController {
  constructor(private readonly svc: BookingService) {}

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_BOOK_LIMIT, ttl: 600000 } })
  @Get('doctors')
  doctors() {
    return this.svc.listDoctors();
  }

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_BOOK_LIMIT, ttl: 600000 } })
  @Post('book')
  book(@Body() dto: BookingInput) {
    return this.svc.book(dto);
  }
}
