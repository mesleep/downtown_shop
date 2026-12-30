import {
  Color,
  Component,
  EventTouch,
  Graphics,
  Label,
  Node,
  Sprite,
  UITransform,
  _decorator,
} from "cc";
import type { GameSession } from "../../application/session/GameSession";
import type { JoystickInputState } from "../../application/world/PlayerInput";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { SeasonId } from "../../domain/time/GameCalendar";
import { VirtualInteractButton } from "../input/VirtualInteractButton";
import { VirtualJoystick } from "../input/VirtualJoystick";
import { formatYuan } from "../ui/MoneyFormat";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";
import type { CheckoutCashFeedbackAnchors } from "../checkout/CheckoutCashFeedbackView";

const { ccclass } = _decorator;

const SEASON_NAMES: Record<SeasonId, string> = {
  spring: "春季",
  summer: "夏季",
  autumn: "秋季",
  winter: "冬季",
};

const TEXT_COLOR = new Color(255, 247, 226, 255);
const RUNNING_COLOR = new Color(176, 233, 176, 255);
const PAUSED_COLOR = new Color(255, 214, 128, 255);
const MUTED_COLOR = new Color(210, 205, 188, 255);
const BUTTON_COLOR = new Color(255, 228, 168, 255);
const PROMPT_COLOR = new Color(255, 226, 150, 255);
const PANEL_COLOR = new Color(45, 42, 38, 238);
const OUTLINE_COLOR = new Color(40, 32, 27, 255);

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * TASK-002/003 临时调试 HUD：只读展示时钟/区域/交互提示并转发输入。
 * 所有节点位于 Canvas 的 DebugHud 子节点下；不推进时钟、不读 RNG、不改 Canvas 尺寸。
 */
@ccclass("ClockDebugView")
export class ClockDebugView extends Component {
  private session: GameSession | null = null;
  private onTogglePause: (() => void) | null = null;
  private regionLabel: Label | null = null;
  public weatherLabel: () => string = () => "";
  private dateLabel: Label | null = null;
  private timeLabel: Label | null = null;
  private statusLabel: Label | null = null;
  private rngLabel: Label | null = null;
  private speedLabel: Label | null = null;
  private contentLabel: Label | null = null;
  private economyLabel: Label | null = null;
  private interactionPromptLabel: Label | null = null;
  private messageLabel: Label | null = null;
  private guidanceLabel: Label | null = null;
  private pauseButtonLabel: Label | null = null;
  private debugButtonLabel: Label | null = null;
  private customerDebugButtonLabel: Label | null = null;
  private saveButtonLabel: Label | null = null;
  private shopExteriorButtonLabel: Label | null = null;
  private soundButtonLabel: Label | null = null;
  private eventStudioButtonLabel: Label | null = null;
  private onToggleCustomerDebug: (() => void) | null = null;
  private onOpenSaveMenu: (() => void) | null = null;
  private onOpenShopExterior: (() => void) | null = null;
  private onToggleSound: (() => void) | null = null;
  private onOpenEventStudio: (() => void) | null = null;
  private onOpenShopOperation: (() => void) | null = null;
  private dailyControls: {toggle:Label;manage:Label;sleep:Label}|null=null;
  private dailyBackground:Node|null=null;
  private dailyControlsVisible=true;
  private shopOperationState: "open" | "closing" | "closed" = "open";
  private eventStudioAvailable = false;
  private debugExpanded = false;
  private hintLabel: Label | null = null;
  private backgroundGraphics: Graphics | null = null;
  private joystick: VirtualJoystick | null = null;
  private interactButton: VirtualInteractButton | null = null;
  private viewport: CameraViewport = { width: 1280, height: 720 };
  private economy: ShopEconomy | null = null;
  private pixelArt: PixelArtLibrary | null = null;
  private hudSprite: Sprite | null = null;
  private hudIcons: { clock: Sprite | null; money: Sprite | null } = { clock: null, money: null };
  private outlineApplied = false;

  protected onLoad(): void {
    this.ensureUi();
  }

  public bind(
    session: GameSession,
    onTogglePause: () => void,
    viewport: CameraViewport = { width: 1280, height: 720 },
  ): void {
    this.session = session;
    this.onTogglePause = onTogglePause;
    this.viewport = { width: viewport.width, height: viewport.height };
    this.ensureUi();
    this.applyLayout();
    if (this.rngLabel !== null) {
      this.rngLabel.string = `RNG: ${session.getRandomAlgorithm()}`;
    }
    if (this.speedLabel !== null) {
      this.speedLabel.string = `1 min = ${session.getConfig().timeSpeed.realMillisecondsPerGameMinute} ms`;
    }
    this.refresh();
  }

  public bindWorld(regionName: string, joystickState: JoystickInputState): void {
    this.ensureUi();
    if (this.regionLabel !== null) {
      this.regionLabel.string = `区域：${regionName}`;
    }
    if (this.joystick === null) {
      const joystickNode = new Node("VirtualJoystick");
      joystickNode.layer = this.node.layer;
      joystickNode.parent = this.node;
      joystickNode.setPosition(-530, -235, 0);
      const joystick = joystickNode.addComponent(VirtualJoystick);
      joystick.bind(joystickState);
      this.joystick = joystick;
    }
    if (this.interactButton === null) {
      const buttonNode = new Node("VirtualInteractButton");
      buttonNode.layer = this.node.layer;
      buttonNode.parent = this.node;
      buttonNode.setPosition(535, -238, 0);
      const button = buttonNode.addComponent(VirtualInteractButton);
      button.bind(joystickState);
      this.interactButton = button;
    }
    this.applyLayout();
  }

  public setInteractionPrompt(prompt: string | null): void {
    if (this.interactionPromptLabel !== null) {
      this.interactionPromptLabel.string = prompt === null ? "" : `[E] ${prompt}`;
    }
  }

  /** D04：所有顾客调试信息只从“调试”菜单进入，不再在地图上常驻单独按钮。 */
  public bindCustomerDebug(onToggle: () => void): void {
    this.onToggleCustomerDebug = onToggle;
  }

  /** TASK-012A：顶部紧凑“存档”按钮，打开手动保存/开始菜单。 */
  public bindSaveMenu(onOpen: () => void): void {
    this.onOpenSaveMenu = onOpen;
  }

  /** TASK-012D：顶部“店面”入口，打开外部基础自定义（立面槽位+门前前坪）。 */
  public bindShopExterior(onOpen: () => void): void {
    this.onOpenShopExterior = onOpen;
  }

  /** TASK-015D：“营业中/打烊中/已打烊”本身是营业管理入口（打烊、开门、装修）。 */
  public bindShopOperation(onOpen: () => void): void {
    this.onOpenShopOperation = onOpen;
  }

  /** Opt-in daily controls are separate from decoration and do not change older HUD layouts. */
  public bindDailyControls(toggle:()=>void,manage:()=>void,sleep:()=>void):void{
    if(this.dailyControls)return;
    const bg=new Node("DailyControlBackground");bg.layer=this.node.layer;bg.parent=this.node;bg.addComponent(UITransform);bg.addComponent(Graphics);this.dailyBackground=bg;
    const make=(name:string,title:string,action:()=>void)=>{const label=this.createLabel(name,title,18,0,0,BUTTON_COLOR,132,44);label.node.on(Node.EventType.TOUCH_END,(e:EventTouch)=>{e.propagationStopped=true;action();});return label;};
    this.dailyControls={toggle:make("DailyOperationToggle","开门营业",toggle),manage:make("DailyManagement","经营管理",manage),sleep:make("DailySleep","睡觉",sleep)};
    this.applyLayout();this.applyOperationLabel();
  }
  public setDailyControlsVisible(visible:boolean):void{if(this.dailyControlsVisible===visible)return;this.dailyControlsVisible=visible;this.applyLayout();}
  public setShopOperationState(state: "open" | "closing" | "closed"): void {
    this.shopOperationState = state;
    this.applyOperationLabel();
  }

  private applyOperationLabel(): void {
    if (this.statusLabel === null) return;
    if(this.dailyControls){this.dailyControls.toggle.string=this.shopOperationState==="closed"?"开门营业":this.shopOperationState==="closing"?"取消打烊":"停止营业";}
    if (this.session?.isPaused() === true) {
      this.statusLabel.string = "已暂停";
      this.statusLabel.color = PAUSED_COLOR;
      return;
    }
    if (this.shopOperationState === "closing") {
      this.statusLabel.string = this.dailyControls?"打烊中…":"打烊中… ▾";
      this.statusLabel.color = new Color(255, 190, 120, 255);
    } else if (this.shopOperationState === "closed") {
      this.statusLabel.string = this.dailyControls?"已打烊":"已打烊 ▾";
      this.statusLabel.color = new Color(180, 215, 235, 255);
    } else {
      this.statusLabel.string = this.dailyControls?"营业中":"营业中 ▾";
      this.statusLabel.color = RUNNING_COLOR;
    }
  }

  private handleShopOperationTouch(event: EventTouch): void {
    event.propagationStopped = true;
    this.onOpenShopOperation?.();
  }

  /** TASK-012D：店面改造面板打开时收起虚拟摇杆/交互按钮，避免压住面板确认/取消。 */
  public setWorldControlsVisible(visible: boolean): void {
    if (this.joystick !== null && this.joystick.node.isValid) this.joystick.node.active = visible;
    if (this.interactButton !== null && this.interactButton.node.isValid) this.interactButton.node.active = visible;
  }

  private handleShopExteriorTouch(event: EventTouch): void {
    event.propagationStopped = true;
    this.onOpenShopExterior?.();
  }

  /** TASK-014A/C：HUD 声音开关（一键静音/恢复，语音/音量细调留待后续设置面板）。 */
  public bindSoundToggle(onToggle: () => void): void {
    this.onToggleSound = onToggle;
  }

  public setSoundEnabled(enabled: boolean): void {
    if (this.soundButtonLabel === null) return;
    this.soundButtonLabel.string = enabled ? "♪ 开" : "♪ 关";
    this.soundButtonLabel.color = enabled ? new Color(255, 222, 150, 255) : MUTED_COLOR;
  }

  private handleSoundTouch(event: EventTouch): void {
    event.propagationStopped = true;
    this.onToggleSound?.();
  }

  /** TASK-009M：H5 开发预览时在“调试 ▾”面板内露出“事件工坊”；微信小游戏/非 H5 隐藏。 */
  public bindEventStudio(onOpen: () => void, available: boolean): void {
    this.onOpenEventStudio = onOpen;
    this.eventStudioAvailable = available;
    this.ensureUi();
    this.applyLayout();
  }

  /** TASK-009A/D：像素 HUD 底板与图标；缺资源时保持旧 Graphics 顶栏。 */
  public bindPixelArt(art: PixelArtLibrary | null): void {
    this.pixelArt = art;
    this.ensureUi();
    this.applyOutline();
    this.applyLayout();
  }

  public isDebugExpanded(): boolean { return this.debugExpanded; }

  public setContentInfo(contentVersion: string, itemCount: number): void {
    if (this.contentLabel !== null) {
      this.contentLabel.string = `Development Build · 内容 v${contentVersion} · 商品 ${itemCount}`;
    }
  }

  /** TASK-005 只读调试摘要：格式化只在此表现层进行，核心只保存整数分。 */
  public bindEconomy(economy: ShopEconomy): void {
    this.economy = economy;
    this.refresh();
  }

  public showMessage(message: string | null): void {
    if (this.messageLabel !== null) {
      this.messageLabel.string = message ?? "";
    }
  }

  public setGuidance(guidance: string): void {
    if (this.guidanceLabel !== null) {
      this.guidanceLabel.string = guidance;
    }
  }

  public clearTouchControls(): void {
    this.joystick?.reset();
  }

  public refresh(): void {
    if (this.session === null) {
      return;
    }
    const date = this.session.getDate();
    const paused = this.session.isPaused();
    if (this.dateLabel !== null) {
      this.dateLabel.string = `第${date.year}年 · ${SEASON_NAMES[date.seasonId][0]}${date.dayOfSeason}日`;
    }
    if (this.timeLabel !== null) {
      this.timeLabel.string = `${pad2(date.hour)}:${pad2(date.minute)}  ${this.weatherLabel()}`;
    }
    this.applyOperationLabel();
    if (this.pauseButtonLabel !== null) {
      this.pauseButtonLabel.string = paused ? "恢复（空格）" : "暂停（空格）";
    }
    if (this.economyLabel !== null && this.economy !== null) {
      this.economyLabel.string =
        `资金 ${formatYuan(this.economy.getWalletBalanceCents())} · 库存 ${this.economy.getTotalInventoryQuantity()} 件`;
    }
    if (this.debugButtonLabel !== null) this.debugButtonLabel.string = this.debugExpanded ? "调试 ▴" : "调试 ▾";
  }

  /**
   * TASK-009H：收款特效的 HUD 锚点（本地坐标，与 DebugHud 子节点/特效父节点一致）。
   * 金额锚点取资金标签中心；金币光晕取 HUD 资金图标；labelNode 用于 140ms 轻弹。
   */
  public getCashFeedbackAnchors(): CheckoutCashFeedbackAnchors | null {
    const label = this.economyLabel;
    if (label === null || !label.node.isValid) return null;
    const iconNode = this.hudIcons.money?.node ?? null;
    return {
      amount: { x: label.node.position.x, y: label.node.position.y },
      moneyIcon: iconNode !== null && iconNode.isValid ? { x: iconNode.position.x, y: iconNode.position.y } : null,
      labelNode: label.node,
    };
  }

  protected onDestroy(): void {
    const pauseNode = this.pauseButtonLabel?.node ?? null;
    if (pauseNode !== null && pauseNode.isValid) {
      pauseNode.off(Node.EventType.TOUCH_END, this.handlePauseTouch, this);
    }
    const debugNode = this.debugButtonLabel?.node ?? null;
    if (debugNode !== null && debugNode.isValid) debugNode.off(Node.EventType.TOUCH_END, this.handleDebugTouch, this);
    const customerDebugNode = this.customerDebugButtonLabel?.node ?? null;
    if (customerDebugNode !== null && customerDebugNode.isValid) customerDebugNode.off(Node.EventType.TOUCH_END, this.handleCustomerDebugTouch, this);
    const saveNode = this.saveButtonLabel?.node ?? null;
    if (saveNode !== null && saveNode.isValid) saveNode.off(Node.EventType.TOUCH_END, this.handleSaveTouch, this);
    const eventStudioNode = this.eventStudioButtonLabel?.node ?? null;
    if (eventStudioNode !== null && eventStudioNode.isValid) eventStudioNode.off(Node.EventType.TOUCH_END, this.handleEventStudioTouch, this);
    const soundNode = this.soundButtonLabel?.node ?? null;
    if (soundNode !== null && soundNode.isValid) soundNode.off(Node.EventType.TOUCH_END, this.handleSoundTouch, this);
    this.onToggleCustomerDebug = null;
    this.onToggleSound = null;
    this.onOpenSaveMenu = null;
    this.onOpenEventStudio = null;
    this.session = null;
    this.economy = null;
    this.onTogglePause = null;
    this.joystick = null;
    this.interactButton = null;
  }

  private ensureUi(): void {
    if (this.dateLabel !== null) {
      return;
    }

    this.backgroundGraphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);

    this.regionLabel = this.createLabel("Region", "", 28, -420, 304, TEXT_COLOR);
    this.dateLabel = this.createLabel("Date", "", 24, -420, 263, TEXT_COLOR);
    this.timeLabel = this.createLabel("Time", "08:00", 46, -420, 214, TEXT_COLOR);
    this.statusLabel = this.createLabel("Status", "Running", 28, -420, 168, RUNNING_COLOR);
    this.statusLabel.node.on(Node.EventType.TOUCH_END, this.handleShopOperationTouch, this);
    this.rngLabel = this.createLabel("Random", "", 20, -420, 126, MUTED_COLOR);
    this.speedLabel = this.createLabel("Speed", "", 20, -420, 98, MUTED_COLOR);
    this.contentLabel = this.createLabel(
      "ContentInfo",
      "",
      18,
      -420,
      140,
      new Color(190, 225, 180, 255),
    );
    this.economyLabel = this.createLabel(
      "EconomyInfo",
      "",
      18,
      -420,
      112,
      new Color(255, 222, 150, 255),
    );
    this.pauseButtonLabel = this.createLabel(
      "PauseButton",
      "暂停（空格）",
      24,
      -420,
      54,
      BUTTON_COLOR,
      260,
      48,
    );
    this.pauseButtonLabel.node.on(Node.EventType.TOUCH_END, this.handlePauseTouch, this);
    this.debugButtonLabel = this.createLabel("HudDebugToggle", "调试 ▾", 17, 0, 0, BUTTON_COLOR, 90, 34);
    this.debugButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleDebugTouch, this);
    this.customerDebugButtonLabel = this.createLabel("HudCustomerDebugToggle", "顾客调试面板", 16, 0, 0, BUTTON_COLOR, 180, 36);
    this.customerDebugButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleCustomerDebugTouch, this);
    this.saveButtonLabel = this.createLabel("HudSaveMenuToggle", "存档", 17, 0, 0, BUTTON_COLOR, 74, 34);
    this.saveButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleSaveTouch, this);
    this.shopExteriorButtonLabel = this.createLabel("HudShopExteriorToggle", "店面", 17, 0, 0, BUTTON_COLOR, 64, 34);
    this.shopExteriorButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleShopExteriorTouch, this);
    this.soundButtonLabel = this.createLabel("HudSoundToggle", "♪ 开", 17, 0, 0, new Color(255, 222, 150, 255), 60, 34);
    this.soundButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleSoundTouch, this);
    // TASK-009M：仅调试面板展开且恒为 H5 开发预览时显示（微信小游戏/非 H5 永远隐藏）。
    this.eventStudioButtonLabel = this.createLabel("HudEventStudioToggle", "事件工坊", 16, 0, 0, BUTTON_COLOR, 120, 36);
    this.eventStudioButtonLabel.node.on(Node.EventType.TOUCH_END, this.handleEventStudioTouch, this);
    this.eventStudioButtonLabel.node.active = false;

    this.hintLabel = this.createLabel(
      "Hint",
      "WASD / 方向键移动 · E 交互 · 空格暂停",
      20,
      0,
      286,
      MUTED_COLOR,
    );
    this.interactionPromptLabel = this.createLabel("InteractionPrompt", "", 30, 0, -250, PROMPT_COLOR);
    this.messageLabel = this.createLabel(
      "Message",
      "",
      22,
      0,
      -205,
      TEXT_COLOR,
      920,
      58,
      true,
    );
    this.guidanceLabel = this.createLabel(
      "Guidance",
      "",
      21,
      0,
      -318,
      new Color(205, 228, 238, 255),
      1040,
      38,
    );
    this.applyLayout();
  }

  /**
   * 设计分辨率固定宽度 1280，不同横屏比例下可见高度不同（例如 16:9 为 720，手机长屏更矮）。
   * HUD 以真实可见尺寸四角/上下锚定，避免使用 1280×720 固定坐标造成刘海屏裁切。
   */
  private applyLayout(): void {
    const halfWidth = this.viewport.width / 2;
    const halfHeight = this.viewport.height / 2;
    // 正式玩家 HUD：顶部紧凑横向状态栏约占可见高度 5%–8%；详细调试默认收纳。
    const barHeight = Math.max(44, Math.min(58, Math.round(this.viewport.height * 0.072)));
    const barTop = halfHeight - 6;
    const barCenter = barTop - barHeight / 2;
    const background = this.backgroundGraphics;
    const hudFrame = this.pixelArt?.getUi("hud_bg") ?? null;
    if (hudFrame !== null) {
      if (this.hudSprite === null) {
        const hudNode = new Node("HudPixelBar");
        hudNode.layer = this.node.layer;
        hudNode.parent = this.node;
        hudNode.addComponent(UITransform);
        this.hudSprite = hudNode.addComponent(Sprite);
        this.hudSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        this.hudSprite.type = Sprite.Type.SIMPLE;
        hudNode.setSiblingIndex(0);
      }
      this.hudSprite.spriteFrame = hudFrame;
      const hudNode = this.hudSprite.node;
      hudNode.active = true;
      hudNode.getComponent(UITransform)?.setContentSize(this.viewport.width - 20, barHeight + 10);
      hudNode.setPosition(0, barCenter, 0);
    } else if (this.hudSprite !== null) {
      this.hudSprite.node.active = false;
    }
    if (background !== null) {
      background.clear();
      if (hudFrame === null) {
        background.fillColor = PANEL_COLOR;
        background.roundRect(-halfWidth + 10, barTop - barHeight, this.viewport.width - 20, barHeight, 12);
        background.fill();
      }
      if (this.debugExpanded) {
        background.fillColor = new Color(32, 33, 34, 236);
        background.roundRect(-halfWidth + 12, barTop - barHeight - 278, Math.min(470, this.viewport.width - 24), 270, 10);
        background.fill();
      }
    }
    const place = (label: Label | null, x: number, y: number, visible = true): void => {
      if (label === null) return;
      label.node.active = visible;
      label.node.setPosition(x, y, 0);
    };
    const left = -halfWidth + 20;
    place(this.dateLabel, left + 91, barCenter, true);
    place(this.timeLabel, left + 217, barCenter, true);
    place(this.economyLabel, left + 430, barCenter, true);
    place(this.statusLabel, left + 620, barCenter, true);
    // 右侧为微信系统胶囊保留安全区；暂停/调试均左移，不放在胶囊下方。
    place(this.pauseButtonLabel, halfWidth - 240, barCenter, true);
    place(this.debugButtonLabel, halfWidth - 370, barCenter, true);
    place(this.saveButtonLabel, halfWidth - 500, barCenter, true);
    place(this.shopExteriorButtonLabel, halfWidth - 576, barCenter, true);
    place(this.soundButtonLabel, halfWidth - 118, barCenter, true);
    place(this.customerDebugButtonLabel, -halfWidth + 296, barTop - barHeight - 246, this.debugExpanded);
    place(this.eventStudioButtonLabel, -halfWidth + 72, barTop - barHeight - 246, this.debugExpanded && this.eventStudioAvailable);
    // 调试面板关闭时不渲染技术信息、区域内部ID、RNG/倍率/版本等；可触摸“调试”展开。
    place(this.regionLabel, left + 130, barTop - barHeight - 28, this.debugExpanded);
    place(this.rngLabel, left + 130, barTop - barHeight - 64, this.debugExpanded);
    place(this.speedLabel, left + 130, barTop - barHeight - 96, this.debugExpanded);
    place(this.contentLabel, left + 130, barTop - barHeight - 128, this.debugExpanded);
    place(this.hintLabel, 0, barTop - barHeight - 30, this.debugExpanded);
    this.dateLabel?.node.setScale(1, 1, 1);
    // 像素 HUD 可读性验收：1280×720 适当放大中文状态栏字号，不改变布局/触摸区域。
    if (this.dateLabel !== null) this.dateLabel.fontSize = 19;
    if (this.timeLabel !== null) this.timeLabel.fontSize = 23;
    if (this.economyLabel !== null) this.economyLabel.fontSize = 20;
    if (this.statusLabel !== null) this.statusLabel.fontSize = 18;
    if (this.pauseButtonLabel !== null) this.pauseButtonLabel.fontSize = 20;
    if (this.saveButtonLabel !== null) this.saveButtonLabel.fontSize = 18;
    if (this.debugButtonLabel !== null) this.debugButtonLabel.fontSize = 18;
    this.pauseButtonLabel?.node.getComponent(UITransform)?.setContentSize(170, 42);
    this.debugButtonLabel?.node.getComponent(UITransform)?.setContentSize(74, 34);
    this.saveButtonLabel?.node.getComponent(UITransform)?.setContentSize(74, 34);
    if (this.shopExteriorButtonLabel !== null) {
      this.shopExteriorButtonLabel.fontSize = 18;
      this.shopExteriorButtonLabel.node.getComponent(UITransform)?.setContentSize(64, 34);
    }
    if (this.soundButtonLabel !== null) {
      this.soundButtonLabel.fontSize = 17;
      this.soundButtonLabel.node.getComponent(UITransform)?.setContentSize(60, 34);
    }
    if(this.dailyControls&&this.dailyBackground){
      const visible=this.dailyControlsVisible&&!this.debugExpanded;
      this.dailyBackground.active=visible;const g=this.dailyBackground.getComponent(Graphics)!;g.clear();
      const y=barTop-barHeight-77;const labels=[this.dailyControls.toggle,this.dailyControls.manage,this.dailyControls.sleep];
      labels.forEach((label,i)=>{const x=left+66+i*143;place(label,x,y,visible);if(visible){g.fillColor=new Color(i===0?49:36,i===0?115:76,i===0?87:83,245);g.strokeColor=new Color(127,181,164);g.lineWidth=1.5;g.roundRect(x-66,y-22,132,44,8);g.fill();g.stroke();}});
    }
    this.placeHudIcons(left, barCenter);
    this.interactionPromptLabel?.node.setPosition(0, -(halfHeight - 110), 0);
    this.messageLabel?.node.setPosition(0, -(halfHeight - 180), 0);
    this.guidanceLabel?.node.setPosition(0, -halfHeight + 34, 0);
    this.joystick?.node.setPosition(-halfWidth + 110, -(halfHeight - 125), 0);
    this.interactButton?.node.setPosition(halfWidth - 105, -(halfHeight - 122), 0);
  }

  private placeHudIcons(left: number, barCenter: number): void {
    this.placeHudIcon("clock", "icon_clock", left + 11, barCenter, 24);
    this.placeHudIcon("money", "icon_money", left + 303, barCenter, 30);
  }

  private placeHudIcon(key: "clock" | "money", iconName: string, x: number, y: number, size: number): void {
    const frame = this.pixelArt?.getIcon(iconName) ?? null;
    if (frame === null) {
      if (this.hudIcons[key] !== null) this.hudIcons[key]!.node.active = false;
      return;
    }
    if (this.hudIcons[key] === null) {
      const node = new Node(`HudIcon_${key}`);
      node.layer = this.node.layer;
      node.parent = this.node;
      node.addComponent(UITransform);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = frame;
      node.getComponent(UITransform)?.setContentSize(size, size);
      node.setSiblingIndex(1);
      this.hudIcons[key] = sprite;
    }
    const sprite = this.hudIcons[key]!;
    sprite.node.active = true;
    sprite.spriteFrame = frame;
    sprite.node.getComponent(UITransform)?.setContentSize(size, size);
    sprite.node.setPosition(x, y, 0);
  }

  private applyOutline(): void {
    if (this.outlineApplied || this.pixelArt === null) return;
    this.outlineApplied = true;
    for (const label of [
      this.dateLabel, this.timeLabel, this.economyLabel, this.statusLabel, this.pauseButtonLabel,
      this.debugButtonLabel, this.saveButtonLabel, this.shopExteriorButtonLabel, this.soundButtonLabel, this.guidanceLabel, this.messageLabel, this.promptLabelForOutline(),
    ]) {
      if (label === null) continue;
      label.enableOutline = true;
      label.outlineColor = OUTLINE_COLOR;
      label.outlineWidth = label === this.guidanceLabel || label === this.messageLabel ? 3 : 1;
    }
  }

  private promptLabelForOutline(): Label | null {
    return this.interactionPromptLabel;
  }

  private createLabel(
    name: string,
    text: string,
    fontSize: number,
    x: number,
    y: number,
    color: Color,
    width?: number,
    height?: number,
    wrap = false,
  ): Label {
    const child = new Node(name);
    child.layer = this.node.layer;
    child.parent = this.node;
    const transform = child.addComponent(UITransform);
    if (width !== undefined && height !== undefined) {
      transform.setContentSize(width, height);
    }
    const label = child.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.25);
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.enableWrapText = wrap;
    label.overflow = width !== undefined ? Label.Overflow.CLAMP : Label.Overflow.NONE;
    child.setPosition(x, y, 0);
    return label;
  }

  private handlePauseTouch(): void {
    if (this.onTogglePause !== null) {
      this.onTogglePause();
    }
  }

  private handleDebugTouch(): void {
    this.debugExpanded = !this.debugExpanded;
    this.applyLayout();
    this.refresh();
  }

  private handleCustomerDebugTouch(): void {
    this.onToggleCustomerDebug?.();
  }

  private handleSaveTouch(): void {
    this.onOpenSaveMenu?.();
  }

  private handleEventStudioTouch(): void {
    this.onOpenEventStudio?.();
  }
}
