// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ItemDetailArtworkContext } from "~/item-detail/context/ItemDetailArtworkContext";
import type { createItemDetailArtworkFx } from "~/item-detail/fx/createItemDetailArtworkFx";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { ItemDetailArtworkProvider } from "~/item-detail/ui/ItemDetailArtworkProvider";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted<{
	game: Pick<GameEngine, "presentation" | "reportCriticalFailureFn"> | undefined;
	owner: createItemDetailArtworkFx.Owner | undefined;
}>(() => ({
	game: undefined,
	owner: undefined,
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	return {
		RendererRuntime: {
			runPromiseExit: Effect.runPromiseExit,
		},
	};
});
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => state.game,
}));
vi.mock("~/item-detail/fx/createItemDetailArtworkFx", async () => {
	const { Effect } = await import("effect");
	return {
		createItemDetailArtworkFx: () =>
			Effect.sync(() => {
				if (state.owner === undefined) throw new Error("Missing controlled artwork owner.");
				return state.owner;
			}),
	};
});
vi.mock("~/ui/ui/ItemArtwork", () => ({
	ItemArtwork: ({ sourceUrl }: { readonly sourceUrl: string }) => (
		<span data-source={sourceUrl} />
	),
}));
const roots: Root[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await act(async () => root.unmount());
});

it("publishes only the current target and Material when a previous face finishes late", async () => {
	const oldPixels = Effect.runSync(Deferred.make<MediaUrl>());
	const newPixels = Effect.runSync(Deferred.make<MediaUrl>());
	const owner: createItemDetailArtworkFx.Owner = {
		readFx: vi.fn((itemUid, material) =>
			Deferred.await(
				itemUid === "old" && material === undefined ? oldPixels : newPixels,
			).pipe(Effect.uninterruptible),
		),
		closeFx: Effect.void,
	};
	const host = document.createElement("div");
	const root = createRoot(host);
	roots.push(root);
	const renderFn = (itemUid: string, material?: ArtworkMaterial) =>
		act(async () =>
			root.render(
				<ItemDetailArtworkContext value={owner}>
					<ItemDetailArtwork
						itemUid={itemUid}
						material={material}
						className="size-12"
					/>
				</ItemDetailArtworkContext>,
			),
		);
	await renderFn("old");
	const selected: ArtworkMaterial = {
		definition: createTestMaterial("new", "new"),
		albedo: "new",
	};
	await renderFn("old", selected);
	await renderFn("old", {
		...selected,
	});
	expect(owner.readFx).toHaveBeenCalledTimes(2);
	await act(async () => {
		await Effect.runPromise(Deferred.succeed(newPixels, "new-pixels"));
	});
	expect(host.querySelector("[data-source]")?.getAttribute("data-source")).toBe("new-pixels");
	await renderFn("new");
	expect(host.querySelector("[data-source]")?.getAttribute("data-source")).toBe("new-pixels");
	await act(async () => {
		await Effect.runPromise(Deferred.succeed(oldPixels, "old-pixels"));
	});
	expect(host.querySelector("[data-source]")?.getAttribute("data-source")).toBe("new-pixels");
});

it("keeps an unmounting Detail registered until Game presentation has joined its native cleanup", async () => {
	const gate = Effect.runSync(Deferred.make<void>());
	const closingFn = vi.fn();
	const closeFx = Effect.runSync(
		Effect.cached(Effect.sync(closingFn).pipe(Effect.andThen(Deferred.await(gate)))),
	);
	state.owner = {
		readFx: () => Effect.succeed("unused"),
		closeFx,
	};
	const presentation = await Effect.runPromise(createGamePresentationFx());
	state.game = {
		presentation,
		reportCriticalFailureFn: vi.fn(),
	};
	const registered = vi.spyOn(presentation, "registerFx");
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	await act(async () => root.render(<ItemDetailArtworkProvider />));
	expect(registered).toHaveBeenCalledTimes(1);
	await act(async () => root.render(null));
	await vi.waitFor(() => expect(closingFn).toHaveBeenCalledTimes(1));
	const retirement = Effect.runPromise(presentation.retireFx);
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	expect(presentation.isRetirementCompleteFn()).toBe(false);
	await Effect.runPromise(Deferred.succeed(gate, undefined));
	await retirement;
	expect(presentation.isRetirementCompleteFn()).toBe(true);
	expect(closingFn).toHaveBeenCalledTimes(1);
});
