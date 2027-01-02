import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class BrandDto {
  @IsString()
  @MaxLength(120)
  name: string = '';

  @IsString()
  logo: string = '';

  @IsInt()
  @Min(0)
  @Max(24)
  open: number = 8;

  @IsInt()
  @Min(0)
  @Max(24)
  close: number = 17;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  hours?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  hoursEn?: string;
}
