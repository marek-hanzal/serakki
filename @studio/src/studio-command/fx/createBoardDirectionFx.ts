// long-file: 442 lines; one directed-playback session on one mounted canvas: camera and pointer tracks, Item locate bindings, button contact and close share pose, pointer point, held state and the activity guard.
import { boardCellSize } from "~/game-scene/constant/boardCellSize";
import { Clock, Effect } from "effect";
import { match } from "ts-pattern";
import type { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import { sampleDirectedPointerFn } from "~studio/studio-command/fn/sampleDirectedPointerFn";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { LocateEvent } from "~/game-scene/constant/LocateEvent";
import type { LocatedItemSchema } from "~/game-scene/schema/LocatedItemSchema";
import type { LocateRequestSchema } from "~/game-scene/schema/LocateRequestSchema";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";

interface Binding {
	readonly itemUid: number;
	readonly near: {
		readonly x: number;
		readonly y: number;
	};
	itemId?: number;
	last?: {
		readonly x: number;
		readonly y: number;
	};
}

const segmentFn = <
	T extends {
		readonly atMs: number;
	},
>(
	track: readonly T[],
	time: number,
) => {
	const index = track.findIndex((point) => point.atMs >= time);
	const to = track[index < 0 ? track.length - 1 : index];
	const from = track[Math.max(0, index < 0 ? track.length - 1 : index - 1)];
	if (from === undefined || to === undefined) return undefined;
	const part = from === to ? 1 : (time - from.atMs) / (to.atMs - from.atMs);
	return {
		from,
		to,
		blend: part * part * (3 - 2 * part),
	};
};

export namespace createBoardDirectionFx {
	export interface Output {
		readonly frameFx: (time: number) => Effect.Effect<void, unknown>;
		readonly commandFx: (command: BoardCommandSchema.Direction) => Effect.Effect<void, unknown>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** Directs the exact mounted canvas through its ordinary camera and left-pointer input seams. */
export const createBoardDirectionFx = Effect.fn("createBoardDirectionFx")(function* ({
	canvas,
	game,
	commands,
	isCurrentFn,
}: {
	readonly canvas: HTMLCanvasElement;
	readonly game: StudioBoardGame;
	readonly commands: BoardCommandSchema.Type["commands"];
	readonly isCurrentFn: () => boolean;
}) {
	const document = canvas.ownerDocument;
	const timed = commands.some((command) => command.atMs !== undefined);
	const cameras = commands.flatMap((command) =>
		command.type === "camera" && command.atMs !== undefined
			? [
					{
						atMs: command.atMs,
						pose: command.data,
					},
				]
			: [],
	);
	let previous: Binding | undefined;
	const pointers = commands.flatMap((command) => {
		if (command.type !== "pointer" || command.atMs === undefined) return [];
		const { x, y, itemUid } = command.data;
		let binding: Binding | undefined;
		if (itemUid !== undefined) {
			binding =
				previous?.itemUid === itemUid && previous.near.x === x && previous.near.y === y
					? previous
					: {
							itemUid,
							near: {
								x,
								y,
							},
						};
		}
		previous = binding;
		return [
			{
				atMs: command.atMs,
				x,
				y,
				binding,
			},
		];
	});
	if (
		timed &&
		((cameras.length > 0 && cameras[0]?.atMs !== 0) ||
			(pointers.length > 0 && pointers[0]?.atMs !== 0))
	)
		return yield* Effect.fail(new Error("Camera and pointer tracks must start at atMs: 0."));
	let pose:
		| Extract<
				BoardCommandSchema.Direction,
				{
					type: "camera";
				}
		  >["data"]
		| undefined;
	let held = false;
	let closed = false;
	let currentSpace: number | undefined;
	let point:
		| {
				x: number;
				y: number;
		  }
		| undefined;
	const pointerId = -1;
	const assertActiveFx = Effect.try({
		try: () => {
			if (closed || !isCurrentFn() || !canvas.isConnected)
				throw new Error("The directed Studio Board was retired.");
			if (document.hidden || !document.hasFocus())
				throw new Error("Keep the Studio window visible and focused during playback.");
			if (document.activeElement?.closest("input, textarea, select, [contenteditable]"))
				throw new Error("Finish the active editor before directing the Studio Board.");
			const board = game.getViewFn().view.board;
			if (board === null || board === undefined)
				throw new Error("The Studio Board is not ready.");
			currentSpace ??= board.space;
			if (board.space !== currentSpace)
				throw new Error("The directed Studio Space was replaced.");
			return board;
		},
		catch: (cause) => cause,
	});
	const dispatchPointerFx = (type: string, down: boolean) =>
		Effect.try({
			try: () => {
				if (point === undefined)
					throw new Error("Position the directed pointer before pressing it.");
				canvas.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						pointerId,
						pointerType: "mouse",
						isPrimary: true,
						clientX: point.x,
						clientY: point.y,
						button: type === "pointermove" ? -1 : 0,
						buttons: down ? 1 : 0,
					}),
				);
			},
			catch: (cause) => cause,
		});
	const locateFx = (binding: Binding) =>
		Effect.gen(function* () {
			const board = yield* assertActiveFx;
			const received: {
				value: LocatedItemSchema.Type | null;
			} = {
				value: null,
			};
			yield* Effect.try(() =>
				canvas.dispatchEvent(
					new CustomEvent(LocateEvent, {
						detail: {
							space: board.space,
							spaceUid: board.spaceUid,
							itemUid: binding.itemUid,
							...(binding.itemId === undefined
								? {}
								: {
										itemId: binding.itemId,
									}),
							near: binding.near,
							replyFn: (value) => {
								received.value = value;
							},
						} satisfies LocateRequestSchema.Type,
					}),
				),
			);
			const result = received.value;
			if (result !== null) binding.itemId ??= result.itemId;
			return result;
		});
	const movePointerFx = (x: number, y: number) =>
		Effect.gen(function* () {
			const board = yield* assertActiveFx;
			yield* Effect.try({
				try: () => {
					if (pose === undefined)
						throw new Error("Set a camera pose before directing the pointer.");
					const definition = game.config.spaces.find(
						(space) => space.uid === board.spaceUid,
					);
					if (definition === undefined)
						throw new Error("The directed Space definition is absent.");
					const layout = readMainLayoutFn({
						boardWidth: definition.width,
						boardHeight: definition.height,
					});
					const dx = x * layout.cellSize - pose.x * layout.width;
					const dy = y * layout.cellSize - pose.y * layout.height;
					const rect = canvas.getBoundingClientRect();
					point = {
						x: rect.x + rect.width / 2 + (dx - dy) * Math.SQRT1_2 * pose.zoom,
						y: rect.y + rect.height / 2 + (((dx + dy) * Math.SQRT1_2) / 2) * pose.zoom,
					};
					if (
						point.x < rect.x ||
						point.x >= rect.right ||
						point.y < rect.y ||
						point.y >= rect.bottom
					)
						throw new Error("A directed pointer point left the Board canvas.");
				},
				catch: (cause) => cause,
			});
			yield* dispatchPointerFx("pointermove", held);
		});
	const cellFx = (target: { x: number; y: number; binding?: Binding }) =>
		Effect.gen(function* () {
			if (target.binding === undefined) return target;
			const binding = target.binding;
			const location = yield* locateFx(binding);
			if (location === null) {
				if (binding.itemId !== undefined)
					return yield* Effect.fail(
						new Error(`Directed Item instance ${binding.itemId} is no longer visible.`),
					);
				return target;
			}
			const board = yield* assertActiveFx;
			return yield* Effect.try({
				try: () => {
					const definition = game.config.spaces.find(
						(space) => space.uid === board.spaceUid,
					);
					if (pose === undefined || definition === undefined)
						throw new Error("The directed camera is not ready.");
					const layout = readMainLayoutFn({
						boardWidth: definition.width,
						boardHeight: definition.height,
					});
					const rect = canvas.getBoundingClientRect();
					const dx = ((location.x - 0.5) * rect.width) / pose.zoom;
					const dy = ((location.y - 0.5) * rect.height) / pose.zoom;
					const cell = {
						x:
							(dx * Math.SQRT1_2 + dy * Math.SQRT2 + pose.x * layout.width) /
							layout.cellSize,
						y:
							(-dx * Math.SQRT1_2 + dy * Math.SQRT2 + pose.y * layout.height) /
							layout.cellSize,
					};
					binding.last = cell;
					return cell;
				},
				catch: (cause) => cause,
			});
		});
	let activeSegment: (typeof pointers)[number] | undefined;
	let departure:
		| {
				x: number;
				y: number;
		  }
		| undefined;
	const frameFx = (time: number) =>
		Effect.gen(function* () {
			yield* assertActiveFx;
			const camera = segmentFn(cameras, time);
			if (camera !== undefined) {
				const { from, to, blend } = camera;
				pose = {
					kind: "pose",
					x: from.pose.x + (to.pose.x - from.pose.x) * blend,
					y: from.pose.y + (to.pose.y - from.pose.y) * blend,
					zoom: Math.exp(
						Math.log(from.pose.zoom) +
							(Math.log(to.pose.zoom) - Math.log(from.pose.zoom)) * blend,
					),
				};
				canvas.dispatchEvent(
					new CustomEvent(CameraEvent, {
						detail: pose,
					}),
				);
			}
			const pointer = segmentFn(pointers, time);
			if (pointer === undefined) return;
			if (activeSegment !== pointer.to) {
				departure = pointer.from.binding?.last ?? (yield* cellFx(pointer.from));
				activeSegment = pointer.to;
			}
			const target = yield* cellFx(pointer.to);
			const from =
				pointer.from.binding !== undefined && pointer.from.binding === pointer.to.binding
					? target
					: (departure ?? (yield* cellFx(pointer.from)));
			if (pose === undefined)
				return yield* Effect.fail(
					new Error("Set a camera pose before directing the pointer."),
				);
			const next = sampleDirectedPointerFn({
				from: {
					...from,
					atMs: pointer.from.atMs,
				},
				to: {
					...target,
					atMs: pointer.to.atMs,
				},
				time,
				pixelsPerCell: boardCellSize * pose.zoom,
				seed: 0,
			});
			yield* movePointerFx(next.x, next.y);
		});
	const commandFx = (command: BoardCommandSchema.Direction) =>
		Effect.gen(function* () {
			yield* assertActiveFx;
			if (timed && command.type !== "button") return;
			if (command.type === "button" && command.atMs !== undefined) {
				const contactTime = command.atMs;
				const anchor = pointers.findLast((pointer) => pointer.atMs <= contactTime);
				const began = yield* Clock.currentTimeMillis;
				while (anchor?.binding !== undefined) {
					const location = yield* locateFx(anchor.binding);
					if (location === null && anchor.binding.itemId !== undefined)
						return yield* Effect.fail(
							new Error("The directed Item instance disappeared before contact."),
						);
					const pending = canvas.closest('[data-ui-cursor-scope="wait"]') !== null;
					if (location !== null && !location.moving && !pending) break;
					if ((yield* Clock.currentTimeMillis) - began > 8000)
						return yield* Effect.fail(
							new Error("The directed Item did not finish moving before contact."),
						);
					yield* Effect.sleep(16);
					yield* frameFx(command.atMs);
				}
			}
			return yield* match(command)
				.with(
					{
						type: "camera",
					},
					({ data }) =>
						Effect.sync(() => {
							pose = data;
							canvas.dispatchEvent(
								new CustomEvent(CameraEvent, {
									detail: pose,
								}),
							);
						}),
				)
				.with(
					{
						type: "pointer",
					},
					({ data: { x, y, itemUid } }) =>
						Effect.gen(function* () {
							const target =
								itemUid === undefined
									? {
											x,
											y,
										}
									: yield* cellFx({
											x,
											y,
											binding: {
												itemUid,
												near: {
													x,
													y,
												},
											},
										});
							yield* movePointerFx(target.x, target.y);
						}),
				)
				.with(
					{
						type: "button",
					},
					({ data: { down } }) =>
						Effect.gen(function* () {
							yield* Effect.try({
								try: () => {
									if (
										point === undefined ||
										document.elementFromPoint(point.x, point.y) !== canvas
									)
										throw new Error(
											"A UI surface covers the directed Board contact.",
										);
									held = down;
								},
								catch: (cause) => cause,
							});
							yield* dispatchPointerFx(down ? "pointerdown" : "pointerup", down);
						}),
				)
				.exhaustive();
		});
	return {
		frameFx,
		commandFx,
		closeFx: Effect.gen(function* () {
			if (closed) return;
			closed = true;
			if (held && point !== undefined)
				yield* dispatchPointerFx("pointercancel", false).pipe(Effect.orDie);
			held = false;
			yield* Effect.sync(() =>
				canvas.dispatchEvent(
					new CustomEvent(CameraEvent, {
						detail: null,
					}),
				),
			);
		}),
	} satisfies createBoardDirectionFx.Output;
});
