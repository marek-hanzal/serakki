// @vitest-environment jsdom
import { Effect } from "effect";
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { readItemLineStatusesFn } from "~/item-detail-read/fn/readItemLineStatusesFn";
import { ItemDetailScene } from "~/item-detail/ui/ItemDetailScene";
import { lineRunRuntime } from "~test/production-line/support/lineRunTestRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("motion/react", async (importOriginal) => ({
	...(await importOriginal<typeof import("motion/react")>()),
	AnimatePresence: ({ children }: { children: ReactNode }) => children,
	useIsPresent: () => true,
}));
const state = vi.hoisted(
	(): {
		runtime: RuntimeSchema.Type | null;
		statuses: readItemLineStatusesFn.Status[];
		clearFn: ReturnType<typeof vi.fn<(ownerItemId: string, lineUid: string) => void>>;
	} => ({
		runtime: null,
		statuses: [],
		clearFn: vi.fn<(ownerItemId: string, lineUid: string) => void>(),
	}),
);
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => ({
		readFn: Effect.runSyncExit,
		getResourceUrlFn: (id: string) => id,
		subscribeTransitionsFn: () => () => {},
	}),
}));
vi.mock("~/game-presentation/ui/useRuntimeSelector", () => ({
	useRuntimeSelector: (_game: unknown, selectorFn: (runtime: RuntimeSchema.Type) => unknown) =>
		selectorFn(
			state.runtime ??
				(() => {
					throw new Error("Missing runtime fixture.");
				})(),
		),
}));
vi.mock("~/item-detail-frame/ui/useCloseItemDetail", () => ({
	useCloseItemDetail: () => () => {},
}));
vi.mock("~/item-detail/ui/ItemLines", () => ({
	ItemLines: () => <span>Lines panel</span>,
}));
vi.mock("~/item-detail/ui/ItemLineInputs", () => ({
	ItemLineInputs: () => <span>Inputs panel</span>,
}));
vi.mock("~/item-detail/ui/useItemLinesStatus", () => ({
	useItemLinesStatus: () => state.statuses,
}));
vi.mock("~/item-detail/ui/useItemLineWorkController", () => ({
	useItemLineWorkController: ({
		ownerItemId,
		lineUid,
		disabled,
	}: {
		ownerItemId: string;
		lineUid: string;
		disabled: boolean;
	}) => ({
		clearDisabled: disabled,
		clearFn: () => state.clearFn(ownerItemId, lineUid),
	}),
}));

it("removes Simple input and action controls when the viewed owner is gone", async () => {
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
		],
	});
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const source = lineRunRuntime({});
	const owner = source.items[0];
	const renderSceneFn = () => (
		<TranslationTestProvider>
			<ItemDetailScene
				disabled={false}
				target={{
					kind: "runtime",
					itemId: owner.id,
					origin: null,
				}}
			/>
		</TranslationTestProvider>
	);
	try {
		state.runtime = {
			...source,
			items: [
				{
					...owner,
					item: {
						...owner.item,
						ui: "simple",
						lines: [
							{
								...owner.item.lines[0],
								default: true,
							},
						],
					},
				},
			],
		};
		await act(async () => root.render(renderSceneFn()));
		expect(host.querySelector('[data-ui="ItemSimpleDefaultControls"]')).not.toBeNull();
		expect(host.querySelector('[data-ui="ItemSimpleDefaultAction"]')).not.toBeNull();

		state.runtime = {
			...state.runtime,
			items: [],
		};
		await act(async () => root.render(renderSceneFn()));
		expect(host.querySelector('[data-ui="ItemInfo"]')).not.toBeNull();
		expect(
			host.querySelector<HTMLButtonElement>('[data-ui="ItemSimpleDefaultAction"]')?.disabled,
		).toBe(true);
		await act(async () => vi.advanceTimersByTime(200));
		const active = host.querySelector('[data-ui="ItemDetailContent"][data-ui-present=true]');
		expect(active?.querySelector('[data-ui="ItemSimpleDefaultControls"]')).toBeNull();
		expect(active?.querySelector('[data-ui="ItemSimpleDefaultAction"]')).toBeNull();
	} finally {
		await act(async () => root.unmount());
		host.remove();
		vi.useRealTimers();
	}
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
