// long-file: 310 lines; one frame's ordered light publication: every face's illumination and Material surface inputs, then the light field, fog and bloom, all from one sampled frame.
import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { captureAtmosphereLightingFn } from "~/game-scene/fn/captureAtmosphereLightingFn";
import type { prepareLightContributorsFx } from "~/game-scene/fx/prepareLightContributorsFx";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import type { PointLight } from "~/lighting/type/PointLight";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createAtmosphereFogFx } from "~/tile-rendering/fx/createAtmosphereFogFx";

export namespace publishLightFrameFx {
	/** Advanced artwork surfaces: one shared light table and the active surface settings. */
	export interface SurfaceLighting {
		readonly sources: createArtworkLightSourcesFx.Owner;
		readonly readSettingsFn: () => ArtworkSurfaceLighting;
	}
}

const usesMaterialSurfaceFn = (
	material: MaterialSchema.Type | undefined,
	settings: ArtworkSurfaceLighting | undefined,
	transmission: ActorVisual["primaryTransmission"],
) =>
	match({
		material,
		settings,
		transmission,
	})
		.with(
			{
				material: {
					translucency: {
						strength: P.when((strength) => strength > 0),
					},
				},
				settings: {
					enabled: true,
				},
				transmission: P.not(undefined),
			},
			() => true,
		)
		.with(
			{
				material: P.not(undefined),
				settings: {
					enabled: true,
				},
			},
			({ material, settings }) =>
				!isMatching(
					{
						view: "lit",
					},
					settings,
				) ||
				match(material)
					.with(
						P.union(
							{
								normal: P.not(undefined),
							},
							{
								roughness: P.not(undefined),
							},
							{
								metallic: P.not(undefined),
							},
							{
								specular: P.not(undefined),
							},
							{
								selfLight: {
									strength: P.when((strength) => strength > 0),
								},
							},
						),
						() => true,
					)
					.otherwise(() => false),
		)
		.otherwise(() => false);

/** Publishes one frame's Board light: each face's illumination and Material inputs, then the light field, fog and bloom. */
export const publishLightFrameFx = Effect.fnUntraced(function* ({
	application,
	field,
	sourceIndex,
	surfaceLighting,
	advancedMaterials,
	layout,
	sources,
	casters,
	faces,
	sampleFn,
	fieldLighting,
	fog,
	bloomEnabled,
}: {
	readonly application: SceneApplication;
	readonly field: createLightFieldFx.Owner;
	readonly sourceIndex?: createLightSourceIndexFx.Owner;
	readonly surfaceLighting?: publishLightFrameFx.SurfaceLighting;
	readonly advancedMaterials: boolean;
	readonly layout: SurfaceLayout;
	readonly sources: readonly PointLight[];
	readonly casters: readonly createLightFieldFx.Caster[];
	readonly faces: readonly prepareLightContributorsFx.Face[];
	/** The visible clock's sampler, fixed for this whole frame. */
	readonly sampleFn: (x: number, y: number) => captureAtmosphereLightingFn.Sample;
	readonly fieldLighting: Omit<createLightFieldFx.Frame["lighting"], "sampleFn">;
	readonly fog: Pick<createAtmosphereFogFx.Frame, "field" | "height"> | undefined;
	readonly bloomEnabled: boolean;
}) {
	yield* sourceIndex?.updateFx(sources, {
		x: layout.x / layout.cellSize,
		y: layout.y / layout.cellSize,
		width: layout.width / layout.cellSize,
		height: layout.height / layout.cellSize,
	}) ?? Effect.void;
	const surfaceSettings = advancedMaterials ? surfaceLighting?.readSettingsFn() : undefined;
	const artworkSources =
		surfaceLighting !== undefined &&
		faces.some(
			({ visual }) =>
				!visual.advancedMapsPending &&
				usesMaterialSurfaceFn(
					visual.item.material.definition,
					surfaceSettings,
					visual.primaryTransmission,
				),
		)
			? yield* surfaceLighting.sources.updateFx(sources)
			: undefined;
	const artworkSurface = match({
		sources: artworkSources,
		settings: surfaceSettings,
	})
		.with(
			{
				sources: P.not(undefined),
				settings: P.not(undefined),
			},
			(surface) => surface,
		)
		.otherwise(() => undefined);
	for (const { visual, x, y, ownerId, scale } of faces) {
		const sample = sampleFn(
			(x * layout.cellSize - layout.x) / layout.width,
			(y * layout.cellSize - layout.y) / layout.height,
		);
		const illumination = sample.lighting;
		const local = {
			red: 0,
			green: 0,
			blue: 0,
		};
		let saturation = illumination.saturation;
		const definition = visual.item.material.definition;
		const useArtworkSurface =
			artworkSurface !== undefined &&
			!visual.advancedMapsPending &&
			usesMaterialSurfaceFn(definition, artworkSurface.settings, visual.primaryTransmission);
		if (!useArtworkSurface) {
			const lighting = readPointLightingFn({
				x,
				y,
				sources,
				ambient: illumination.items,
				saturation,
			});
			saturation = lighting.saturation;
			for (const { source, intensity } of lighting.contributions) {
				if (source.ownerId === ownerId || source.itemTint === undefined) continue;
				const light = readLightRadianceFn({
					color: source.itemTint.color,
					intensity: source.itemTint.intensity * intensity,
				});
				local.red += light.red;
				local.green += light.green;
				local.blue += light.blue;
			}
		}
		const input = {
			local,
			ambient: illumination.items,
			saturation,
			maxBrightness: illumination.maxBrightness,
		};
		const normal = visual.primaryNormal;
		const packed = visual.primarySurface;
		const emissive = visual.primaryEmissive;
		const bloom = visual.primaryBloom;
		const owner = visual.primaryLighting;
		const glowOwner = visual.primaryGlow;
		const glowTexture = visual.primaryGlowTexture;
		const glowBloom = visual.primaryGlowBloom;
		yield* glowOwner?.updateFx({
			glow: definition.glow,
			texture: glowTexture,
			bloom: glowBloom,
			size: visual.size,
		}) ?? Effect.void;
		if (!useArtworkSurface) {
			yield* owner.updateFx({
				...input,
				material: definition,
				emissive,
				bloom,
			});
			continue;
		}
		const imageSpan = ((visual.artworkLayout?.size ?? visual.size) * scale) / layout.cellSize;
		const imageOffsetX = (visual.primary.position.x * scale) / layout.cellSize;
		const imageOffsetY = (visual.primary.position.y * scale) / layout.cellSize;
		// Mini-PBR samples a camera-facing image in authored Board coordinates.
		// Its horizontal and downward image axes use the same ground inverse as pointer input.
		const axisX: [
			number,
			number,
		] = [
			imageSpan * Math.SQRT1_2,
			-imageSpan * Math.SQRT1_2,
		];
		const axisY: [
			number,
			number,
		] = [
			imageSpan * Math.SQRT2,
			imageSpan * Math.SQRT2,
		];

		yield* owner.updateFx({
			...input,
			material: definition,
			emissive,
			bloom,
			surface: {
				sourceIndex: sourceIndex?.frame,
				normal,
				transmission: visual.primaryTransmission,
				surface: packed,
				lights: artworkSurface.sources,
				settings: artworkSurface.settings,
				celestialLight: sample.celestialLight,
				material: definition,
				emissive,
				ambientSaturation: illumination.saturation,
				owner: artworkSurface.sources.owners.get(ownerId) ?? -1,
				origin: [
					x +
						Math.SQRT1_2 * imageOffsetX -
						Math.SQRT2 * imageOffsetY -
						imageSpan * (Math.SQRT1_2 / 2 + Math.SQRT2),
					y -
						Math.SQRT1_2 * imageOffsetX -
						Math.SQRT2 * imageOffsetY -
						imageSpan * (-Math.SQRT1_2 / 2 + Math.SQRT2),
				],
				axisX,
				axisY,
			},
		});
	}
	yield* field.updateFx({
		cellSize: layout.cellSize,
		board: {
			x: layout.x,
			y: layout.y,
			width: layout.width,
			height: layout.height,
		},
		sources,
		casters,
		lighting: {
			...fieldLighting,
			sampleFn: (x, y) => sampleFn(x, y).lighting,
		},
	});
	yield* application.atmosphereFog.updateFx(
		fog === undefined
			? undefined
			: {
					field: fog.field,
					fieldSize: fieldLighting.size,
					height: fog.height,
					board: layout,
					sources: field.sourceTexture,
					sourceCount: sources.length,
					sourceVersion: field.readSourceVersionFn(),
				},
	);
	yield* application.atmosphereBloom.updateFx({
		field: field.atmosphere,
		fieldSize: fieldLighting.size,
		board: layout,
		view: application.view,
		width: application.screen.width,
		height: application.screen.height,
		enabled: bloomEnabled,
	});
});
