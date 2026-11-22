// long-file: 319 lines; one Material preview: local preview lighting state, its controls, the section's map selection and the map and result renders share one lifecycle.
import type { MaterialEditSection } from "~studio/material-authoring/type/MaterialEditSection";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { ImageOff, Lightbulb, Moon } from "lucide-react";
import { useMemo, useState, type PropsWithChildren } from "react";
import { match } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { PointLight } from "~/lighting/type/PointLight";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import { usePreviewMaterial } from "~studio/material-authoring/ui/usePreviewMaterial";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { Select } from "~/primitive/ui/Select";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { ArtworkPreview } from "~studio/tile-rendering/ui/ArtworkPreview";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { StudioFormLayout } from "~studio/studio-control/ui/StudioFormLayout";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";

const lightingOptions = [
	{
		value: "light",
		label: "Test light",
		icon: Lightbulb,
		description: "Preview the Material with ambient light and an adjustable test light.",
	},
	{
		value: "self",
		label: "Own light",
		icon: Lightbulb,
		description:
			"Preview the Item’s own white light in darkness. Its position and strength follow Self light.",
	},
	{
		value: "dark",
		label: "Darkness",
		icon: Moon,
		description: "Remove ambient and test light to inspect emission and bloom.",
	},
] as const;

const MaterialMapPreview = ({ artworkUid }: { readonly artworkUid: number | undefined }) => {
	const url = useResourceUrl(artworkUid, "pack");
	return url === undefined ? (
		<div
			className="grid size-full place-items-center text-subtle"
			title="No map"
		>
			<ImageOff className="size-8" />
		</div>
	) : (
		<MediaImage
			src={url}
			alt=""
			draggable={false}
			className="size-full object-contain"
		/>
	);
};

/** Preview lighting stays local across tabs; the section picks the maps beside the result. */
export const MaterialPreview = ({
	material,
	section,
	children,
}: PropsWithChildren<{
	readonly material: MaterialSchema.Type;
	readonly section: MaterialEditSection;
}>) => {
	const enabled = section === "artwork" || material[section] !== undefined;
	const maps = match(section)
		.with("artwork", () => [
			{
				label: "Base Artwork",
				artworkUid: material.artworkUid,
			},
		])
		.with("selfLight", () => [
			{
				label: "Source canvas",
				artworkUid: material.artworkUid,
			},
		])
		.with("translucency", () => [
			{
				label: "Transmission mask",
				artworkUid: material.translucency?.artworkUid,
			},
			{
				label: "Thickness map",
				artworkUid: material.translucency?.thicknessArtworkUid,
			},
		])
		.otherwise((channel) => [
			{
				label: `${MaterialSectionOptions.find(({ value }) => value === channel)?.label} map`,
				artworkUid: material[channel]?.artworkUid,
			},
		]);
	const [mode, setModeFn] = useState<"light" | "self" | "dark">("light");
	const [direction, setDirectionFn] = useState(225);
	const [intensity, setIntensityFn] = useState(3);
	const definition = useMemo(
		() =>
			MaterialSchema.safeParse({
				...material,
				title: material.title || "Preview",
			}),
		[
			material,
		],
	);
	const { material: resolved, error } = usePreviewMaterial(
		enabled && definition.success ? definition.data : undefined,
		true,
	);
	const atmosphere = useMemo(
		() =>
			({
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
								intensity: mode === "light" ? 0.12 : 0,
							},
							items: {
								color: "#FFFFFF",
								intensity: mode === "light" ? 0.12 : 0,
							},
						},
					},
				],
			}) satisfies AtmosphereLightingSchema.Type,
		[
			mode,
		],
	);
	const validLighting =
		Number.isFinite(direction) &&
		direction >= 0 &&
		direction <= 360 &&
		Number.isFinite(intensity) &&
		intensity >= 0 &&
		intensity <= 64;
	const lights = useMemo<readonly PointLight[]>(
		() =>
			mode !== "light" || !validLighting
				? []
				: [
						{
							ownerId: "material-preview:test-light",
							x: 1.5 + Math.cos((direction * Math.PI) / 180) * 0.75,
							y: 1.5 + Math.sin((direction * Math.PI) / 180) * 0.75,
							color: 0xffffff,
							intensity,
							radius: 5,
							falloff: "physical",
							saturation: 1,
							itemTint: {
								color: 0xffffff,
								intensity: 1,
							},
						},
					],
		[
			mode,
			direction,
			intensity,
			validLighting,
		],
	);
	const unavailable =
		error === undefined ? <ImageOff className="size-12" /> : <StudioFormError error={error} />;
	return (
		<StudioFormLayout
			fill
			detail={
				enabled ? (
					<div
						className="grid h-full min-h-0 min-w-0 grid-rows-2 gap-4 overflow-hidden"
						data-ui="MaterialPreview"
					>
						<div
							className="flex min-h-0 min-w-0 gap-4"
							data-ui="MaterialMapPreviews"
						>
							{maps.map(({ label, artworkUid }) => (
								<div
									key={label}
									className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
								>
									<p className="shrink-0 text-sm text-muted">{label}</p>
									<div className="relative min-h-0 flex-1 [container-type:size]">
										<div className="absolute top-1/2 left-1/2 size-[min(100cqw,100cqh)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl bg-canvas">
											<MaterialMapPreview artworkUid={artworkUid} />
										</div>
									</div>
								</div>
							))}
						</div>
						<div
							className="flex min-h-0 min-w-0 flex-col gap-2"
							data-ui="MaterialResultPreview"
						>
							<p className="shrink-0 text-sm text-muted">Result</p>
							<div className="relative min-h-0 flex-1 [container-type:size]">
								<div className="absolute top-1/2 left-1/2 size-[min(100cqw,100cqh)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl">
									{resolved !== undefined &&
									(mode === "dark" || validLighting) ? (
										<ArtworkPreview
											material={resolved}
											scale={1}
											atmosphere={atmosphere}
											lighting={
												mode === "self"
													? {
															shadow: false,
															shadowOffset: {
																x: 0,
																y: 0,
															},
															occlusionColor: "#FFFFFF",
															source: {
																color: "#FFFFFF",
																intensity,
																radius: 5,
																falloff: "soft",
																saturation: 1,
																itemTint: {
																	color: "#FFFFFF",
																	strength: 1,
																},
															},
														}
													: undefined
											}
											lights={lights}
										/>
									) : (
										<div
											className="grid size-full place-items-center p-4 text-subtle"
											title="Preview unavailable"
										>
											{unavailable}
										</div>
									)}
								</div>
							</div>
						</div>
					</div>
				) : undefined
			}
		>
			<Scrollable
				className="h-full pr-2"
				data-ui="MaterialFields"
			>
				<div className="grid gap-8">
					{enabled ? (
						<div
							className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-end gap-4"
							data-ui="MaterialPreviewLighting"
						>
							<StudioValueField
								label="Preview lighting"
								description="Only affects this preview. Darkness removes both ambient and test light to isolate emission and bloom."
							>
								<Select
									label="Preview lighting"
									size="control"
									value={mode}
									options={lightingOptions}
									onChangeFn={setModeFn}
								/>
							</StudioValueField>
							<StudioNumberControl
								name="material-preview-direction"
								label="Direction"
								description="Test light angle around the Material: 0° right, 90° below, 180° left, 270° above."
								required={false}
								min={0}
								max={360}
								step={15}
								value={direction}
								disabled={mode === "dark"}
								onChangeFn={setDirectionFn}
							/>
							<StudioNumberControl
								name="material-preview-intensity"
								label="Intensity"
								description="Test light intensity. Does not change the Material or Item Lighting."
								required={false}
								min={0}
								max={64}
								step={0.25}
								value={intensity}
								disabled={mode === "dark"}
								onChangeFn={setIntensityFn}
							/>
						</div>
					) : null}
					{children}
				</div>
			</Scrollable>
		</StudioFormLayout>
	);
};
