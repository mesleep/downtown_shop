export interface PauseController {
  acquirePause(reason: string): string;
  releasePause(token: string): void;
  isPaused(): boolean;
}

export type PauseErrorCode = "INVALID_PAUSE_REASON" | "PAUSE_TOKEN_EXHAUSTED";

export class PauseError extends Error {
  public constructor(
    public readonly code: PauseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PauseError";
  }
}

/**
 * 多原因暂停令牌。令牌只存在于运行期，不是存档业务数据。
 * releasePause 对未知/已释放令牌幂等，不会触碰其他仍有效的令牌。
 */
export class PauseTokens implements PauseController {
  private readonly active = new Map<string, string>();
  private nextSequence = 0;

  public acquirePause(reason: string): string {
    if (typeof reason !== "string" || reason.trim().length === 0) {
      throw new PauseError("INVALID_PAUSE_REASON", "Pause reason must be a non-empty string.");
    }
    if (this.nextSequence >= Number.MAX_SAFE_INTEGER) {
      throw new PauseError("PAUSE_TOKEN_EXHAUSTED", "No more pause tokens are available.");
    }

    this.nextSequence += 1;
    const token = `pause-${this.nextSequence}`;
    this.active.set(token, reason);
    return token;
  }

  public releasePause(token: string): void {
    if (typeof token !== "string") {
      return;
    }
    this.active.delete(token);
  }

  public isPaused(): boolean {
    return this.active.size > 0;
  }

  public getActiveCount(): number {
    return this.active.size;
  }
}
