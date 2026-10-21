// @vitest-environment jsdom

import { act, Component, type PropsWithChildren } from "react";
import { Cause, Effect, Layer } from "effect";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCopyButtonController } from "~/ui/ui/useCopyButtonController";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Clipboard } from "~/clipboard/service/Clipboard";

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(Clipboard, {
				writeTextFx: (value) => writeTextFx(value),
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());

Object.assign(globalThis, {
	IS_REACT_ACT_ENVIRONMENT: true,
});

let root: Root;
let container: HTMLDivElement;
let controller: useCopyButtonController.Output;
const writeTextFx = vi.fn<Clipboard["writeTextFx"]>();

const Probe = ({ value }: { readonly value: string }) => {
	controller = useCopyButtonController({
		value,
	});
	return null;
};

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

beforeEach(() => {
	vi.useFakeTimers();
	writeTextFx.mockReset();
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("useCopyButtonController", () => {
	it.each([
		Cause.combine(
			Cause.fail(new Error("Clipboard unavailable")),
			Cause.die(new Error("Clipboard defect")),
		),
	])(
		"preserves a nonrecoverable clipboard Cause at the mounted render boundary: %s",
		async (cause) => {
			writeTextFx.mockReturnValue(Effect.failCause(cause));
			const caughtFn = vi.fn();
			await act(async () => root.unmount());
			root = createRoot(container, {
				onCaughtError: caughtFn,
			});
			await act(async () =>
				root.render(
					<FailureBoundary>
						<Probe value="item-id" />
					</FailureBoundary>,
				),
			);
			await act(async () => controller.copyFn());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toEqual(cause);
			expect(vi.getTimerCount()).toBe(0);
		},
	);
});
