// @vitest-environment jsdom
import { Deferred, Effect, Exit } from "effect";
import { act, useState, type ComponentProps } from "react";
import { expect, it, vi } from "vitest";
import { HostedGameApp } from "~/cloud-game/ui/HostedGameApp";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { useGameEntryController } from "~/game-onboarding/ui/useGameEntryController";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import {
	createHarness,
	makeResource,
} from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { mountGameRouteFn } from "./useHostedGameController.lifecycle.test/fixture";

const edge = vi.hoisted(() => {
	const entries: useGameEntryController.Props[] = [];
	return {
		runPromiseExitFn: vi.fn(),
		prepareEntryFn: vi.fn(),
		reloadFn: vi.fn(),
		entries,
		actions: new Map<string, () => unknown>(),
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
		runPromise: async (effect: Effect.Effect<unknown, unknown>) => {
			const exit: Exit.Exit<unknown, unknown> = await edge.runPromiseExitFn(effect);
			if (Exit.isFailure(exit)) throw exit.cause;
			return exit.value;
		},
		runPromiseExit: edge.runPromiseExitFn,
	},
}));
vi.mock("~/cloud-game/ui/useCloudGameNavigation", async (importOriginalFn) => {
	const actual =
		await importOriginalFn<typeof import("~/cloud-game/ui/useCloudGameNavigation")>();
	return {
		useCloudGameNavigation: (packageId: string) => ({
			...actual.useCloudGameNavigation(packageId),
			reloadFn: edge.reloadFn,
		}),
	};
});
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: () => edge.prepareEntryFn(),
}));
vi.mock("~/game-onboarding/ui/GameEntry", () => ({
	GameEntry: (props: useGameEntryController.Props) => {
		edge.entries.push(props);
		props.entryLease.value.resolveResourceFn({
			resourceType: "image",
			resourceUid: "letter",
		});
		return <div data-ui="PreparedWelcome" />;
	},
}));
vi.mock("~/ui/ui/PrimaryButton", async (importOriginalFn) => {
	const actual = await importOriginalFn<typeof import("~/ui/ui/PrimaryButton")>();
	return {
		...actual,
		PrimaryButton: (
			props: ComponentProps<typeof actual.PrimaryButton> & {
				"data-action": string;
			},
		) => {
			const onClickFn = props.onClick;
			if (onClickFn)
				edge.actions.set(props["data-action"], () => Reflect.apply(onClickFn, null, []));
			return <actual.PrimaryButton {...props} />;
		},
	};
});

it("retires welcome failure only when a fresh same-package entry lease is prepared", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const createdFn = vi.fn((packageId: string) =>
		Effect.succeed(
			makeResource({
				packageId,
			}),
		),
	);
	const harness = createHarness(createdFn);
	edge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	let firstFails = true;
	edge.prepareEntryFn.mockImplementation(() =>
		Effect.sync(() => {
			const first = edge.prepareEntryFn.mock.calls.length === 1;
			return {
				config: prepareGameConfigFn(testGameDirectoryConfig),
				tutorialSeen: true,
				resolveResourceFn: () => {
					if (first && firstFails) throw new Error("First welcome render failed");
					return undefined;
				},
			};
		}),
	);
	let rerenderFn: () => void = () => {
		throw new Error("Missing hosted view");
	};
	const View = () => {
		const [, setRevisionFn] = useState(0);
		rerenderFn = () => setRevisionFn((revision) => revision + 1);
		return <HostedGameApp />;
	};
	const route = await mountGameRouteFn(undefined, false, View);
	const gate = Deferred.makeUnsafe<void>();
	const started = Deferred.makeUnsafe<void>();
	const navigation = vi.spyOn(route.router, "navigate");
	try {
		expect(route.host.querySelector('[data-ui="HostedGameFailure"]')).not.toBeNull();
		const first = edge.entries[0];
		const failureReturnFn = edge.actions.get("return to hub");
		const failureReloadFn = edge.actions.get("reload game");
		if (!first || !failureReturnFn || !failureReloadFn)
			throw new Error("Missing initial welcome callbacks");
		const failedRenders = edge.entries.length;
		firstFails = false;
		await act(async () => rerenderFn());
		expect(edge.prepareEntryFn).toHaveBeenCalledOnce();
		expect(edge.entries).toHaveLength(failedRenders);
		expect(route.host.querySelector('[data-ui="HostedGameFailure"]')).not.toBeNull();
		route.router.routesById["/my/hub"].options.loader = async () => {
			Effect.runSync(Deferred.succeed(started, undefined));
			await Effect.runPromise(Deferred.await(gate));
		};
		await act(async () => route.router.history.back());
		await Effect.runPromise(Deferred.await(started));
		await act(async () => {
			await first.onEnterFn();
			await first.onReturnFn();
			await failureReturnFn();
			failureReloadFn();
		});
		expect(createdFn).not.toHaveBeenCalled();
		expect(navigation).not.toHaveBeenCalled();
		expect(edge.reloadFn).not.toHaveBeenCalled();
		await act(async () => route.router.history.forward());
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(edge.prepareEntryFn).toHaveBeenCalledTimes(2);
			expect(route.router.state.status).toBe("idle");
			expect(route.host.querySelector('[data-ui="PreparedWelcome"]')).not.toBeNull();
		});
		expect(route.host.querySelector('[data-ui="HostedGameFailure"]')).toBeNull();
		const fresh = edge.entries.at(-1);
		if (!fresh) throw new Error("Missing readmitted welcome");
		expect(fresh.entryLease).not.toBe(first.entryLease);
		navigation.mockClear();
		await act(async () => {
			await first.onEnterFn();
			await first.onReturnFn();
			await failureReturnFn();
			failureReloadFn();
		});
		expect(createdFn).not.toHaveBeenCalled();
		expect(navigation).not.toHaveBeenCalled();
		expect(edge.reloadFn).not.toHaveBeenCalled();
		expect(route.router.state.location.pathname).toBe("/my/game/A/board");
		expect(route.host.querySelector('[data-ui="PreparedWelcome"]')).not.toBeNull();
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
		vi.restoreAllMocks();
	}
});
