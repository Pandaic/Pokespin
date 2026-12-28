/**
 * SpinLegion 统一鼠标 / 触屏输入控制器（C05a）。
 *
 * 职责：
 * - 将 Canvas 上的 Pointer Events（Windows 鼠标左键 / iPad 手指 / 触控笔）归一化为 `InputAction`；
 * - 坐标统一映射到 1280×720 逻辑坐标系（与 `main.ts` 的等比缩放画布一致），并夹取到逻辑边界内；
 * - 手势判定（单指针锁，仅跟踪第一个主指针）：
 *   - `tap`：按下后未超出位移阈值、未触发长按即抬起；
 *   - `long_press`：按住达到时长阈值且位移未超阈值（触发一次；之后抬起不再产生 `tap`）；
 *   - `drag_start` / `drag_move` / `drag_end`：按住后位移超出阈值即进入拖拽，`drag_start` 取按下点，
 *     `drag_end` 在抬起 / 指针取消 / 窗口失焦时发出，避免 UI 卡在拖拽态；
 * - 不依赖右键与键盘（架构铁律）：仅响应主键（`button === 0`），`contextmenu` 被抑制以便触屏长按可用；
 * - 非指针动作（`spin` / `start_wave` / `pause` / `choose_held_item`）由 UI 按钮调用 `emit()` 派发。
 *
 * 依赖方向：仅 `../core/types`（InputAction），不反向依赖 engine / render / ui / data。
 */

import type { InputAction } from "../core/types";

export interface LogicalPoint {
  x: number;
  y: number;
}

export interface PointerControllerOptions {
  /** 接收指针事件的元素（通常是 1280×720 逻辑画布） */
  target: HTMLElement;
  /** 归一化动作回调（同步调用） */
  onAction: (action: InputAction) => void;
  /** 逻辑分辨率宽度，默认 1280 */
  logicalWidth?: number;
  /** 逻辑分辨率高度，默认 720 */
  logicalHeight?: number;
  /** 长按触发时长（毫秒），默认 550；设为 0 表示关闭长按 */
  longPressMs?: number;
  /** 判定为拖拽的最小逻辑位移（逻辑像素），默认 12 */
  dragThresholdPx?: number;
  /** 是否抑制浏览器默认触摸滚动 / 长按菜单（touch-action 与 contextmenu），默认 true */
  preventBrowserGestures?: boolean;
  /** 初始是否启用，默认 true */
  enabled?: boolean;
}

export interface PointerController {
  /** 解绑全部事件监听、清理进行中的手势并恢复 target 的内联样式（不派发任何动作） */
  dispose(): void;
  /** 启用 / 停用指针输入；停用时取消进行中的手势（若处于拖拽会补发 `drag_end`） */
  setEnabled(enabled: boolean): void;
  isEnabled(): boolean;
  /** 程序化派发任意 InputAction（UI 按钮、非指针操作使用；不受 enabled 与手势状态限制） */
  emit(action: InputAction): void;
  /** 将客户端坐标（clientX / clientY）换算为夹取后的逻辑坐标 */
  toLogicalPoint(clientX: number, clientY: number): LogicalPoint;
  /** 最近一次已知的指针逻辑坐标（尚无指针事件时为 null） */
  getLastPoint(): LogicalPoint | null;
  /** 当前是否处于拖拽中 */
  isDragging(): boolean;
}

interface ActivePointer {
  pointerId: number;
  pointerType: string;
  downX: number;
  downY: number;
  lastX: number;
  lastY: number;
  dragging: boolean;
  longPressFired: boolean;
  timerId: number | null;
}

const DEFAULT_LOGICAL_WIDTH = 1280;
const DEFAULT_LOGICAL_HEIGHT = 720;
const DEFAULT_LONG_PRESS_MS = 550;
const DEFAULT_DRAG_THRESHOLD_PX = 12;

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

export function createPointerController(options: PointerControllerOptions): PointerController {
  const target = options.target;
  const onAction = options.onAction;
  const logicalWidth = options.logicalWidth ?? DEFAULT_LOGICAL_WIDTH;
  const logicalHeight = options.logicalHeight ?? DEFAULT_LOGICAL_HEIGHT;
  const longPressMs = Math.max(0, options.longPressMs ?? DEFAULT_LONG_PRESS_MS);
  const dragThresholdPx = Math.max(1, options.dragThresholdPx ?? DEFAULT_DRAG_THRESHOLD_PX);
  const preventBrowserGestures = options.preventBrowserGestures ?? true;

  if (!(logicalWidth > 0) || !(logicalHeight > 0)) {
    throw new Error("[pointerController] logicalWidth / logicalHeight 必须为正数");
  }

  const ownerDocument = target.ownerDocument;
  const view = ownerDocument.defaultView ?? window;

  let enabled = options.enabled ?? true;
  let disposed = false;
  let active: ActivePointer | null = null;
  let lastPoint: LogicalPoint | null = null;

  const targetStyle = target.style as CSSStyleDeclaration & { webkitTouchCallout?: string };
  const previousTouchAction = target.style.touchAction;
  const previousUserSelect = target.style.userSelect;
  const previousWebkitTouchCallout = targetStyle.webkitTouchCallout ?? "";
  if (preventBrowserGestures) {
    target.style.touchAction = "none";
    target.style.userSelect = "none";
    targetStyle.webkitTouchCallout = "none";
  }

  const toLogicalPoint = (clientX: number, clientY: number): LogicalPoint => {
    const rect = target.getBoundingClientRect();
    const rawX = rect.width > 0 ? ((clientX - rect.left) / rect.width) * logicalWidth : 0;
    const rawY = rect.height > 0 ? ((clientY - rect.top) / rect.height) * logicalHeight : 0;
    return {
      x: clamp(rawX, 0, logicalWidth),
      y: clamp(rawY, 0, logicalHeight)
    };
  };

  const clearTimer = (pointer: ActivePointer): void => {
    if (pointer.timerId !== null) {
      view.clearTimeout(pointer.timerId);
      pointer.timerId = null;
    }
  };

  const releaseCapture = (pointerId: number): void => {
    try {
      if (
        typeof target.hasPointerCapture === "function" &&
        typeof target.releasePointerCapture === "function" &&
        target.hasPointerCapture(pointerId)
      ) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // 部分环境（旧版 Safari / jsdom）不支持指针捕获，忽略即可
    }
  };

  /** 静默丢弃当前手势（不派发任何动作） */
  const resetGesture = (): void => {
    if (!active) {
      return;
    }
    clearTimer(active);
    releaseCapture(active.pointerId);
    active = null;
  };

  /** 收尾当前手势；若之前在拖拽且 emitDragEnd 为 true，则补发 drag_end */
  const finishGesture = (emitDragEnd: boolean, endPoint: LogicalPoint | null): void => {
    const pointer = active;
    if (!pointer) {
      return;
    }
    clearTimer(pointer);
    active = null;
    releaseCapture(pointer.pointerId);
    if (emitDragEnd && pointer.dragging) {
      const point = endPoint ?? { x: pointer.lastX, y: pointer.lastY };
      onAction({ type: "drag_end", x: point.x, y: point.y });
    }
  };

  const onPointerDown = (ev: PointerEvent): void => {
    if (!enabled || active !== null) {
      return;
    }
    // 仅响应主键：鼠标左键 / 手指 / 笔尖（不依赖右键）
    if (ev.button !== 0 || !ev.isPrimary) {
      return;
    }

    const point = toLogicalPoint(ev.clientX, ev.clientY);
    const pointer: ActivePointer = {
      pointerId: ev.pointerId,
      pointerType: ev.pointerType || "mouse",
      downX: point.x,
      downY: point.y,
      lastX: point.x,
      lastY: point.y,
      dragging: false,
      longPressFired: false,
      timerId: null
    };
    active = pointer;
    lastPoint = point;

    try {
      if (typeof target.setPointerCapture === "function") {
        target.setPointerCapture(ev.pointerId);
      }
    } catch {
      // 忽略不支持指针捕获的环境；window 级监听仍可跟踪拖拽
    }

    if (preventBrowserGestures) {
      ev.preventDefault();
    }

    if (longPressMs > 0) {
      pointer.timerId = view.setTimeout(() => {
        pointer.timerId = null;
        if (!enabled || active !== pointer || pointer.dragging || pointer.longPressFired) {
          return;
        }
        pointer.longPressFired = true;
        onAction({ type: "long_press", x: pointer.downX, y: pointer.downY });
      }, longPressMs);
    }
  };

  const onPointerMove = (ev: PointerEvent): void => {
    const pointer = active;
    if (!pointer || pointer.pointerId !== ev.pointerId) {
      return;
    }

    const point = toLogicalPoint(ev.clientX, ev.clientY);
    pointer.lastX = point.x;
    pointer.lastY = point.y;
    lastPoint = point;

    // 长按已触发：本次手势不再升级为拖拽
    if (pointer.longPressFired) {
      return;
    }

    if (!pointer.dragging) {
      const dx = point.x - pointer.downX;
      const dy = point.y - pointer.downY;
      const threshold = pointer.pointerType === "touch" ? Math.max(dragThresholdPx, 18) : dragThresholdPx;
      if (Math.hypot(dx, dy) < threshold) {
        return;
      }
      pointer.dragging = true;
      clearTimer(pointer);
      onAction({ type: "drag_start", x: pointer.downX, y: pointer.downY });
      return;
    }

    onAction({ type: "drag_move", x: point.x, y: point.y });
  };

  const onPointerUp = (ev: PointerEvent): void => {
    const pointer = active;
    if (!pointer || pointer.pointerId !== ev.pointerId) {
      return;
    }

    const point = toLogicalPoint(ev.clientX, ev.clientY);
    lastPoint = point;

    if (pointer.dragging) {
      finishGesture(true, point);
      return;
    }

    const wasLongPress = pointer.longPressFired;
    finishGesture(false, null);
    if (!wasLongPress) {
      onAction({ type: "tap", x: point.x, y: point.y });
    }
  };

  const onPointerCancel = (ev: PointerEvent): void => {
    const pointer = active;
    if (!pointer || pointer.pointerId !== ev.pointerId) {
      return;
    }
    // 指针取消（系统手势 / 来电等）：拖拽中补发 drag_end 以复位 UI
    finishGesture(true, null);
  };

  const onWindowBlur = (): void => {
    finishGesture(true, null);
  };

  const onContextMenu = (ev: Event): void => {
    // 触屏长按会唤起系统菜单，抑制后长按才可稳定用于游戏内操作
    ev.preventDefault();
  };

  target.addEventListener("pointerdown", onPointerDown);
  view.addEventListener("pointermove", onPointerMove);
  view.addEventListener("pointerup", onPointerUp);
  view.addEventListener("pointercancel", onPointerCancel);
  view.addEventListener("blur", onWindowBlur);
  if (preventBrowserGestures) {
    target.addEventListener("contextmenu", onContextMenu);
  }

  const emit = (action: InputAction): void => {
    onAction(action);
  };

  const setEnabled = (next: boolean): void => {
    if (enabled === next) {
      return;
    }
    if (!next) {
      finishGesture(true, null);
    }
    enabled = next;
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    enabled = false;
    resetGesture();
    target.removeEventListener("pointerdown", onPointerDown);
    view.removeEventListener("pointermove", onPointerMove);
    view.removeEventListener("pointerup", onPointerUp);
    view.removeEventListener("pointercancel", onPointerCancel);
    view.removeEventListener("blur", onWindowBlur);
    target.removeEventListener("contextmenu", onContextMenu);
    if (preventBrowserGestures) {
      target.style.touchAction = previousTouchAction;
      target.style.userSelect = previousUserSelect;
      targetStyle.webkitTouchCallout = previousWebkitTouchCallout;
    }
  };

  return {
    dispose,
    setEnabled,
    isEnabled: (): boolean => enabled && !disposed,
    emit,
    toLogicalPoint,
    getLastPoint: (): LogicalPoint | null => lastPoint,
    isDragging: (): boolean => active?.dragging ?? false
  };
}
