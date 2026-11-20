// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";
import {
	clearSaveMock,
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "./GameLoadRouteLifecycle.test/fixture";

beforeEach(setUpGameLoadRouteTest);
afterEach(tearDownGameLoadRouteTest);

it("resets the active package and returns to its fresh entry", async () => {
	vi.useRealTimers();
	const discard = vi.fn();
	createGameFxMock.mockReturnValueOnce(
		Effect.succeed(
			createGame({
				disposeWithoutSaveFx: Effect.sync(discard),
			}),
		),
	);
	const { rendererRuntime, router } = createHarness(`/game/${packageId}/action/reset`);
	await rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId));

	await router.load();

	expect(discard).toHaveBeenCalledOnce();
	expect(clearSaveMock).toHaveBeenCalledExactlyOnceWith({ packageId });
	expect(createGameFxMock).toHaveBeenCalledOnce();
	expect(router.state.location.pathname).toBe(`/enter-game/${packageId}`);
	expect(
		rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		),
	).toBeNull();
});
