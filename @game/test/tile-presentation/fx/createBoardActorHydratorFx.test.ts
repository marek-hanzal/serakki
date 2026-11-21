// long-file: 282 lines; one hydrator scenario walks live Board metadata, media and actor-binding reuse across successive views; the bulk is its literal Items, Materials and Board frames.
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createBoardActorHydratorFx } from "~/tile-presentation/fx/createBoardActorHydratorFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

it("keeps live Board metadata and media exact while reusing only the current actor bindings", () => {
	const firstId = 1,
		neighborId = 2,
		homeId = 3,
		remoteId = 4;
	const wet = createTestMaterial(501, 601);
	const dry = createTestMaterial(502, 602);
	const water = ItemSchema.parse({
		uid: 101,
		title: "Water",
		ui: "detail",
		trigger: "open",
		artwork: {
			materialUid: wet.uid,
			scale: 0.8,
		},
	});
	const stone = ItemSchema.parse({
		...water,
		uid: 102,
		artwork: {
			materialUid: dry.uid,
			scale: 0.9,
		},
	});
	const config = {
		materials: [
			wet,
			dry,
		],
		itemById: new Map([
			[
				water.uid,
				water,
			],
			[
				stone.uid,
				stone,
			],
		]),
	};
	let transportRevision = 1;
	const getResourceUrlFn = vi.fn(
		(uid: number): MediaUrl => ({
			key: `first:${uid}`,
			useFx: (consumeFx) => consumeFx(`transport:${uid}:${transportRevision}`),
		}),
	);
	const hydrator = Effect.runSync(
		createBoardActorHydratorFx({
			config,
			getResourceUrlFn,
		}),
	);
	const readFn = (board: GameViewSchema.Board) => Effect.runSync(hydrator.readFx(board));
	const actor: GameViewSchema.Actor = {
		id: firstId,
		itemUid: water.uid,
		materialUid: wet.uid,
		position: {
			x: 0,
			y: 0,
		},
		running: false,
		shortcutAvailable: false,
	};
	const neighbor = {
		...actor,
		id: neighborId,
		position: {
			x: 1,
			y: 0,
		},
	};
	const board: GameViewSchema.Board = {
		boardEpoch: 1,
		space: homeId,
		spaceUid: 301,
		navigationNotice: null,
		actors: [
			actor,
			neighbor,
		],
		environment: {
			atmosphereUid: null,
		},
	};
	try {
		const initial = readFn(board);
		expect(initial[0]?.material).toBe(initial[1]?.material);
		expect(initial[0]?.material.definition).toBe(wet);
		expect(initial[0]?.artworkScale).toBe(0.8);
		expect(getResourceUrlFn).toHaveBeenCalledExactlyOnceWith(601);
		getResourceUrlFn.mockClear();
		expect(
			readFn({
				...board,
			}),
		).toBe(initial);
		const active = {
			...actor,
			position: {
				x: 2,
				y: 1,
			},
			running: true,
			shortcutAvailable: true,
			jobProgress: {
				remainingMs: 600,
				durationMs: 1_000,
			},
		};
		const working = readFn({
			...board,
			actors: [
				active,
				neighbor,
			],
		});
		expect(working[0]).toMatchObject({
			location: {
				position: active.position,
			},
			running: true,
			shortcutAvailable: true,
			jobProgress: {
				remainingMs: 600,
				durationMs: 1_000,
			},
		});
		expect(working[0]).not.toBe(initial[0]);
		expect(working[0]?.material).toBe(initial[0]?.material);
		expect(working[1]).toBe(initial[1]);
		expect(getResourceUrlFn).not.toHaveBeenCalled();

		const transformed = {
			...actor,
			itemUid: stone.uid,
			materialUid: dry.uid,
		};
		const changedBoard = {
			...board,
			actors: [
				transformed,
				neighbor,
			],
		};
		const changed = readFn(changedBoard);
		expect(changed[0]).toMatchObject({
			itemUid: stone.uid,
			artworkScale: 0.9,
			running: false,
			shortcutAvailable: false,
			jobProgress: undefined,
		});
		expect(changed[0]?.material.definition).toBe(dry);
		expect(changed[0]?.material).not.toBe(initial[0]?.material);
		expect(changed[1]).toBe(initial[1]);
		expect(getResourceUrlFn).toHaveBeenCalledExactlyOnceWith(602);

		const remote = readFn({
			...changedBoard,
			space: remoteId,
		});
		expect(remote[0]?.location.space).toBe(remoteId);
		expect(remote[1]?.location.space).toBe(remoteId);
		expect(remote[0]?.material).toBe(changed[0]?.material);
		const arrived = readFn(changedBoard);
		const reset = readFn({
			...changedBoard,
			boardEpoch: 2,
		});
		expect(reset[0]).not.toBe(arrived[0]);
		expect(reset[0]?.material).toBe(arrived[0]?.material);
		const returned = readFn(board);
		expect(returned[0]).not.toBe(initial[0]);
		expect(returned[0]?.material).toBe(initial[0]?.material);

		const readFailureFn = (actor: GameViewSchema.Actor) =>
			Effect.runSync(
				Effect.flip(
					hydrator.readFx({
						...board,
						actors: [
							actor,
						],
					}),
				),
			);
		expect(
			readFailureFn({
				...actor,
				itemUid: 999991,
				materialUid: 999992,
			}),
		).toMatchObject({
			_tag: "ItemNotFoundError",
			itemUid: 999991,
		});
		expect(
			readFailureFn({
				...actor,
				materialUid: 999992,
			}),
		).toMatchObject({
			_tag: "ArtworkMaterialNotFoundError",
			materialUid: 999992,
		});
		expect(readFn(board)).toBe(returned);

		// Retaining the descriptor must not freeze its transport grant at hydration time.
		transportRevision = 2;
		const media = returned[0]!.material.albedo;
		if (typeof media === "string") throw new Error("Expected a late-bound media capability.");
		expect(Effect.runSync(media.useFx((url) => Effect.succeed(url)))).toBe("transport:601:2");
		Effect.runSync(hydrator.closeFx);
		getResourceUrlFn.mockClear();
		expect(readFn(board)).toEqual([]);
		expect(getResourceUrlFn).not.toHaveBeenCalled();

		const otherSession = Effect.runSync(
			createBoardActorHydratorFx({
				config,
				getResourceUrlFn: (uid) => `second:${uid}`,
			}),
		);
		try {
			const other = Effect.runSync(otherSession.readFx(board));
			expect(other[0]?.material.albedo).toBe("second:601");
			expect(other[0]?.material).not.toBe(initial[0]?.material);
		} finally {
			Effect.runSync(otherSession.closeFx);
		}
		const edited = Effect.runSync(
			createBoardActorHydratorFx({
				config: {
					...config,
					materials: [
						{
							...wet,
							artworkUid: 603,
						},
						dry,
					],
					itemById: new Map([
						[
							water.uid,
							{
								...water,
								artwork: {
									...water.artwork,
									scale: 0.6,
								},
							},
						],
					]),
				},
				getResourceUrlFn,
			}),
		);
		try {
			const revision = Effect.runSync(edited.readFx(board));
			expect(revision[0]?.artworkScale).toBe(0.6);
			expect(revision[0]?.material.definition.artworkUid).toBe(603);
			expect(revision[0]?.material).not.toBe(initial[0]?.material);
			expect(getResourceUrlFn).toHaveBeenCalledExactlyOnceWith(603);
		} finally {
			Effect.runSync(edited.closeFx);
		}
	} finally {
		Effect.runSync(hydrator.closeFx);
	}
});
