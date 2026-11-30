import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './supplier.entity';
import { Supply } from './supply.entity';
import { SupplyMovement } from './supply-movement.entity';
import { PurchasingService } from './purchasing.service';
import { SuppliersController, SuppliesController } from './purchasing.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, Supply, SupplyMovement])],
  controllers: [SuppliersController, SuppliesController],
  providers: [PurchasingService],
  exports: [PurchasingService],
})
export class PurchasingModule {}
