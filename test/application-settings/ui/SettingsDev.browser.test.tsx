// @vitest-environment jsdom

import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { RegistryContext } from "@effect/atom-react";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Route } from "~/@routes/desktop/_launcher/settings/dev";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";

const requests = vi.hoisted(() =>
	vi.fn<typeof fetch>(async () => {
		throw new Error(
			"Opening browser Dev settings must not request backend or native operations.",
		);
	}),
);
vi.mock("~/backend-connection/fx/createBackendConnectionFx", () => ({
	createBackendConnectionFx: () =>
		Effect.succeed({
			baseUrl: "https://data.serakki.test/api",
			clientId: "browser",
			fetchFn: requests,
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
		}),
}));

it("opens Dev on the real browser host without mounting unavailable native commands", async () => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	const readNativeFn = vi.fn(() => {
		throw new Error("Browser settings cannot read a native host.");
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		get: readNativeFn,
	});
	Effect.runSync(
		RendererRuntime.installFx(CloudRendererLayer("https://data.serakki.test/api", "synthetic")),
	);
	await RendererRuntime.runPromise(Effect.void);
	const Dev = Route.options.component;
	if (Dev === undefined) throw new Error("Missing Dev route component.");
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: RendererAtomRegistry,
					},
					createElement(Dev),
				),
			);
		});
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="SettingsDev"]')).not.toBeNull(),
		);
		await vi.waitFor(() =>
			expect(
				AsyncResult.isSuccess(RendererAtomRegistry.get(DiagnosticsFilesAvailabilityAtom)),
			).toBe(true),
		);
		expect(container.querySelector('[data-ui="SettingsCli"]')).toBeNull();
		expect(container.querySelector('[data-ui="SettingsCliCompletion"]')).toBeNull();
		expect(container.querySelector('[data-ui="SettingsUserData"]')).toBeNull();
		expect(container.querySelector('[data-ui="SettingsHardReset"]')).toBeNull();
		expect(requests).not.toHaveBeenCalled();
		expect(readNativeFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
		await RendererRuntime.dispose();
		container.remove();
		Reflect.deleteProperty(window, "serakki");
	}
});
