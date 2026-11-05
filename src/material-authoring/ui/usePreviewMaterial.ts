import { Effect, Exit } from "effect";
import { useEffect, useMemo, useState } from "react";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { readMaterialBakeRecipeFn } from "~/artwork-material/fn/readMaterialBakeRecipeFn";
import { bakeArtworkMaterialFx } from "~/artwork-material/fx/bakeArtworkMaterialFx";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { withBrowserImageProcessingFx } from "~/image-processing/fx/withBrowserImageProcessingFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Drafts use the Save baker; committed previews read its ordinary project resources. */
export const usePreviewMaterial = (
	definition: MaterialSchema.Type | undefined,
	draft = false,
): ArtworkMaterial | undefined => {
	const saved = useStudioProject().config.materials.find(
		(material) => material.uid === definition?.uid,
	);
	const reuseSaved =
		saved?.baked !== undefined &&
		definition !== undefined &&
		equalProjectValueFn(readMaterialBakeRecipeFn(saved), readMaterialBakeRecipeFn(definition));
	const prepareDraft = draft && !reuseSaved;
	const savedBake = reuseSaved ? saved.baked : definition?.baked;
	const albedo = useResourceUrl(definition?.artworkUid, "pack");
	const normal = useResourceUrl(definition?.normal?.artworkUid, "pack");
	const roughness = useResourceUrl(
		prepareDraft ? definition?.roughness?.artworkUid : undefined,
		"pack",
	);
	const metallic = useResourceUrl(
		prepareDraft ? definition?.metallic?.artworkUid : undefined,
		"pack",
	);
	const specular = useResourceUrl(
		prepareDraft ? definition?.specular?.artworkUid : undefined,
		"pack",
	);
	const emissive = useResourceUrl(definition?.emissive?.artworkUid, "pack");
	const glow = useResourceUrl(definition?.glow?.artworkUid, "pack");
	const savedUidFn = (channel: MaterialBake.Channel) =>
		definition === undefined || savedBake === undefined || prepareDraft
			? undefined
			: readMaterialBakeResourceUidFn(definition.uid, channel);
	const surface = useResourceUrl(savedUidFn("surface"));
	const shadow = useResourceUrl(savedUidFn("shadow"));
	const occlusion = useResourceUrl(savedUidFn("occlusion"));
	const bloom = useResourceUrl(savedUidFn("bloom"));
	const glowBloom = useResourceUrl(savedUidFn("glowBloom"));
	const sources = useMemo(
		() => ({
			albedo,
			roughness,
			metallic,
			specular,
			emissive,
			glow,
		}),
		[
			albedo,
			roughness,
			metallic,
			specular,
			emissive,
			glow,
		],
	);
	const key =
		definition === undefined
			? undefined
			: JSON.stringify([
					definition.uid,
					readMaterialBakeRecipeFn(definition),
					...Object.values(sources).map((source) =>
						source === undefined ? null : readMediaUrlKeyFn(source),
					),
				]);
	// Uniform edits update the renderer directly and do not schedule another pixel bake.
	const request = useMemo(
		() => definition,
		[
			key,
		],
	);
	const [prepared, setPreparedFn] = useState<{
		readonly key: string;
		readonly bake: MaterialBake;
	}>();
	useEffect(() => {
		if (!prepareDraft || request === undefined || key === undefined) return;
		const recipe = readMaterialBakeRecipeFn(request);
		const urls = new Map<string, MediaUrl>();
		for (const channel of [
			"albedo",
			"roughness",
			"metallic",
			"specular",
			"emissive",
			"glow",
		] as const) {
			const uid = recipe.inputs[channel];
			if (uid === undefined) continue;
			const url = sources[channel];
			if (url === undefined) return;
			urls.set(uid, url);
		}
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			withBrowserImageProcessingFx(
				Effect.gen(function* () {
					yield* Effect.sleep(180);
					return yield* bakeArtworkMaterialFx({
						material: request,
						readSourceFx: (uid) => {
							const url = urls.get(uid);
							return url === undefined
								? Effect.fail(new Error(`Preview Artwork ${uid} is unavailable.`))
								: readMediaBytesFx(url);
						},
					});
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (!controller.signal.aborted && Exit.isSuccess(exit))
				setPreparedFn({
					key,
					bake: exit.value,
				});
		});
		return () => controller.abort();
	}, [
		prepareDraft,
		request,
		key,
		sources,
	]);
	return useMemo(() => {
		if (
			definition === undefined ||
			albedo === undefined ||
			(definition.normal !== undefined && normal === undefined) ||
			(definition.emissive?.artworkUid !== undefined && emissive === undefined) ||
			(definition.glow !== undefined && glow === undefined)
		)
			return undefined;
		if (!prepareDraft)
			return {
				definition: reuseSaved
					? {
							...definition,
							baked: savedBake,
						}
					: definition,
				albedo,
				normal,
				emissive,
				glow,
				surface,
				shadow,
				occlusion,
				bloom,
				glowBloom,
			};
		if (prepared === undefined || prepared.key !== key) return undefined;
		const textures = Object.fromEntries(
			Object.entries(prepared.bake.textures).map(([channel, bytes]) => [
				channel,
				{
					key: `draft-material:${key}:${channel}`,
					useFx: (consumeFx) =>
						Effect.acquireUseRelease(
							Effect.sync(() =>
								URL.createObjectURL(
									new Blob([
										Uint8Array.from(bytes),
									]),
								),
							),
							consumeFx,
							(url) => Effect.sync(() => URL.revokeObjectURL(url)),
						),
				} satisfies MediaUrl,
			]),
		);
		return {
			definition: {
				...definition,
				baked: prepared.bake.data,
			},
			albedo,
			normal,
			emissive,
			glow,
			...textures,
		};
	}, [
		definition,
		prepareDraft,
		reuseSaved,
		savedBake,
		prepared,
		key,
		albedo,
		normal,
		emissive,
		glow,
		surface,
		shadow,
		occlusion,
		bloom,
		glowBloom,
	]);
};
