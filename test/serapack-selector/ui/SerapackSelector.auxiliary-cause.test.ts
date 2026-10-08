// @vitest-environment jsdom

import { Cause, Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import {
	buttonByText,
	cleanupSerapackSelectorTests,
	renderSerapackSelector,
} from "~test/serapack-selector/ui/SerapackSelector.test/fixture";

afterEach(async () => {
	await cleanupSerapackSelectorTests();
	vi.restoreAllMocks();
});

const renderAuxiliaryActionFn = async (
	command: "select" | "open-directory",
	cause: Cause.Cause<unknown>,
) => {
	const ready: SerapackCatalog.State = {
		type: "ready",
		serapacks: [],
	};
	const catalog: SerapackCatalog = {
		state: Effect.runSync(SubscriptionRef.make<SerapackCatalog.State>(ready)),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.die("Unexpected refresh"),
		importFileFx: vi.fn(() => Effect.die("Unexpected import")),
		installFx: () => Effect.die("Unexpected install"),
		removeFx: () => Effect.die("Unexpected removal"),
	};
	const storage: SerapackStorage = {
		listFx: Effect.die("Unexpected list"),
		readFx: () => Effect.die("Unexpected read"),
		removeFx: () => Effect.die("Unexpected storage removal"),
		selectImportFileFx: command === "select" ? Effect.failCause(cause) : Effect.succeed(null),
		openUserDirectoryFx: command === "open-directory" ? Effect.failCause(cause) : Effect.void,
	};
	const result = await renderSerapackSelector({
		catalog,
		serapackStorage: storage,
	});
	const actionButton =
		command === "select"
			? result.container.querySelector<HTMLButtonElement>(
					'[data-ui="YourGamesSerapackImport"]',
				)
			: buttonByText(result.container, "Open Serapack folder");
	if (actionButton === null) throw new Error("Missing auxiliary action");
	await act(async () => actionButton.click());
	return {
		...result,
		actionButton,
		catalog,
		ready,
	};
};

describe.each([
	"select",
	"open-directory",
] as const)("Serapack selector %s Cause boundary", (command) => {
	it("keeps a sole typed failure recoverable without mutating the catalog", async () => {
		const error = new Error("Native operation unavailable");
		const { container, caughtFn, actionButton, catalog, ready } = await renderAuxiliaryActionFn(
			command,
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
			const { container, caughtFn, catalog, ready } = await renderAuxiliaryActionFn(
				command,
				cause,
			);
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			expect(container.querySelector('[data-ui="SerapackSelector"]')).toBeNull();
			expect(SubscriptionRef.getUnsafe(catalog.state)).toBe(ready);
			expect(catalog.importFileFx).not.toHaveBeenCalled();
		},
	);
});
