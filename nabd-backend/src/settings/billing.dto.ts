import { IsInt, Min } from 'class-validator';

export class BillingDto {
  @IsInt()
  @Min(1)
  visitServiceId: number = 0;
}
