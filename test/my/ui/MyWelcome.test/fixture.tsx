import { createMemoryHistory } from "@tanstack/react-router";
import { Effect, Exit, Layer, Scope } from "effect";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { getRouter } from "~/router";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

const transport = vi.hoisted(() => ({
	completeFn:
		vi.fn<
			(input: {
				readonly signal?: AbortSignal;
				readonly fetch?: typeof fetch;
			}) => Promise<unknown>
		>(),
}));
export const rpc = transport;
vi.mock("~/registration/serverfn/registrationCompleteFn", () => ({
	registrationCompleteFn: transport.completeFn,
}));

vi.mock("~/registration/serverfn/registrationRequestFn", () => ({
	registrationRequestFn: vi.fn(),
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));

export const revokedFn = vi.fn(() => false);
export const auth: BrowserAuth = {
	user: {
		id: "verified-player",
		email: "player@example.test",
	},
	fetchFn: vi.fn<typeof fetch>(),
	isRevokedFn: revokedFn,
	signOutFx: Effect.void,
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(async () => Effect.runPromise(RendererRuntime.installFx(Layer.empty)));
afterAll(async () => RendererRuntime.dispose());
beforeEach(() => {
	rpc.completeFn.mockReset();
	revokedFn.mockReset();
	revokedFn.mockReturnValue(false);
});

export const createRouterFn = ({
	runtime = RendererRuntime,
}: {
	readonly runtime?: typeof RendererRuntime;
} = {}) => {
	const router = getRouter();
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: auth,
				rendererRuntime: runtime,
				cloudPreferencesFx: Effect.void,
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				"/my/welcome?return=%2Fmy%2Fserapacks",
			],
		}),
		defaultPendingMs: 0,
		defaultPendingMinMs: 0,
	});
	return router;
};
export const disposeRouterFn = async (router: ReturnType<typeof createRouterFn>) => {
	await Effect.runPromise(Scope.close(router.options.context.documentScope, Exit.void));
	router.history.destroy();
};
