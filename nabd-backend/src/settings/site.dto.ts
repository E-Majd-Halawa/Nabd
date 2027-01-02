import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ContactDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  whatsapp?: string | null;

  // snake_case aliases accepted from the admin plan contract
  @IsOptional()
  @IsString()
  @MaxLength(32)
  contact_phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contact_email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  facebook?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  instagram?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  twitter?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  tiktok?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  youtube?: string | null;
}

export class AddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  addressAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  addressEn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address_en?: string | null;
}

export class HoursDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  hoursAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hoursEn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  emergencyHoursAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  emergencyHoursEn?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24)
  openHr?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24)
  closeHr?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hours_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hours_en?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  emergency_hours_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  emergency_hours_en?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24)
  open_hr?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(24)
  close_hr?: number;
}

export class MapDto {
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  lat?: number | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  lng?: number | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  mapLat?: number | null;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  mapLng?: number | null;
}

export class LogoDto {
  @IsString()
  logo: string = '';
}

export class HeroImageDto {
  @IsString()
  heroImage: string = '';
}

export class AboutDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  aboutAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  aboutEn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  about_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  about_en?: string | null;
}

export class SectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  titleAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  titleEn?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  textAr?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  textEn?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  photos?: string[] | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title_en?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text_ar?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text_en?: string | null;
}

export class AiSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  baseUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  apiKey?: string | null;

  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  base_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  api_key?: string | null;

  @IsOptional()
  @IsBoolean()
  clear_api_key?: boolean;
}

export class CertificateDto {
  @IsString()
  @MaxLength(120)
  title: string = '';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  issuer?: string;

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsBoolean()
  isDemo?: boolean;

  @IsOptional()
  @IsBoolean()
  is_demo?: boolean;
}

export class CertificateUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  issuer?: string;

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsBoolean()
  isDemo?: boolean;

  @IsOptional()
  @IsBoolean()
  is_demo?: boolean;
}

export class ReviewSubmitDto {
  @IsString()
  @MaxLength(100)
  name: string = '';

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number = 0;

  @IsString()
  @MaxLength(1000)
  comment: string = '';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  honeypot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export class BulkReviewDto {
  @IsIn(['approve', 'hide', 'delete'])
  action: 'approve' | 'hide' | 'delete' = 'approve';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  ids: number[] = [];
}
