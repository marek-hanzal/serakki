// @vitest-environment jsdom
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { Cause, Effect, Layer } from "effect";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import type { DemoGame } from "~/demo-game/type/DemoGame";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {
		production: {
			boardUid: "board",
			itemUid: "bear",
		},
	},
}));
vi.mock("~/demo-game/fx/createDemoGameFx", () => ({
	createDemoGameFx: () => operationFx,
}));
let operationFx: Effect.Effect<DemoGame, Error>;
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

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

it("preserves a nonrecoverable startup Cause at the mounted boundary", async () => {
	const cause = Cause.combine(
		Cause.fail(new Error("Expected rejection")),
		Cause.die(new Error("Cleanup defect")),
	);
	operationFx = Effect.failCause(cause);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const Probe = () => {
		useProductionDemoController({});
		return null;
	};
	const caughtFn = vi.fn();
	const root = createRoot(document.createElement("div"), {
		onCaughtError: caughtFn,
	});
	try {
		await act(() =>
			root.render(
				<FailureBoundary>
					<Probe />
				</FailureBoundary>,
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0]?.[0]).toEqual(cause);
	} finally {
		await act(() => root.unmount());
	}
});

it("interrupts retired startup and records a disposal defect without updating unmounted UI", async () => {
	const releasedFn = vi.fn();
	const defect = new Error("Demo close defect");
	operationFx = Effect.never.pipe(
		Effect.ensuring(Effect.sync(releasedFn).pipe(Effect.andThen(Effect.die(defect)))),
	);
	const logFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const Probe = () => {
		useProductionDemoController({});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	await act(() => root.render(<Probe />));
	await act(() => root.unmount());
	expect(releasedFn).toHaveBeenCalledOnce();
	expect(logFn).toHaveBeenCalledWith(
		expect.any(String),
		expect.objectContaining({
			reasons: expect.arrayContaining([
				expect.objectContaining({
					defect,
				}),
			]),
		}),
	);
});
