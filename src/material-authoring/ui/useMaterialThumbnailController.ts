import { Exit } from "effect";
import { useEffect, useRef, useState, type RefObject } from "react";
import { match } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";
import type { useMaterialCatalogPreviewController } from "~/material-authoring/ui/useMaterialCatalogPreviewController";
import { usePreviewMaterial } from "~/material-authoring/ui/usePreviewMaterial";

const catalogLighting = {
	lighting: {
		shadowCapacity: 1,
		frames: [
			{
				uid: "point-0",
				title: "All day",
				time: 0,
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
				frame: {
					maxBrightness: 1,
					bloom: 0,
					saturation: 1,
					board: {
						color: "#FFFFFF",
						intensity: 0.12,
					},
					items: {
						color: "#FFFFFF",
						intensity: 0.12,
					},
				},
			},
		],
	},
	time: 720,
	lights: [
		{
			id: "material-preview-light",
			ownerId: "material-preview-light",
			x: 1.5 - Math.SQRT1_2 * 0.75,
			y: 1.5 - Math.SQRT1_2 * 0.75,
			color: 0xffffff,
			intensity: 3,
			radius: 5,
			saturation: 1,
			itemTint: {
				color: 0xffffff,
				intensity: 1,
			},
		},
	],
} as const satisfies Omit<createAtmospherePreviewFx.Frame, "items">;

export namespace useMaterialThumbnailController {
	export interface Props {
		readonly material: MaterialSchema.Type;
		readonly rendererState: useMaterialCatalogPreviewController.State;
	}
	export interface Output {
		readonly canvasRef: RefObject<HTMLCanvasElement | null>;
		readonly phase: "loading" | "ready" | "failed";
	}
}

/** A card can publish only pixels from its current definition, URLs and renderer lifetime. */
export const useMaterialThumbnailController = ({
	material,
	rendererState,
}: useMaterialThumbnailController.Props): useMaterialThumbnailController.Output => {
	const { material: resolved } = usePreviewMaterial(material);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [result, setResultFn] = useState<{
		readonly material: ArtworkMaterial;
		readonly preview: createAtmospherePreviewFx.Runtime;
		readonly failed: boolean;
	}>();
	useEffect(() => {
		const target = canvasRef.current;
		if (target === null || resolved === undefined || rendererState.status !== "ready") return;
		const { preview } = rendererState;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			preview.renderToCanvasFx(
				{
					...catalogLighting,
					items: [
						{
							itemUid: material.uid,
							artworkScale: 1,
							material: resolved,
						},
					],
				},
				target,
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (controller.signal.aborted) return;
			setResultFn({
				material: resolved,
				preview,
				failed: Exit.isFailure(exit),
			});
		});
		return () => controller.abort();
	}, [
		material.uid,
		resolved,
		rendererState,
	]);
	return {
		canvasRef,
		phase: match(rendererState)
			.returnType<useMaterialThumbnailController.Output["phase"]>()
			.with(
				{
					status: "failed",
				},
				() => "failed",
			)
			.with(
				{
					status: "loading",
				},
				() => "loading",
			)
			.with(
				{
					status: "ready",
				},
				({ preview }) => {
					if (result?.material !== resolved || result?.preview !== preview)
						return "loading";
					return result.failed ? "failed" : "ready";
				},
			)
			.exhaustive(),
	};
};
