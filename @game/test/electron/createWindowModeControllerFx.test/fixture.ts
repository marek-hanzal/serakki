import type { BrowserWindow } from "electron";
import { Clock, Effect } from "effect";
import { EventEmitter } from "node:events";
import { vi } from "vitest";
import { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { createWindowModeControllerFx } from "~electron/main/window/createWindowModeControllerFx";
import type { PreferenceError } from "~/settings/error/PreferenceError";

export const createHarness = (
	initialMode: WindowModeSchema.Type,
	{
		clock,
		deferFullscreenStateUntilEvent = false,
		deferMaximizeStateUntilEvent = false,
		fullscreen = initialMode === "fullscreen",
		synchronousFullscreenEvent = false,
		writeModeFx,
	}: {
		readonly clock?: Clock.Clock;
		readonly deferFullscreenStateUntilEvent?: boolean;
		readonly deferMaximizeStateUntilEvent?: boolean;
		readonly fullscreen?: boolean;
		readonly synchronousFullscreenEvent?: boolean;
		/** Stands in for the preferences owner admitting the controller's `windowMode` patch. */
		readonly writeModeFx?: (
			mode: WindowModeSchema.Type,
		) => Effect.Effect<void, PreferenceError>;
	} = {},
) => {
	const windowEvents = new EventEmitter();
	const webContentsEvents = new EventEmitter();
	let isFullscreen = fullscreen;
	let isMaximized = initialMode === "bordered";
	const maximize = vi.fn(() => {
		if (!deferMaximizeStateUntilEvent) isMaximized = true;
	});
	const unmaximize = vi.fn(() => {
		isMaximized = false;
	});
	const setBounds = vi.fn();
	const send = vi.fn();
	const setFullScreen = vi.fn((next: boolean) => {
		if (!deferFullscreenStateUntilEvent) isFullscreen = next;
		if (synchronousFullscreenEvent)
			windowEvents.emit(next ? "enter-full-screen" : "leave-full-screen");
	});
	const writes: WindowModeSchema.Type[] = [];
	const admitModeFx =
		writeModeFx ??
		((mode: WindowModeSchema.Type) =>
			Effect.sync(() => {
				writes.push(mode);
			}));
	const window = Object.assign(windowEvents, {
		getBounds: () => ({
			x: 0,
			y: 0,
			width: 800,
			height: 600,
		}),
		isFullScreen: () => isFullscreen,
		isMaximized: () => isMaximized,
		maximize,
		setBounds,
		setFullScreen,
		unmaximize,
		webContents: Object.assign(webContentsEvents, {
			isDestroyed: () => false,
			send,
		}),
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This headless EventEmitter models only the native window operations exercised by mode transitions; Electron cannot create a real BrowserWindow in this test process.
	}) as unknown as BrowserWindow;
	const createControllerFx = createWindowModeControllerFx({
		initialMode,
		window,
		preferences: {
			updateFx: (patch) => admitModeFx(WindowModeSchema.parse(patch.windowMode)),
		},
	});
	const controller = Effect.runSync(
		clock === undefined
			? createControllerFx
			: createControllerFx.pipe(Effect.provideService(Clock.Clock, clock)),
	);

	return {
		controller,
		emit: (event: string) => {
			if (event === "enter-full-screen") isFullscreen = true;
			if (event === "leave-full-screen") isFullscreen = false;
			if (event === "maximize") isMaximized = true;
			if (event === "unmaximize") isMaximized = false;
			return windowEvents.emit(event);
		},
		emitWithoutStateChange: (event: string) => windowEvents.emit(event),
		emitShortcut: (
			event: {
				preventDefault(): void;
			},
			input: {
				readonly type: string;
				readonly key: string;
				readonly alt: boolean;
				readonly isAutoRepeat: boolean;
			},
		) => webContentsEvents.emit("before-input-event", event, input),
		isMaximized: () => isMaximized,
		maximize,
		send,
		setBounds,
		setFullScreen,
		unmaximize,
		writes,
	};
};
