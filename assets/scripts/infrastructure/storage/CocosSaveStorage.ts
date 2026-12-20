import { sys } from "cc";
import type { SaveStoragePort } from "./SaveStoragePort";

/**
 * Cocos Creator / H5 / WeChat local storage adapter. This is the only save file that
 * imports the engine; application/save and SaveSlotStore remain platform-independent.
 */
export class CocosSaveStorage implements SaveStoragePort {
  public read(key: string): string | null {
    return sys.localStorage.getItem(key);
  }

  public write(key: string, value: string): void {
    sys.localStorage.setItem(key, value);
  }

  public remove(key: string): void {
    sys.localStorage.removeItem(key);
  }
}
