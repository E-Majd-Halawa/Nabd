import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Perm, Public } from '../common/decorators';
import { THROTTLE_PUBLIC_REVIEW_LIMIT } from '../common/throttle.config';
import { ReviewsService } from './reviews.service';
import { BulkReviewDto, ReviewSubmitDto } from './site.dto';

type AuthedReq = { user: { id: number } };

@Controller('public')
export class PublicReviewsController {
  constructor(private readonly svc: ReviewsService) {}

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_REVIEW_LIMIT, ttl: 600000 } })
  @Post('reviews')
  submit(@Body() dto: ReviewSubmitDto) {
    return this.svc.submit(dto);
  }
}

@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly svc: ReviewsService) {}

  @Perm('review.list')
  @Get()
  list(@Query() query: Record<string, unknown>) {
    return this.svc.adminList(query);
  }

  @Perm('manage')
  @Post('bulk')
  @HttpCode(200)
  bulk(@Req() req: AuthedReq, @Body() dto: BulkReviewDto) {
    return this.svc.bulk(req.user.id, dto);
  }

  @Perm('review.approve')
  @Put(':id/approve')
  approve(@Req() req: AuthedReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.approve(req.user.id, id);
  }

  @Perm('review.hide')
  @Put(':id/hide')
  hide(@Req() req: AuthedReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.hide(req.user.id, id);
  }

  @Perm('review.delete')
  @Delete(':id')
  remove(@Req() req: AuthedReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(req.user.id, id);
  }
}
