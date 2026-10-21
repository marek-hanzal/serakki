import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { act, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { GameFailure } from "~/cloud-game/ui/GameFailure";
import { useCloudGameNavigation } from "~/cloud-game/ui/useCloudGameNavigation";

const handlers = vi.hoisted(() => new Map<string, () => unknown>());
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
				handlers.set(props["data-action"], () => Reflect.apply(onClickFn, null, []));
			return <actual.PrimaryButton {...props} />;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	handlers.clear();
	vi.restoreAllMocks();
});

export const mountFn = async ({
	beforeHubLoadFn = () => Promise.resolve(),
}: {
	readonly beforeHubLoadFn?: () => Promise<void>;
} = {}) => {
	const reloadFn = vi.fn();
	let replaceErrorFn: (error: Error) => void = () => {
		throw new Error("Missing GameFailure view.");
	};
	const GameView = () => {
		const { packageId } = useParams({
			strict: false,
		});
		if (!packageId) throw new Error("Missing package identity.");
		const navigation = useCloudGameNavigation(packageId);
		const [error, setErrorFn] = useState(new Error("Synthetic failed Game"));
		replaceErrorFn = setErrorFn;
		return (
			<GameFailure
				error={error}
				returnToMyFn={navigation.returnToMyFn}
				reloadFn={reloadFn}
			/>
		);
	};
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const game = createRoute({
		getParentRoute: () => rootRoute,
		path: "/my/game/$packageId",
		component: GameView,
	});
	const serakki = createRoute({
		getParentRoute: () => rootRoute,
		path: "/my/serakki/home",
		beforeLoad: beforeHubLoadFn,
		component: () => <div data-ui="TestHub" />,
	});
	const mini = createRoute({
		getParentRoute: () => rootRoute,
		path: "/my/mini/home",
		beforeLoad: beforeHubLoadFn,
		component: () => <div data-ui="TestHub" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			game,
			serakki,
			mini,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/my/game/serakki",
			],
		}),
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
	});
	const navigateFn = router.navigate;
	const navigation = vi.spyOn(router, "navigate");
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
		router.history.destroy();
	});
	await router.load();
	await act(async () => root.render(<RouterProvider router={router} />));
	const buttonFn = (action: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
		if (!button) throw new Error(`Missing action ${action}.`);
		return button;
	};
	const retainedFn = (action: string) => {
		const handlerFn = handlers.get(action);
		if (!handlerFn) throw new Error(`Missing retained action ${action}.`);
		return handlerFn;
	};
	return {
		host,
		router,
		navigation,
		navigateFn,
		reloadFn,
		buttonFn,
		retainedFn,
		replaceErrorFn,
	};
};
