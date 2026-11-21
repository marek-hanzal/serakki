// long-file: 267 lines; two capture-sharing scenarios on createItemDetailArtworkFx that share one mocked preview, Material fixture and fake engine.
// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { createAtmospherePreviewFx } from "~/tile-rendering/fx/createAtmospherePreviewFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createItemDetailArtworkFx } from "~/item-detail/fx/createItemDetailArtworkFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	SyntheticConfigUids,
	syntheticGameConfig,
} from "~test/game-config/support/syntheticConfig";

const U = {
	plain: 601,
	hero: 602,
	input: 603,
	plainMaterial: 701,
	plainArtwork: 702,
	lit: 703,
	base: 704,
	emission: 705,
	glow: 706,
} as const;
const sourceByUid = new Map<number, string>([
	[
		U.plainArtwork,
		"plain-base",
	],
	[
		U.base,
		"base",
	],
	[
		U.emission,
		"emission",
	],
	[
		U.glow,
		"glow",
	],
]);

const state = vi.hoisted(() => ({
	acquireFn: vi.fn(),
	renderFx:
		vi.fn<
			(
				frame: createAtmospherePreviewFx.Frame,
				target: HTMLCanvasElement,
			) => Effect.Effect<void>
		>(),
	closeFx: vi.fn<() => Effect.Effect<void>>(),
}));
vi.mock("~/tile-rendering/fx/createAtmospherePreviewFx", async () => {
	const { Effect } = await import("effect");
	return {
		createAtmospherePreviewFx: (props: unknown) =>
			Effect.sync(() => {
				state.acquireFn(props);
				return {
					renderToCanvasFx: state.renderFx,
					closeFx: Effect.suspend(state.closeFx),
				};
			}),
	};
});

const material: MaterialSchema.Type = {
	...createTestMaterial(U.lit, U.base),
	emissive: {
		artworkUid: U.emission,
		color: "#20FF30",
		intensity: 1,
		bloom: {
			intensity: 0.5,
			radius: 0.1,
		},
	},
	glow: {
		scale: 1,
		artworkUid: U.glow,
		color: "#20FF30",
		intensity: 1,
		offset: {
			x: 0,
			y: 0,
		},
		bloom: {
			intensity: 0.5,
			radius: 0.1,
		},
	},
};
const createGameFn = () => {
	const item = syntheticGameConfig.items[SyntheticConfigUids.water];
	if (item === undefined) throw new Error("Missing synthetic Item.");
	const prepareFn = (lit: MaterialSchema.Type) =>
		prepareGameConfigFn({
			...syntheticGameConfig,
			materials: [
				createTestMaterial(U.plainMaterial, U.plainArtwork),
				lit,
			],
			items: Object.fromEntries(
				[
					U.plain,
					U.hero,
					U.input,
				].map((uid) => [
					uid,
					{
						...item,
						uid,
						conditions: [],
						artwork: {
							materialUid: uid === U.plain ? U.plainMaterial : U.lit,
							scale: 1,
						},
					},
				]),
			),
		});
	let config = prepareFn(material);
	let version = 1;
	const game = {
		get config() {
			return config;
		},
		getResourceUrlFn: (uid: number) => {
			const source = sourceByUid.get(uid);
			if (source === undefined) throw new Error(`Missing media ${uid}.`);
			return `${source}@${version}`;
		},
	} satisfies Pick<GameEngine, "config" | "getResourceUrlFn">;
	return {
		game,
		reviseFn: () => {
			config = prepareFn({
				...material,
				emissive: {
					artworkUid: U.emission,
					color: "#20FF30",
					bloom: {
						intensity: 0.5,
						radius: 0.1,
					},
					intensity: 2,
				},
			});
		},
		replaceSourcesFn: () => {
			version++;
		},
	};
};

beforeEach(() => {
	state.acquireFn.mockReset();
	state.closeFx.mockReset().mockReturnValue(Effect.void);
	state.renderFx.mockReset().mockImplementation((frame, target) =>
		Effect.sync(() => {
			target.dataset.pixels = JSON.stringify(frame.items[0]?.material);
		}),
	);
	vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (
		this: HTMLCanvasElement,
	) {
		return `data:${this.dataset.pixels}`;
	});
});
afterEach(() => vi.restoreAllMocks());

it("shares hero and input pixels while retaining full Material and media revision identity", async () => {
	const fixture = createGameFn();
	const owner = await Effect.runPromise(
		createItemDetailArtworkFx({
			game: fixture.game,
			host: document.createElement("div"),
		}),
	);
	try {
		expect(await Effect.runPromise(owner.readFx(U.plain))).toBe("plain-base@1");
		expect(state.acquireFn).not.toHaveBeenCalled();
		const [hero, input] = await Effect.runPromise(
			Effect.all(
				[
					owner.readFx(U.hero),
					owner.readFx(U.input),
				],
				{
					concurrency: "unbounded",
				},
			),
		);
		expect(hero).toBe(input);
		expect(await Effect.runPromise(owner.readFx(U.hero))).toBe(hero);
		expect(state.acquireFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				layout: "item",
				transparent: true,
			}),
		);
		expect(state.renderFx).toHaveBeenCalledTimes(1);
		expect(state.renderFx.mock.calls[0]?.[0].items[0]?.material).toEqual({
			definition: material,
			normal: undefined,
			albedo: "base@1",
			emissive: "emission@1",
			glow: "glow@1",
		});
		fixture.reviseFn();
		const revised = await Effect.runPromise(owner.readFx(U.hero));
		expect(revised).not.toBe(hero);
		fixture.replaceSourcesFn();
		expect(await Effect.runPromise(owner.readFx(U.hero))).not.toBe(revised);
		expect(state.renderFx).toHaveBeenCalledTimes(3);
		expect(state.acquireFn).toHaveBeenCalledTimes(1);
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
	expect(state.closeFx).toHaveBeenCalledTimes(1);
});

it("keeps a shared capture alive for another reader and joins late native completion before retiring", async () => {
	const capture = Effect.runSync(Deferred.make<void>());
	const nativeClose = Effect.runSync(Deferred.make<void>());
	state.renderFx.mockReturnValue(Deferred.await(capture).pipe(Effect.uninterruptible));
	state.closeFx.mockReturnValue(Deferred.await(nativeClose));
	const owner = await Effect.runPromise(
		createItemDetailArtworkFx({
			game: createGameFn().game,
			host: document.createElement("div"),
		}),
	);
	const hero = Effect.runFork(owner.readFx(U.hero));
	const input = Effect.runFork(owner.readFx(U.input));
	await vi.waitFor(() => expect(state.renderFx).toHaveBeenCalledTimes(1));
	await Effect.runPromise(Fiber.interrupt(hero));
	const heroExit = await Effect.runPromise(Fiber.await(hero));
	expect(Exit.isFailure(heroExit) && Cause.hasInterruptsOnly(heroExit.cause)).toBe(true);
	const close = Effect.runFork(owner.closeFx);
	const concurrentClose = Effect.runFork(owner.closeFx);
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	expect(state.closeFx).not.toHaveBeenCalled();
	await Effect.runPromise(Deferred.succeed(capture, undefined));
	await vi.waitFor(() => expect(state.closeFx).toHaveBeenCalledTimes(1));
	expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled();
	let completed = false;
	const joined = Effect.runPromise(Fiber.join(concurrentClose)).then(() => {
		completed = true;
	});
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	expect(completed).toBe(false);
	await Effect.runPromise(Deferred.succeed(nativeClose, undefined));
	await Promise.all([
		joined,
		Effect.runPromise(Fiber.join(close)),
	]);
	const inputExit = await Effect.runPromise(Fiber.await(input));
	expect(Exit.isFailure(inputExit) && Cause.hasInterruptsOnly(inputExit.cause)).toBe(true);
	expect(state.closeFx).toHaveBeenCalledTimes(1);
	const retiredRead = await Effect.runPromiseExit(owner.readFx(U.hero));
	expect(Exit.isFailure(retiredRead) && Cause.hasInterruptsOnly(retiredRead.cause)).toBe(true);
});
