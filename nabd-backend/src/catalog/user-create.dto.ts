import { IsString, IsEnum, IsOptional, IsBoolean, IsNotEmpty, IsNumberString } from 'class-validator';
import { Transform } from 'class-transformer';
import { UserRole } from '../entities/core.entities';

export class UserCreateDto {
  @IsString()
  @IsNotEmpty()
  username: string;

  @IsString()
  @IsNotEmpty()
  password: string;

  @IsEnum(UserRole)
  role: UserRole;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  // users.html sends the linked doctor id as a string; accept numbers too.
  @IsOptional()
  @Transform(({ value }) =>
    value === null || value === undefined || value === '' ? undefined : String(value),
  )
  @IsNumberString()
  doctorId?: string;
}
