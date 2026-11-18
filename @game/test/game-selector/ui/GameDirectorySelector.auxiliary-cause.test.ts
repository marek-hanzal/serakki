// @vitest-environment jsdom
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

import { Cause, Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import {
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

const renderAuxiliaryActionFn = async (cause: Cause.Cause<unknown>) => {
	const ready: GameDirectoryCatalog.State = {
		type: "ready",
		games: [],
	};
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(SubscriptionRef.make<GameDirectoryCatalog.State>(ready)),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.die("Unexpected refresh"),
		importFileFx: vi.fn(() => Effect.die("Unexpected import")),
		installFx: () => Effect.die("Unexpected install"),
		removeFx: () => Effect.die("Unexpected removal"),
	};
	const storage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		listFx: Effect.die("Unexpected list"),
		readFx: () => Effect.die("Unexpected read"),
		removeFx: () => Effect.die("Unexpected storage removal"),
	};
	const result = await renderGameDirectorySelector({
		catalog,
		directoryStorage: storage,
		directorySelection: {
			selectImportDirectoryFx: Effect.failCause(cause),
		},
	});
	const actionButton = result.container.querySelector<HTMLButtonElement>(
		'[data-ui="YourGamesGameDirectoryImport"]',
	);
	if (actionButton === null) throw new Error("Missing auxiliary action");
	await act(async () => actionButton.click());
	return {
		...result,
		actionButton,
		catalog,
		ready,
	};
};

describe("Game directory selector admission Cause boundary", () => {
	it("keeps a sole typed failure recoverable without mutating the catalog", async () => {
		const error = new Error("Native operation unavailable");
		const { caughtFn, catalog, ready } = await renderAuxiliaryActionFn(Cause.fail(error));
		expect(caughtFn).not.toHaveBeenCalled();
		expect(SubscriptionRef.getUnsafe(catalog.state)).toBe(ready);
		expect(catalog.importFileFx).not.toHaveBeenCalled();
	});

	it("raises the original failure with interruption Cause at the mounted boundary without catalog mutation", async () => {
		const cause = Cause.combine(Cause.fail("failed"), Cause.interrupt());
		const { container, caughtFn, catalog, ready } = await renderAuxiliaryActionFn(cause);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
		expect(container.querySelector('[data-ui="GameDirectorySelector"]')).toBeNull();
		expect(SubscriptionRef.getUnsafe(catalog.state)).toBe(ready);
		expect(catalog.importFileFx).not.toHaveBeenCalled();
	});
});
