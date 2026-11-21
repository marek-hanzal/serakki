// long-file: 305 lines; one preview-material hook: per-channel resource URLs, the draft bake effect and ArtworkMaterial assembly share the saved-bake reuse decision and prepared state.
import { Cause, Effect, Exit, Option } from "effect";
import { useEffect, useMemo, useState } from "react";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { writeApplicationLogFx } from "~/application-diagnostics/fx/writeApplicationLogFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import { withBrowserImageProcessingFx } from "~studio/image-processing/fx/withBrowserImageProcessingFx";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMaterialBakeRecipeFn } from "~studio/artwork-material/fn/readMaterialBakeRecipeFn";
import { bakeArtworkMaterialFx } from "~studio/artwork-material/fx/bakeArtworkMaterialFx";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";

export namespace usePreviewMaterial {
	export interface Output {
		readonly material: ArtworkMaterial | undefined;
		readonly error: string | undefined;
	}
}

/** Drafts use the Save baker; committed previews read its ordinary project resources. */
export const usePreviewMaterial = (
	definition: MaterialSchema.Type | undefined,
	draft = false,
): usePreviewMaterial.Output => {
	const project = useStudioProject();
	const saved = project.config.materials.find((material) => material.uid === definition?.uid);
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
	const translucency = useResourceUrl(
		prepareDraft ? definition?.translucency?.artworkUid : undefined,
		"pack",
	);
	const thickness = useResourceUrl(
		prepareDraft ? definition?.translucency?.thicknessArtworkUid : undefined,
		"pack",
	);
	const emissive = useResourceUrl(definition?.emissive?.artworkUid, "pack");
	const glow = useResourceUrl(definition?.glow?.artworkUid, "pack");
	const savedUidFn = (channel: MaterialBake.Channel) =>
		definition === undefined || savedBake === undefined || prepareDraft
			? undefined
			: readMaterialBakeResourceUidFn(
					{
						baked: savedBake,
					},
					channel,
				);
	const transmission = useResourceUrl(savedUidFn("transmission"));
	const transmissionNormal =
		prepareDraft && definition?.translucency !== undefined ? normal : undefined;
	const surface = useResourceUrl(savedUidFn("surface"));
	const mask = useResourceUrl(savedUidFn("mask"));
	const bloom = useResourceUrl(savedUidFn("bloom"));
	const glowBloom = useResourceUrl(savedUidFn("glowBloom"));
	const sources = useMemo(
		() => ({
			albedo,
			roughness,
			metallic,
			specular,
			transmissionNormal,
			translucency,
			thickness,
			emissive,
			glow,
		}),
		[
			albedo,
			roughness,
			metallic,
			specular,
			transmissionNormal,
			translucency,
			thickness,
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
		readonly exit: Exit.Exit<MaterialBake, unknown>;
	}>();
	useEffect(() => {
		if (!prepareDraft || request === undefined || key === undefined) return;
		const recipe = readMaterialBakeRecipeFn(request);
		const urls = new Map<number, MediaUrl>();
		for (const channel of [
			"albedo",
			"roughness",
			"metallic",
			"specular",
			"transmissionNormal",
			"translucency",
			"thickness",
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
			if (Exit.isFailure(exit)) {
				if (Cause.hasInterruptsOnly(exit.cause)) return;
				// Retirement suppresses stale UI, but must retain a failed worker cleanup.
				const recorded = RendererRuntime.runSyncExit(
					writeApplicationLogFx({
						level: "error",
						message: "Material preview preparation failed",
						body: formatApplicationDiagnosticTextFn({
							value: {
								projectId: project.projectId,
								materialUid: request.uid,
								recipe,
								cause: Cause.pretty(exit.cause),
							},
						}),
					}),
				);
				if (Exit.isFailure(recorded))
					console.error(
						"Material preview failure could not be recorded.",
						exit.cause,
						recorded.cause,
					);
			}
			if (!controller.signal.aborted)
				setPreparedFn({
					key,
					exit,
				});
		});
		return () => controller.abort();
	}, [
		prepareDraft,
		request,
		key,
		sources,
		project.projectId,
	]);
	const material = useMemo<ArtworkMaterial | undefined>(() => {
		if (
			// biome-ignore lint/plugin/review-long-condition: The material is ready only when its definition and every authored texture have resolved. Unauthored optional maps need no wait.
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
				transmission,
				surface,
				mask,
				bloom,
				glowBloom,
			};
		if (prepared === undefined || prepared.key !== key || Exit.isFailure(prepared.exit))
			return undefined;
		const textures = Object.fromEntries(
			Object.entries(prepared.exit.value.textures).map(([channel, bytes]) => [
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
				baked: {
					...prepared.exit.value.data,
					resources: {},
				},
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
		transmission,
		surface,
		mask,
		bloom,
		glowBloom,
	]);
	if (
		!prepareDraft ||
		prepared === undefined ||
		prepared.key !== key ||
		Exit.isSuccess(prepared.exit)
	)
		return {
			material,
			error: undefined,
		};
	const expected = readExactCauseFailureFn(prepared.exit.cause);
	return {
		material,
		error:
			Option.isSome(expected) && expected.value instanceof Error
				? `Could not prepare the Material preview: ${expected.value.message}`
				: "Could not prepare the Material preview. See diagnostics for details.",
	};
};
