// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useMatchRoute: () => () => false,
}));
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { useGames } from "~/game-selector/ui/useGames";

class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
const CatalogReader = () => {
	useGames();
	return null;
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"shared reader",
	"game list",
] as const)("raises the catalog's exact fatal Cause at the mounted %s", async (surface) => {
	const cause = Cause.combine(Cause.fail(new Error("Catalog rejected")), Cause.interrupt());
	const state: GameDirectoryCatalog.State = {
		type: "fatal",
		cause,
	};
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(SubscriptionRef.make<GameDirectoryCatalog.State>(state)),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.void,
		importFileFx: () => Effect.die("Unused import"),
		installFx: () => Effect.die("Unused install"),
		removeFx: () => Effect.void,
	};
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);
	const caughtFn = vi.fn();
	const container = document.createElement("div");
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<TranslationTestProvider>
						<FailureBoundary>
							{surface === "shared reader" ? (
								<CatalogReader />
							) : (
								<YourGamesList
									collection="games"
									actionCards={null}
									blocked={false}
									projects={[]}
									state={state}
									importCard={null}
									onDeleteProjectFn={() => undefined}
									onRemoveGameDirectoryFn={() => undefined}
								/>
							)}
						</FailureBoundary>
					</TranslationTestProvider>
				</RegistryContext.Provider>,
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
	}
});
