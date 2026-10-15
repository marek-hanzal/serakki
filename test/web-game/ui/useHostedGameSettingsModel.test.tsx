// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { useHostedGameSettingsModel } from "../../../web/game/src/game-entry/ui/useHostedGameSettingsModel";

const navigateFn = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	useNavigate: () => navigateFn,
	useParams: () => ({
		packageId: "exact.package",
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(Layer.empty)));
afterAll(async () => {
	await RendererRuntime.dispose();
	RendererAtomRegistry.dispose();
});

it("keeps Settings exit admitted through delayed navigation and reports its rejection inside command ownership", async () => {
	let model: useSettingsModel.Output | undefined;
	const Probe = () => {
		model = useHostedGameSettingsModel();
		return null;
	};
	const readModelFn = () => {
		if (model === undefined) throw new Error("Settings model missing.");
		return model;
	};
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<Probe />
				</RegistryContext.Provider>,
			),
		);
		let completeNavigationFn: (() => void) | undefined;
		navigateFn.mockReturnValue(
			new Promise<void>((resolveFn) => {
				completeNavigationFn = resolveFn;
			}),
		);
		await act(async () => readModelFn().goBackFn());
		expect(readModelFn().blocked).toBe(true);
		await act(async () => readModelFn().goBackFn());
		expect(navigateFn).toHaveBeenCalledTimes(1);
		await act(async () => completeNavigationFn?.());
		expect(readModelFn().blocked).toBe(false);
		const rejected = new Error("Navigation rejected");
		navigateFn.mockRejectedValue(rejected);
		await act(async () => readModelFn().goBackFn());
		expect(readModelFn().status).toEqual({
			kind: "navigation-error",
			error: rejected,
		});
		expect(readModelFn().blocked).toBe(false);
	} finally {
		await act(async () => root.unmount());
	}
});
