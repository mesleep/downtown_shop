import { director } from "cc";
import type {
  SceneLoader,
  WorldNavigation,
} from "../../application/world/WorldNavigation";

/**
 * 把 Cocos director.loadScene 适配为 SceneLoader；业务暂停/回滚由 WorldNavigation 处理。
 * 同一控制器同一时刻只允许一个切换；失败后通知 HUD 并允许重试。
 */
export class SceneTransitionController {
  private inProgress = false;

  private readonly loader: SceneLoader = {
    loadScene: (sceneName: string): Promise<void> =>
      new Promise((resolve, reject) => {
        let started = false;
        try {
          started = director.loadScene(sceneName, (error) => {
            if (error !== null) {
              reject(error);
            } else {
              resolve();
            }
          });
        } catch (error: unknown) {
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        if (!started) {
          reject(new Error(`Scene loader refused ${sceneName}.`));
        }
      }),
  };

  public constructor(
    private readonly navigation: WorldNavigation,
    private readonly beforeLoad: () => void,
    private readonly onError: (error: Error) => void,
  ) {}

  public async transitionToExit(exitId: string): Promise<boolean> {
    if (this.inProgress) {
      return false;
    }
    this.inProgress = true;
    this.beforeLoad();
    try {
      await this.navigation.transitionToExit(exitId, this.loader);
      return true;
    } catch (error: unknown) {
      this.onError(error instanceof Error ? error : new Error(String(error)));
      return false;
    } finally {
      this.inProgress = false;
    }
  }
}
