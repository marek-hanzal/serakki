// @vitest-environment jsdom
import { Effect } from "effect";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
import { describe, expect, it, vi } from "vitest";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import {
	whiteTexture,
	palette,
	createItem,
	createControlledTextures,
	createActor,
} from "~test/tile-rendering/fx/ActorVisualReadiness.test/fixture";

describe("texture readiness", () => {
	it("retires an artwork pair while its material maps are pending without publishing late pixels", async () => {
		const { resolves, releases, textures } = createControlledTextures(true, true);
		const { actor, frames } = createActor({
			item: createItem({
				emissive: true,
				glow: true,
				normal: true,
				surface: true,
			}),
			textures,
		});
		const visual = actor.currentVisual;
		await vi.waitFor(() => expect(resolves.has("normal:resource:old")).toBe(true));
		resolves.get("resource:old")?.(whiteTexture);
		Effect.runSync(destroyTileActorFx(actor));
		resolves.get("normal:resource:old")?.(whiteTexture);
		resolves.get("surface:resource:old")?.(whiteTexture);
		resolves.get("emissive:resource:old")?.(whiteTexture);
		resolves.get("bloom:resource:old")?.(whiteTexture);
		resolves.get("glow:resource:old")?.(whiteTexture);
		resolves.get("glow-bloom:resource:old")?.(whiteTexture);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.closed).toBe(true);
		expect(visual.primaryNormal).toBeUndefined();
		expect(visual.primarySurface).toBeUndefined();
		expect(visual.primaryEmissive).toBeUndefined();
		expect(visual.primaryBloom).toBeUndefined();
		expect(visual.primaryGlowTexture).toBeUndefined();
		expect(visual.primaryGlowBloom).toBeUndefined();
		expect(releases.get("resource:old")).toHaveBeenCalledOnce();
		expect(frames.reportCriticalFailureFn).not.toHaveBeenCalled();
	});

	it("ignores a superseded texture load after the desired artwork reverses", async () => {
		const { resolves, textures } = createControlledTextures(false, true);
		const canonical = createItem({
			surface: true,
		});
		const next = createItem({
			sourceUrl: "resource:next",
			materialUids: {
				material: 311,
				artwork: 312,
				emissive: 313,
				glow: 314,
				normal: 315,
				roughness: 316,
			},
			surface: true,
		});
		const { actor, frames } = createActor({
			item: canonical,
			textures,
		});
		await vi.waitFor(() => expect(resolves.has("resource:old")).toBe(true));
		const firstOldResolveFn = resolves.get("resource:old");
		firstOldResolveFn?.(whiteTexture);
		const originalSurface = createTestTexture();
		const staleSurface = createTestTexture();
		resolves.get("surface:resource:old")?.(originalSurface);
		await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
		const original = actor.currentVisual;

		const updateFn = (item: TileActorItem) =>
			Effect.runSync(
				updateTileActorFx({
					crossfadeArtworkFx: ({ onCompleteFn }) => Effect.sync(onCompleteFn),
					actor,
					frames,
					item,
					palette,
					size: 80,
					textures,
				}),
			);
		updateFn(next);
		const superseded = actor.pendingVisual;
		await vi.waitFor(() => expect(resolves.has("resource:next")).toBe(true));
		resolves.get("resource:next")?.(whiteTexture);
		updateFn(canonical);
		expect(superseded?.closed).toBe(true);
		expect(actor.currentVisual).toBe(original);
		expect(actor.pendingVisual).toBeNull();
		expect(resolves.get("resource:old")).toBe(firstOldResolveFn);
		resolves.get("surface:resource:next")?.(staleSurface);
		await Promise.resolve();
		await Promise.resolve();
		expect(actor.currentVisual).toBe(original);
		expect(original.closed).toBe(false);
		expect(original.primarySurface).toBe(originalSurface);
		expect(superseded?.primarySurface).toBeUndefined();
		Effect.runSync(destroyTileActorFx(actor));
		originalSurface.dispose();
		staleSurface.dispose();
	});
});
