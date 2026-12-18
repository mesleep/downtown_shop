/** TUNING：正式收银服务参数；金额/收入仍只由经济核心结算。 */
export interface CheckoutRulesConfig {
  readonly schemaVersion: 1;
  readonly cashServiceMinutes: number;
  readonly scanServiceMinutes: number;
  readonly scanEquipmentId: string;
  readonly allowScanFallbackToCash: boolean;
}
export const DEFAULT_CHECKOUT_RULES: CheckoutRulesConfig = Object.freeze({
  schemaVersion: 1, cashServiceMinutes: 12, scanServiceMinutes: 6,
  scanEquipmentId: "equipment_qr_payment", allowScanFallbackToCash: true,
});
