import { Exit } from "effect";
import { useEffect, useRef, useState, type RefObject } from "react";
import { isMatching, match } from "ts-pattern";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { GameClock } from "~/game-time/constant/GameClock";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { createAtmospherePreviewFx } from "~studio/tile-rendering/fx/createAtmospherePreviewFx";
import type { useMaterialCatalogPreviewController } from "~studio/material-authoring/ui/useMaterialCatalogPreviewController";
import { usePreviewMaterial } from "~studio/material-authoring/ui/usePreviewMaterial";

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

/** Fixed noon environment and upper-left test light for static Material captures. */
const MaterialThumbnailLighting = {
	lighting: {
		shadowCapacity: 1,
		phases: [
			{
				uid: 1,
				title: "All day",
				timeOfDayMs: 0,
				blend: {
					durationMs: 0,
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
	time: 12 * GameClock.HourMs,
	lights: [
		{
			ownerId: "material-preview-light",
			x: 1.5 - Math.SQRT1_2 * 0.75,
			y: 1.5 - Math.SQRT1_2 * 0.75,
			color: 0xffffff,
			intensity: 3,
			radius: 5,
			falloff: "physical",
			saturation: 1,
			itemTint: {
				color: 0xffffff,
				intensity: 1,
			},
		},
	],
} as const satisfies Omit<createAtmospherePreviewFx.Frame, "items">;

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
		if (
			target === null ||
			resolved === undefined ||
			!isMatching(
				{
					status: "ready",
				},
				rendererState,
			)
		)
			return;
		const { preview } = rendererState;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			preview.renderToCanvasFx(
				{
					...MaterialThumbnailLighting,
					items: [
						{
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
