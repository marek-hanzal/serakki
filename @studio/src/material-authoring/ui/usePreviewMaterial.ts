import { Cause, Effect, Exit, Option } from "effect";
import { useEffect, useMemo, useState } from "react";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import { withBrowserImageProcessingFx } from "~studio/image-processing/fx/withBrowserImageProcessingFx";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMaterialBakeRecipeFn } from "~studio/artwork-material/fn/readMaterialBakeRecipeFn";
import { bakeArtworkMaterialFx } from "~studio/artwork-material/fx/bakeArtworkMaterialFx";
import { useResourceUrls } from "~studio/authoring-session/ui/useResourceUrls";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useMaterialResourceUrls } from "~studio/material-authoring/ui/useMaterialResourceUrls";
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
	const recipe = definition === undefined ? undefined : readMaterialBakeRecipeFn(definition);
	const reuseSaved =
		saved?.baked !== undefined &&
		recipe !== undefined &&
		equalProjectValueFn(readMaterialBakeRecipeFn(saved), recipe);
	const prepareDraft = draft && !reuseSaved;
	// A draft's own bake replaces any stale saved bake; an unchanged recipe reads the saved one.
	const committed = useMemo(() => {
		if (definition === undefined) return [];
		if (prepareDraft)
			return [
				{
					...definition,
					baked: undefined,
				},
			];
		return [
			reuseSaved
				? {
						...definition,
						baked: saved?.baked,
					}
				: definition,
		];
	}, [
		definition,
		prepareDraft,
		reuseSaved,
		saved?.baked,
	]);
	const resources = useMaterialResourceUrls(committed);
	const inputUids = prepareDraft
		? Object.values(recipe?.inputs ?? {}).filter((uid) => uid !== undefined)
		: [];
	const inputKey = inputUids.join(",");
	const requestedInputs = useMemo(
		() => inputUids,
		[
			inputKey,
		],
	);
	const inputs = useResourceUrls(requestedInputs, "pack");
	const key =
		definition === undefined
			? undefined
			: JSON.stringify([
					definition.uid,
					recipe,
					...requestedInputs.map((uid) => {
						const url = inputs.get(uid);
						return url === undefined ? null : readMediaUrlKeyFn(url);
					}),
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
		if (requestedInputs.some((uid) => !inputs.has(uid))) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			withBrowserImageProcessingFx(
				Effect.gen(function* () {
					yield* Effect.sleep(180);
					return yield* bakeArtworkMaterialFx({
						material: request,
						readSourceFx: (uid) => {
							const url = inputs.get(uid);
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
					Effect.flatMap(ApplicationDiagnostics, (diagnostics) =>
						diagnostics.writeApplicationLogFx({
							level: "error",
							message: "Material preview preparation failed",
							body: formatApplicationDiagnosticTextFn({
								value: {
									projectId: project.projectId,
									materialUid: request.uid,
									recipe: readMaterialBakeRecipeFn(request),
									cause: Cause.pretty(exit.cause),
								},
							}),
						}),
					),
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
		requestedInputs,
		inputs,
		project.projectId,
	]);
	const material = useMemo<ArtworkMaterial | undefined>(() => {
		const [source] = committed;
		// Unauthored optional maps need no wait; every authored Artwork map must resolve.
		if (source === undefined || !resources.ready) return undefined;
		const resolveFn = (definition: MaterialSchema.Type) =>
			Effect.runSync(
				resolveArtworkMaterialFx({
					materialUid: definition.uid,
					config: {
						materials: [
							definition,
						],
					},
					getResourceUrlFn: (uid) => {
						const url = resources.urls.get(uid);
						if (url === undefined)
							throw new Error(`Preview resource ${uid} is not ready.`);
						return url;
					},
				}),
			);
		if (!prepareDraft) return resolveFn(source);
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
			...resolveFn({
				...source,
				baked: {
					...prepared.exit.value.data,
					resources: {},
				},
			}),
			...textures,
		};
	}, [
		committed,
		resources,
		prepareDraft,
		prepared,
		key,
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
