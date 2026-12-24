import { CancelSaleOrder } from "../economy/CancelSaleOrder";
import { ReserveSaleOrder } from "../economy/ReserveSaleOrder";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { CustomerOrderLink, CustomerReservationGateway } from "../../domain/customer/CustomerStoreSimulation";

export type CustomerOrderUnitPriceResolver = (containerId: string, itemId: string, basePriceCents: number) => number;

/** TASK-007B 应用层适配：顾客真实预留/取消只转发既有经济核心用例，禁止另建库存或收入。 */
export class ShopEconomyCustomerGateway implements CustomerReservationGateway {
  public constructor(
    private readonly economy: ShopEconomy,
    /** TASK-011D/012E：可选有效单价解析（店内区域装饰价格修正→裁剪）；缺省使用实际零售价。 */
    private readonly effectiveUnitPriceCents?: CustomerOrderUnitPriceResolver,
  ) {}
  public reserve(command: { readonly orderId: string; readonly shopId: string; readonly customerId: string; readonly lines: readonly { readonly itemId: string; readonly containerId: string; readonly quantity: number }[] }): { readonly orderId: string; readonly totalCents: number } {
    if (command.shopId !== this.economy.shopId) throw new Error("CUSTOMER_ORDER_SHOP_MISMATCH");
    // 顾客计划里的 quotedUnitPriceCents 来自同一有效定价；预留订单时锁定该有效单价，后续收银/收入按订单行结算。
    const lines = command.lines.map((line) => {
      const base = this.economy.getRetailPrice(line.itemId);
      const unitPriceCents = this.effectiveUnitPriceCents === undefined ? base : this.effectiveUnitPriceCents(line.containerId, line.itemId, base);
      return { ...line, unitPriceCents };
    });
    return new ReserveSaleOrder(this.economy).execute({ orderId: command.orderId, shopId: command.shopId, customerId: command.customerId, lines });
  }
  public cancel(orderId: string): void { new CancelSaleOrder(this.economy).execute({ orderId }); }
  public inspect(orderId: string): CustomerOrderLink | null {
    const order = this.economy.getOrder(orderId);
    if (order === null) return null;
    return { orderId: order.orderId, shopId: order.shopId, customerId: order.customerId, status: order.status,
      lines: order.lines.map((l) => ({ itemId: l.itemId, containerId: l.containerId, quantity: l.quantity, unitPriceCents: l.unitPriceCents })) };
  }
}
