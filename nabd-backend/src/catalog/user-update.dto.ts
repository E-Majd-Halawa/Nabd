import { IsString, IsEnum, IsOptional, IsBoolean, IsNotEmpty, IsNumberString } from 'class-validator';
import { Transform } from 'class-transformer';
import { UserRole } from '../entities/core.entities';

// All fields optional: only what is present changes. `password` blank/empty
// means "keep the current password"; `doctorId: null` clears the doctor link.
export class UserUpdateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  username?: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return String(value);
  })
  @IsNumberString()
  doctorId?: string | null;
}
