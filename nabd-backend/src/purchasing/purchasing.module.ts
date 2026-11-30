import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './supplier.entity';
import { Supply } from './supply.entity';
import { SupplyMovement } from './supply-movement.entity';
import { Purchase } from './purchase.entity';
import { PurchasingService } from './purchasing.service';
import { SuppliersController, SuppliesController, PurchasesController } from './purchasing.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, Supply, SupplyMovement, Purchase])],
  controllers: [SuppliersController, SuppliesController, PurchasesController],
  providers: [PurchasingService],
  exports: [PurchasingService],
})
export class PurchasingModule {}
