/**
 * 原始配置来源端口：只读取 unknown 数据，不做业务校验。
 * manifest 也作为名为 "manifest" 的集合读取。
 */
export interface ConfigSource {
  loadCollection(collectionName: string): Promise<unknown>;
}
