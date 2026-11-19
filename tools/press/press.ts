import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { createHash, randomUUID } from "node:crypto";
import { StudioPlaybackEvent } from "~studio/studio-board/constant/StudioPlaybackEvent";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as delayFn } from "node:timers/promises";
import { z } from "zod";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import { SceneSchema } from "./scene";
import { samplePointerFn } from "./motion";

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		help: {
			type: "boolean",
			short: "h",
		},
		app: {
			type: "string",
		},
		data: {
			type: "string",
		},
		"app-port": {
			type: "string",
			default: "32310",
		},
		port: {
			type: "string",
			default: "9222",
		},
	},
});
const usage = `Usage:
  mise run //tools:press start
  mise run //tools:press list
  mise run //tools:press play <scene> [--app <application>] [--port <control port>] [--data <directory> --app-port <HTTP port>]`;
if (values.help || positionals.length === 0 || positionals[0] === "help") {
	console.log(usage);
	process.exit(0);
}
const [command, sceneName] = positionals;
if (
	!(
		(command === "list" && positionals.length === 1) ||
		(command === "play" && positionals.length === 2)
	)
) {
	console.error(usage);
	process.exit(2);
}
const repository = resolve(import.meta.dirname, "../..");
const projectDirectory = resolve(repository, "project/serakki-press");
const sceneDirectory = resolve(projectDirectory, "production/scenes");
const names = (
	await readdir(sceneDirectory, {
		withFileTypes: true,
	})
)
	.filter((entry) => entry.isFile() && /^[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(entry.name))
	.map((entry) => entry.name.slice(0, -5))
	.sort();
if (command === "list") {
	console.log(names.length ? names.join("\n") : "No playable scenes.");
	process.exit(0);
}
if (!sceneName || !names.includes(sceneName)) {
	console.error(`Unknown scene: ${sceneName}. Run mise run //tools:press list for available names.`);
	process.exit(2);
}
const sceneBytes = await readFile(join(sceneDirectory, `${sceneName}.json`));
const scene = SceneSchema.parse(JSON.parse(sceneBytes.toString()));
const seed = createHash("sha256").update(sceneBytes).digest().readUInt32LE();
const project = ProjectSchema.parse(
	JSON.parse(await readFile(resolve(projectDirectory, "project.json"), "utf8")),
);
const spaceDefinition = project.config.spaces?.find((entry) => entry.uid === scene.spaceUid);
if (!spaceDefinition) throw new Error("The scene Space definition is absent from Serakki Press.");
const layout = readMainLayoutFn({
	boardWidth: spaceDefinition.width,
	boardHeight: spaceDefinition.height,
});
const segmentFn = <
	T extends {
		atMs: number;
	},
>(
	track: readonly T[],
	time: number,
) => {
	const index = track.findIndex((entry) => entry.atMs >= time);
	const to = track[index < 0 ? track.length - 1 : index]!;
	const from = track[Math.max(0, index < 0 ? track.length - 1 : index - 1)]!;
	const raw = from === to ? 1 : (time - from.atMs) / (to.atMs - from.atMs);
	return {
		from,
		to,
		blend: raw * raw * (3 - 2 * raw),
	};
};
const lerpFn = (from: number, to: number, blend: number) => from + (to - from) * blend;
// Match SceneApplication's fixed isometric ground projection; locate supplies the visual center.
const projectOffsetFn = (x: number, y: number) => ({
	x: (x - y) * Math.SQRT1_2,
	y: ((x + y) * Math.SQRT1_2) / 2,
});
const unprojectOffsetFn = (x: number, y: number) => ({
	x: x * Math.SQRT1_2 + y * Math.SQRT2,
	y: -x * Math.SQRT1_2 + y * Math.SQRT2,
});
interface Binding {
	readonly itemUid: IdSchema.Type;
	readonly near: {
		readonly x: number;
		readonly y: number;
	};
	itemId?: RuntimeIdSchema.Type;
	last?: {
		readonly x: number;
		readonly y: number;
	};
}
let previous: Binding | undefined;
const pointerTrack = scene.pointer.map((point) => {
	// A later recurrence after another anchor resolves anew, e.g. the bird returned by a job.
	let binding: Binding | undefined;
	if (point.itemUid !== undefined) {
		binding =
			previous?.itemUid === point.itemUid &&
			previous.near.x === point.x &&
			previous.near.y === point.y
				? previous
				: {
						itemUid: point.itemUid,
						near: {
							x: point.x,
							y: point.y,
						},
					};
	}
	previous = binding;
	return {
		...point,
		binding,
	};
});
const port = z.coerce.number().int().min(1).max(65535).parse(values.port);
const TargetSchema = z.array(
	z.object({
		type: z.string(),
		url: z.string(),
		webSocketDebuggerUrl: z.string().optional(),
	}),
);
const targetsFn = async () =>
	TargetSchema.parse(
		await (
			await fetch(`http://127.0.0.1:${port}/json/list`, {
				signal: AbortSignal.timeout(1500),
			})
		).json(),
	);
const projectRoot = projectDirectory;
const appPath = resolve(
	values.app ?? resolve(repository, "@studio/.out/desktop/release/mac-arm64/Serakki Studio.app"),
);
const executable = appPath.endsWith(".app") ? join(appPath, "Contents/MacOS/Serakki Studio") : appPath;
await access(executable);
const launchId = randomUUID();
const launchArguments = [
	"--studio",
	projectRoot,
	"--launch",
	launchId,
	"--space",
	String(scene.spaceUid),
	"--paused",
	"--control",
	String(port),
];
const appPort = z.coerce.number().int().min(1).max(65535).parse(values["app-port"]);
if (values.data) {
	const data = resolve(values.data);
	launchArguments.push("--data", data, "--port", String(appPort));
} else if (appPort !== 32310)
	throw new Error("--app-port requires --data for an isolated instance.");
let launchFailure: Error | undefined;
const child = spawn(executable, launchArguments, {
	detached: true,
	stdio: [
		"ignore",
		"ignore",
		"inherit",
	],
});
child.on("error", (error) => {
	launchFailure = error;
});
child.on("exit", (code, signal) => {
	if (code !== 0)
		launchFailure = new Error(
			`Serakki launch failed (${signal ?? code}). See the application startup error.`,
		);
});
child.unref();
console.log(`Opening Studio scene ${sceneName}.`);
const launchStarted = performance.now();
let target: z.infer<typeof TargetSchema>[number] | undefined;
while (!target) {
	if (launchFailure) throw launchFailure;
	const candidates = (await targetsFn().catch(() => [])).filter((candidate) => {
		if (candidate.type !== "page" || !URL.canParse(candidate.url)) return false;
		const url = new URL(candidate.url);
		return (
			url.hostname === "127.0.0.1" &&
			url.port === String(appPort) &&
			url.pathname === "/desktop/studio/serakki-press/board" &&
			url.searchParams.get("space") === String(scene.spaceUid) &&
			url.searchParams.get("launch") === launchId
		);
	});
	if (candidates.length > 1) throw new Error("More than one prepared Press Board is open.");
	target = candidates[0];
	if (!target && performance.now() - launchStarted > 60_000)
		throw new Error(
			"Studio launch did not prepare the requested scene. Check the application startup error and control port.",
		);
	if (!target) await delayFn(100);
}
if (!target.webSocketDebuggerUrl) throw new Error("Studio Board has no Chromium control endpoint.");
const socket = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map<
	number,
	{
		resolveFn: (value: unknown) => void;
		rejectFn: (error: Error) => void;
		timer: ReturnType<typeof setTimeout>;
	}
>();
let sequence = 0;
await new Promise<void>((resolveFn, rejectFn) => {
	const timeout = setTimeout(() => {
		socket.close();
		rejectFn(new Error("Renderer connection timed out."));
	}, 8000);
	socket.addEventListener(
		"open",
		() => {
			clearTimeout(timeout);
			resolveFn();
		},
		{
			once: true,
		},
	);
	socket.addEventListener(
		"error",
		() => {
			clearTimeout(timeout);
			rejectFn(new Error("Could not connect to Serakki."));
		},
		{
			once: true,
		},
	);
});
const rejectPendingFn = () => {
	for (const request of pending.values()) {
		clearTimeout(request.timer);
		request.rejectFn(new Error("Renderer connection closed."));
	}
	pending.clear();
};
socket.addEventListener("close", rejectPendingFn);
socket.addEventListener("message", (message) => {
	const reply = z
		.object({
			id: z.number().optional(),
			result: z.unknown().optional(),
			error: z
				.object({
					message: z.string(),
				})
				.optional(),
		})
		.parse(JSON.parse(String(message.data)));
	if (reply.id === undefined) return;
	const request = pending.get(reply.id);
	if (!request) return;
	pending.delete(reply.id);
	clearTimeout(request.timer);
	if (reply.error) request.rejectFn(new Error(reply.error.message));
	else request.resolveFn(reply.result);
});
const sendFn = (method: string, params: object = {}): Promise<unknown> =>
	new Promise((resolveFn, rejectFn) => {
		const id = ++sequence;
		const timer = setTimeout(() => {
			pending.delete(id);
			rejectFn(new Error(`Renderer command timed out: ${method}`));
		}, 8000);
		pending.set(id, {
			resolveFn,
			rejectFn,
			timer,
		});
		socket.send(
			JSON.stringify({
				id,
				method,
				params,
			}),
		);
	});
const evaluateFn = async (expression: string) => {
	const reply = z
		.object({
			result: z.object({
				objectId: z.string().optional(),
			}),
			exceptionDetails: z.unknown().optional(),
		})
		.parse(
			await sendFn("Runtime.evaluate", {
				expression,
				awaitPromise: true,
			}),
		);
	if (reply.exceptionDetails) throw new Error("Could not acquire the prepared Board canvas.");
	return reply.result.objectId;
};
const controller = new AbortController();
const stopFn = () => controller.abort(new Error("Animation interrupted."));
process.once("SIGINT", stopFn);
process.once("SIGTERM", stopFn);
let held = false;
let boardId: string | undefined;
let setPlaybackModeFn: ((mode: "manual" | "default") => Promise<unknown>) | undefined;
let lastPoint = {
	x: 0,
	y: 0,
};
try {
	await sendFn("Emulation.setFocusEmulationEnabled", {
		enabled: true,
	});
	await sendFn("Page.bringToFront");
	boardId = await evaluateFn(`(() => {
		let canvas=null; let bridge=null; let preparedSpace=null; let pointerId=1; const pressed=event=>{pointerId=event.pointerId;};
		const ready=(allowPending=false)=>{
			const current=document.querySelector('[data-ui="BoardSurface"] canvas');
			if(canvas&&canvas!==current)throw Error('The prepared Board canvas was retired.');
			if(!current||!current.isConnected||document.hidden||!document.hasFocus()||document.querySelector('[data-ui="GameMenuBackdrop"],[data-ui="GameMenuStatus"],[data-ui="GameIntroduction"]'))return false;
			if(!canvas)current.addEventListener("pointerdown",pressed);
			if(!allowPending&&document.querySelector('[data-ui-cursor-scope="wait"]'))return false;
			bridge=document.querySelector('[data-ui="StudioBoardPlayback"]');
			if(!bridge||!bridge.dataset.uiSpace||bridge.dataset.uiSpaceUid!==${JSON.stringify(String(scene.spaceUid))}||bridge.dataset.uiLaunch!==${JSON.stringify(launchId)})return false;
			if(preparedSpace!==null&&bridge.dataset.uiSpace!==preparedSpace)throw Error('The prepared Board Space was retired.');
			canvas=current;
			return true;
		};
		return {
			ready,
 space(){if(!ready())throw Error("The prepared Board is no longer active.");preparedSpace??=bridge.dataset.uiSpace;return preparedSpace;},
 paused(){return bridge?.dataset.uiPaused === "true";},
 mode(mode){return new Promise((resolve,reject)=>{
 if(!bridge?.isConnected||bridge.dataset.uiLaunch!==${JSON.stringify(launchId)})return reject(Error("The prepared Studio Board was retired."));
 bridge.dispatchEvent(new CustomEvent(${JSON.stringify(StudioPlaybackEvent)},{detail:{mode,replyFn:error=>error?reject(Error(error)):resolve(null)}}));
 });},
 cancel(){canvas?.dispatchEvent(new PointerEvent("pointercancel",{pointerId,bubbles:true,isPrimary:true}));},
			frame(pose,queries){
				if(!ready(true))throw Error('The prepared Board is no longer active.');
				if(document.querySelector('[data-ui-cursor-scope="wait"]'))return null;
				canvas.dispatchEvent(new CustomEvent(${JSON.stringify(CameraEvent)},{detail:pose}));
				const locations=queries.map(query=>{
					let replied=false, location=null;
					canvas.dispatchEvent(new CustomEvent(${JSON.stringify(LocateEvent)},{detail:{...query,replyFn:value=>{replied=true;location=value;}}}));
					if(!replied)throw Error('This Board does not support visible Item location. Rebuild Serakki.');
					return location;
				});
				const rect=canvas.getBoundingClientRect();
				return {rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},locations};
			},
			hit(x,y){return document.elementFromPoint(x,y)===canvas;},
			release(){canvas?.removeEventListener("pointerdown",pressed);canvas?.dispatchEvent(new CustomEvent(${JSON.stringify(CameraEvent)},{detail:null}));}
		};
	})()`);
	if (!boardId) throw new Error("Could not acquire the prepared Board canvas.");
	const callBoardFn = async (
		method: "frame" | "hit" | "ready" | "space" | "mode" | "cancel" | "paused",
		args: readonly unknown[] = [],
	) => {
		const reply = z
			.object({
				result: z.object({
					value: z.unknown().optional(),
				}),
				exceptionDetails: z.unknown().optional(),
			})
			.parse(
				await sendFn("Runtime.callFunctionOn", {
					objectId: boardId,
					functionDeclaration: `function(...args){return this.${method}(...args);}`,
					arguments: args.map((value) => ({
						value,
					})),
					returnByValue: true,
					awaitPromise: true,
				}),
			);
		if (reply.exceptionDetails)
			throw new Error(`Board command failed: ${JSON.stringify(reply.exceptionDetails)}`);
		return reply.result.value;
	};
	setPlaybackModeFn = (mode) =>
		callBoardFn("mode", [
			mode,
		]);
	const armingStarted = performance.now();
	console.log("Waiting for the paused Studio Board.");
	while ((await callBoardFn("ready")) !== true) {
		controller.signal.throwIfAborted();
		if (performance.now() - armingStarted > 30_000)
			throw new Error("The prepared Board did not become ready.");
		await delayFn(16, undefined, {
			signal: controller.signal,
		});
	}
	if ((await callBoardFn("paused")) !== true)
		throw new Error("Studio must prepare the scene paused.");
	const preparedSpace = RuntimeIdSchema.parse(Number(await callBoardFn("space")));
	const fullscreen = await sendFn("Runtime.evaluate", {
		expression: `document.querySelector('[data-ui="StudioBoardViewport"]')?.dataset.uiFullscreen === "true"`,
		returnByValue: true,
	});
	const alreadyFullscreen = z
		.object({
			result: z.object({
				value: z.boolean(),
			}),
		})
		.parse(fullscreen).result.value;
	if (!alreadyFullscreen) {
		for (const type of [
			"rawKeyDown",
			"keyUp",
		])
			await sendFn("Input.dispatchKeyEvent", {
				type,
				key: "f",
				code: "KeyF",
				windowsVirtualKeyCode: 70,
			});
		await sendFn("Runtime.evaluate", {
			expression:
				"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",
			awaitPromise: true,
		});
	}
	let activeSegment: (typeof pointerTrack)[number] | undefined;
	let origin = {
		x: pointerTrack[0]!.x,
		y: pointerTrack[0]!.y,
	};
	const stepFn = async (time: number, down?: boolean) => {
		const camera = segmentFn(scene.camera, time);
		const pose = {
			kind: "pose",
			x: lerpFn(camera.from.pose.x, camera.to.pose.x, camera.blend),
			y: lerpFn(camera.from.pose.y, camera.to.pose.y, camera.blend),
			zoom: Math.exp(
				lerpFn(
					Math.log(camera.from.pose.zoom),
					Math.log(camera.to.pose.zoom),
					camera.blend,
				),
			),
		} as const;
		const { from, to } = segmentFn(pointerTrack, time);
		if (activeSegment !== to) {
			// Freeze the departure in Board cells. Following a held source would feed cursor motion back into itself.
			origin = from.binding?.last ?? {
				x: from.x,
				y: from.y,
			};
			activeSegment = to;
		}
		const bindings = [
			...new Set(
				[
					from.binding,
					to.binding,
				].filter((binding) => binding !== undefined),
			),
		];
		const waitingStarted = performance.now();
		let waited = false;
		while (true) {
			controller.signal.throwIfAborted();
			const frame = z
				.object({
					rect: z.object({
						x: z.number(),
						y: z.number(),
						width: z.number().positive(),
						height: z.number().positive(),
					}),
					locations: z.array(LocatedItemSchema.nullable()),
				})
				.nullable()
				.parse(
					await callBoardFn("frame", [
						pose,
						bindings.map((binding) => ({
							space: preparedSpace,
							spaceUid: scene.spaceUid,
							itemUid: binding.itemUid,
							...(binding.itemId === undefined
								? {}
								: {
										itemId: binding.itemId,
									}),
							near: binding.near,
						})),
					]),
				);
			if (frame === null) {
				if (performance.now() - waitingStarted > 8000)
					throw new Error("The admitted Board command did not settle before playback.");
				waited = true;
				await delayFn(16, undefined, {
					signal: controller.signal,
				});
				continue;
			}
			const { rect, locations } = frame;
			for (const [index, binding] of bindings.entries()) {
				const location = locations[index];
				if (!location) continue;
				binding.itemId ??= location.itemId;
				const offset = unprojectOffsetFn(
					((location.x - 0.5) * rect.width) / pose.zoom,
					((location.y - 0.5) * rect.height) / pose.zoom,
				);
				binding.last = {
					x: (offset.x + pose.x * layout.width) / layout.cellSize,
					y: (offset.y + pose.y * layout.height) / layout.cellSize,
				};
			}
			const destination = to.binding?.last ?? to;
			const departure =
				from.binding !== undefined && from.binding === to.binding ? destination : origin;
			const point = samplePointerFn({
				from: {
					...departure,
					atMs: from.atMs,
				},
				to: {
					...destination,
					atMs: to.atMs,
				},
				time,
				pixelsPerCell: layout.cellSize * pose.zoom,
				seed,
			});
			const offset = projectOffsetFn(
				point.x * layout.cellSize - pose.x * layout.width,
				point.y * layout.cellSize - pose.y * layout.height,
			);
			lastPoint = {
				x: rect.x + rect.width / 2 + offset.x * pose.zoom,
				y: rect.y + rect.height / 2 + offset.y * pose.zoom,
			};
			if (
				lastPoint.x < rect.x ||
				lastPoint.x >= rect.x + rect.width ||
				lastPoint.y < rect.y ||
				lastPoint.y >= rect.y + rect.height
			)
				throw new Error("A directed pointer point left the Board canvas.");
			await sendFn("Input.dispatchMouseEvent", {
				type: "mouseMoved",
				...lastPoint,
				buttons: held ? 1 : 0,
				pointerType: "mouse",
			});
			if (down === undefined) return waited ? performance.now() - waitingStarted : 0;
			const target =
				to.binding === undefined ? undefined : locations[bindings.indexOf(to.binding)];
			if (to.binding !== undefined && (!target || target.moving)) {
				if (performance.now() - waitingStarted > 8000)
					throw new Error(
						`Item ${to.binding.itemUid} did not become visible and stationary for contact at ${time}ms.`,
					);
				waited = true;
				await delayFn(16, undefined, {
					signal: controller.signal,
				});
				continue;
			}
			if (
				(await callBoardFn("hit", [
					lastPoint.x,
					lastPoint.y,
				])) !== true
			)
				throw new Error("A UI surface covers the directed Board contact.");
			controller.signal.throwIfAborted();
			if (down) held = true;
			await sendFn("Input.dispatchMouseEvent", {
				type: down ? "mousePressed" : "mouseReleased",
				...lastPoint,
				button: "left",
				buttons: down ? 1 : 0,
				clickCount: 1,
				pointerType: "mouse",
			});
			held = down;
			return waited ? performance.now() - waitingStarted : 0;
		}
	};
	await stepFn(0);
	console.log("Ready. Starting in 3 seconds.");
	await delayFn(3000, undefined, {
		signal: controller.signal,
	});
	await callBoardFn("mode", [
		"default",
	]);
	let eventIndex = 0;
	let pausedMs = 0;
	const started = performance.now();
	console.log(`Playing ${sceneName} (${scene.durationMs / 1000}s).`);
	while (true) {
		let time = Math.min(scene.durationMs, performance.now() - started - pausedMs);
		while (scene.buttons[eventIndex] && scene.buttons[eventIndex]!.atMs <= time) {
			const event = scene.buttons[eventIndex++]!;
			pausedMs += await stepFn(event.atMs, event.down);
			time = Math.min(scene.durationMs, performance.now() - started - pausedMs);
		}
		pausedMs += await stepFn(time);
		if (time === scene.durationMs) break;
		// Skip missed deadlines; a slow frame must not create a burst of catch-up inputs.
		const next =
			started +
			pausedMs +
			(Math.floor((performance.now() - started - pausedMs) / (1000 / 60)) + 1) * (1000 / 60);
		await delayFn(Math.max(0, next - performance.now()), undefined, {
			signal: controller.signal,
		});
	}
	await setPlaybackModeFn("manual");
	console.log(`Finished ${sceneName}; Studio is paused.`);
} finally {
	if (setPlaybackModeFn)
		await setPlaybackModeFn("manual").catch((error) =>
			console.error("Could not pause the retired Studio session:", error),
		);

	if (held && boardId) {
		await sendFn("Runtime.callFunctionOn", {
			objectId: boardId,
			functionDeclaration: "function(){this.cancel();}",
		}).catch(() => {});
		await sendFn("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			...lastPoint,
			button: "left",
			buttons: 0,
			pointerType: "mouse",
		}).catch(() => {});
	}

	if (boardId)
		await sendFn("Runtime.callFunctionOn", {
			objectId: boardId,
			functionDeclaration: "function(){this.release();}",
		}).catch(() => {});
	await sendFn("Emulation.setFocusEmulationEnabled", {
		enabled: false,
	}).catch(() => {});
	socket.close();
	rejectPendingFn();
	process.removeListener("SIGINT", stopFn);
	process.removeListener("SIGTERM", stopFn);
}
