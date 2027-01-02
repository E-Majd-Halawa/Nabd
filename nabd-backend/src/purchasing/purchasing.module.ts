import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './supplier.entity';
import { Notification } from '../entities/ops.entities';
import { Supply } from './supply.entity';
import { SupplyMovement } from './supply-movement.entity';
import { Purchase } from './purchase.entity';
import { PurchasePayment } from './purchase-payment.entity';
import { PurchasingService } from './purchasing.service';
import {
  SuppliersController,
  SuppliesController,
  PurchasesController,
  PurchasePaymentsController,
  PurchasePrintController,
  SupplyLogController,
} from './purchasing.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, Supply, SupplyMovement, Purchase, PurchasePayment, Notification])],
  controllers: [
    SuppliersController,
    SuppliesController,
    PurchasesController,
    PurchasePaymentsController,
    PurchasePrintController,
    SupplyLogController,
  ],
  providers: [PurchasingService],
  exports: [PurchasingService],
})
export class PurchasingModule {}
