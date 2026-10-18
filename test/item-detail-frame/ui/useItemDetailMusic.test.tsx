// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { renderProvider } from "../support/ItemDetailProviderFixture";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

const musicConfig = prepareGameConfigFn({
	...testGameDirectoryConfig,
	items: {
		...testGameDirectoryConfig.items,
		water: {
			...testGameDirectoryConfig.items.water!,
			music: "track:b",
		},
		silent: {
			...testGameDirectoryConfig.items.water!,
			uid: "silent",
		},
	},
});

const changeMusicFx = (game: GameEngine, music: string | undefined) =>
	game.runFx(
		modifyRuntimeFx((runtime) =>
			Effect.succeed([
				undefined,
				{
					...runtime,
					items: runtime.items.map((item) => ({
						...item,
						item: {
							...item.item,
							music,
						},
					})),
				},
			] as const),
		),
	);

it("projects runtime music changes and disappearance from the same committed source", async () => {
	const { game, readControl, requestDetailMusicFn } = await renderProvider({
		config: musicConfig,
	});
	await act(async () => {
		await Effect.runPromise(
			game.runFx(
				spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: {
						scope: "board",
						space: 0,
						position: {
							x: 1,
							y: 0,
						},
					},
				}),
			),
		);
	});
	const item = game.getSnapshotFn().items[0];
	if (item === undefined) throw new Error("Missing initial item.");
	await act(async () => {
		Effect.runSync(
			readControl().openItemDetailFx({
				itemId: item.id,
			}),
		);
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith("track:b");
	});
	// This observer runs after the music binding, before any React presentation effect.
	const mixes: unknown[] = [];
	const unsubscribeFn = game.subscribeTransitionsFn(() => {
		mixes.push(requestDetailMusicFn.mock.lastCall?.[0]);
	});
	try {
		await act(async () => {
			await Effect.runPromise(changeMusicFx(game, "track:c"));
		});
		await act(async () => {
			await Effect.runPromise(
				game.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								items: [],
							},
						] as const),
					),
				),
			);
		});
		expect(mixes).toEqual([
			"track:b",
			"track:c",
			undefined,
		]);
	} finally {
		unsubscribeFn();
	}
});

it("retains active music across metadata wrappers and releases it for silent targets and disposal", async () => {
	const { game, readControl, requestDetailMusicFn, render, unmount } = await renderProvider({
		config: musicConfig,
	});
	await act(async () => {
		Effect.runSync(
			readControl().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
	});
	requestDetailMusicFn.mockClear();
	await act(async () =>
		render({
			...game,
		}),
	);
	expect(requestDetailMusicFn).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(
			readControl().openItemDefinitionDetailFx({
				itemUid: "silent",
			}),
		);
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
		Effect.runSync(
			readControl().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith("track:b");
	});
	await act(async () => unmount());
	expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
});

it("ignores retained music callbacks after exact session replacement and disposal", async () => {
	const fixture = await renderProvider({
		config: musicConfig,
	});
	const successor = await fixture.createGameFn(musicConfig);
	const callbacks: Array<() => void> = [];
	const successorWithObserver = {
		...successor,
		subscribeTransitionsFn: (
			listenerFn: Parameters<GameEngine["subscribeTransitionsFn"]>[0],
		) => {
			callbacks.push(() => listenerFn(successor.getTransitionSnapshotFn()));
			return successor.subscribeTransitionsFn(listenerFn);
		},
	};
	await act(async () => fixture.render(successorWithObserver));
	await act(async () => {
		Effect.runSync(
			fixture.readControl().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
	});
	const retired = callbacks.splice(0);
	expect(retired.length).toBeGreaterThan(0);
	const replacement = await fixture.createGameFn(musicConfig);
	await act(async () => fixture.render(replacement));
	await act(async () => {
		Effect.runSync(
			fixture.readControl().openItemDefinitionDetailFx({
				itemUid: "water",
			}),
		);
	});
	fixture.requestDetailMusicFn.mockClear();
	await act(async () => {
		for (const callback of retired) callback();
	});
	expect(fixture.requestDetailMusicFn).not.toHaveBeenCalled();
	await act(async () => fixture.unmount());
	fixture.requestDetailMusicFn.mockClear();
	await act(async () => {
		for (const callback of retired) callback();
	});
	expect(fixture.requestDetailMusicFn).not.toHaveBeenCalled();
});
