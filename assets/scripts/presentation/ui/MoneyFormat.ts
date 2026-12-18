/** 表现层统一把整数分格式化为 ¥ 字符串；核心不存此类字符串。 */
export function formatYuan(cents: number): string {
  const value = BigInt(cents);
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  const yuan = absolute / 100n;
  const remainder = absolute % 100n;
  return `${sign}¥${yuan.toString()}.${remainder.toString().padStart(2, "0")}`;
}
