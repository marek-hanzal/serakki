// @vitest-environment jsdom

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
		const { container, caughtFn, actionButton, catalog, ready } = await renderAuxiliaryActionFn(
			Cause.fail(error),
		);
		expect(container.textContent).toContain(error.message);
		expect(actionButton.disabled).toBe(false);
		expect(caughtFn).not.toHaveBeenCalled();
		expect(SubscriptionRef.getUnsafe(catalog.state)).toBe(ready);
		expect(catalog.importFileFx).not.toHaveBeenCalled();
	});

	it.each([
		[
			"defect",
			Cause.die(new Error("Native operation defect")),
		],
		[
			"composite failures",
			Cause.combine(Cause.fail("first"), Cause.fail("second")),
		],
		[
			"failure with interruption",
			Cause.combine(Cause.fail("failed"), Cause.interrupt()),
		],
		[
			"pure interruption",
			Cause.interrupt(),
		],
	] as const)(
		"raises the original %s Cause at the mounted boundary without catalog mutation",
		async (_name, cause) => {
			const { container, caughtFn, catalog, ready } = await renderAuxiliaryActionFn(cause);
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			expect(container.querySelector('[data-ui="GameDirectorySelector"]')).toBeNull();
			expect(SubscriptionRef.getUnsafe(catalog.state)).toBe(ready);
			expect(catalog.importFileFx).not.toHaveBeenCalled();
		},
	);
});
