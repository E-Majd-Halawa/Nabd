import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { BookingInput, BookingLookupInput, BookingService } from './booking.service';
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

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_BOOK_LIMIT, ttl: 600000 } })
  @Get('slots')
  slots(@Query('doctorId') doctorId: string, @Query('date') date: string) {
    return this.svc.publicSlots(Number(doctorId), date);
  }

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_BOOK_LIMIT, ttl: 600000 } })
  @HttpCode(200)
  @Post('booking/lookup')
  lookup(@Body() dto: BookingLookupInput) {
    return this.svc.lookup(dto);
  }

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_BOOK_LIMIT, ttl: 600000 } })
  @HttpCode(200)
  @Post('booking/cancel')
  cancel(@Body() dto: BookingLookupInput) {
    return this.svc.cancelOwn(dto);
  }
}
