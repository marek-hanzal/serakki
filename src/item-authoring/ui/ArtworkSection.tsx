import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";
import { Plus, Trash2 } from "lucide-react";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { useTranslator } from "~/translation/ui/useTranslator";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Button } from "~/ui/ui/Button";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { Mx } from "~/translation/ui/Mx";

const defaultArtwork: FormValues["artwork"] = {
	scale: 1,
	default: [
		"",
		"",
	],
};

const ArtworkFields = StudioForm.withFieldGroup({
	defaultValues: defaultArtwork,
	render: ({ group }) => {
		const translator = useTranslator();
		return (
			<>
				<StudioFormSectionDivider title={translator.textFn("Artwork")} />
				<div className="grid grid-cols-[minmax(0,1fr)_12rem] items-start gap-4">
					<group.AppField name="default[0]">
						{(field) => (
							<field.ResourceField
								emptyLabel={translator.textFn("No artwork matches this search.")}
								label={translator.textFn("Base artwork")}
								resourceType="artwork"
							/>
						)}
					</group.AppField>
					<group.AppField name="scale">
						{(field) => (
							<StudioNumberControl
								label={translator.textFn("Base tile scale")}
								description={<Mx label="Base tile scale help" />}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								min={0.25}
								max={1}
								step={0.01}
								name={field.name}
								value={field.state.value}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
				</div>
				<div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
					<group.AppField name="default[1]">
						{(field) => (
							<field.ResourceField
								emptyLabel={translator.textFn("No artwork matches this search.")}
								label={translator.textFn("Overlay artwork")}
								optional
								resourceType="artwork"
							/>
						)}
					</group.AppField>
					<StudioIconButton
						data-action="clear composite artwork"
						onClick={() => group.setFieldValue("default[1]", "")}
					>
						<Trash2 className="size-4" />
					</StudioIconButton>
				</div>
			</>
		);
	},
});

/** One optional authored effect keeps its texture, tint and blend controls together. */
const ArtworkEffectFields = () => {
	const { form } = useFormSession();
	const translator = useTranslator();
	return (
		<form.Subscribe selector={(state) => state.values.artwork.effect}>
			{(effect) => (
				<>
					<StudioFormSectionDivider
						title={translator.textFn("Artwork effect")}
						description={<Mx label="Artwork effect help" />}
						action={
							effect === undefined ? (
								<Button
									data-action="add artwork effect"
									className="min-h-8 px-3 py-1 text-xs"
									onClick={() =>
										form.setFieldValue("artwork.effect", {
											artworkUid: "",
											color: "#FFD48A",
											scale: 1.5,
											offsetX: 0,
											offsetY: 0,
											intensity: 0.6,
											blend: "screen",
										})
									}
								>
									<Plus className="size-3.5" />
									{translator.textFn("Add effect")}
								</Button>
							) : (
								<StudioIconButton
									data-action="remove artwork effect"
									title={translator.textFn("Remove effect")}
									onClick={() => form.setFieldValue("artwork.effect", undefined)}
								>
									<Trash2 className="size-4" />
								</StudioIconButton>
							)
						}
					/>
					{effect === undefined ? null : (
						<div
							className="grid grid-cols-[minmax(0,1fr)_16rem] items-start gap-3"
							data-ui="StudioArtworkEffectFields"
						>
							<form.AppField name="artwork.effect.artworkUid">
								{(field) => (
									<field.ResourceField
										emptyLabel={translator.textFn(
											"No artwork matches this search.",
										)}
										label={translator.textFn("Effect artwork")}
										resourceType="artwork"
									/>
								)}
							</form.AppField>
							<form.AppField name="artwork.effect.color">
								{(field) => {
									const error = readStudioFieldErrorFn(field.state.meta.errors);
									const color = field.state.value ?? "";
									return (
										<StudioValueField
											as="div"
											label={translator.textFn("Tint")}
											error={error}
											required
										>
											<div className="flex items-center gap-2">
												<input
													type="color"
													className="h-[var(--ak-control-min-height)] w-11 shrink-0 cursor-pointer rounded-lg border border-control-border bg-[var(--ak-studio-background)] p-1"
													title={translator.textFn("Choose tint color")}
													value={
														/^#[0-9a-f]{6}$/i.test(color)
															? color
															: "#FFFFFF"
													}
													onBlur={field.handleBlur}
													onChange={(event) =>
														field.handleChange(
															event.currentTarget.value.toUpperCase(),
														)
													}
												/>
												<input
													type="text"
													name={field.name}
													className={`${StudioInputClassName} min-w-0 font-mono uppercase`}
													value={color}
													onBlur={field.handleBlur}
													onChange={(event) =>
														field.handleChange(
															event.currentTarget.value.toUpperCase(),
														)
													}
													{...readDataUiFn({
														dataUi: "StudioArtworkEffectColorInput",
														state: {
															invalid: error !== undefined,
														},
													})}
												/>
											</div>
										</StudioValueField>
									);
								}}
							</form.AppField>
							<form.AppField name="artwork.effect.blend">
								{(field) => (
									<StudioChoiceControl
										label={translator.textFn("Blend")}
										error={readStudioFieldErrorFn(field.state.meta.errors)}
										value={field.state.value}
										onChangeFn={field.handleChange}
										options={[
											{
												label: translator.textFn("Screen (light)"),
												value: "screen",
											},
											{
												label: translator.textFn("Multiply (shadow)"),
												value: "multiply",
											},
										]}
									/>
								)}
							</form.AppField>
							<div className="grid grid-cols-2 gap-2">
								<form.AppField name="artwork.effect.scale">
									{(field) => (
										<StudioNumberControl
											label={translator.textFn("Effect tile scale")}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											min={0.25}
											max={3}
											step={0.05}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</form.AppField>
								<form.AppField name="artwork.effect.intensity">
									{(field) => (
										<StudioNumberControl
											label={translator.textFn("Intensity")}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											min={0}
											max={1}
											step={0.05}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</form.AppField>
							</div>
							<div className="col-span-2 grid grid-cols-2 gap-2">
								<form.AppField name="artwork.effect.offsetX">
									{(field) => (
										<StudioNumberControl
											label={translator.textFn("Offset X (%)")}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											step={1}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</form.AppField>
								<form.AppField name="artwork.effect.offsetY">
									{(field) => (
										<StudioNumberControl
											label={translator.textFn("Offset Y (%)")}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											step={1}
											name={field.name}
											value={field.state.value ?? Number.NaN}
											onBlurFn={field.handleBlur}
											onChangeFn={field.handleChange}
										/>
									)}
								</form.AppField>
							</div>
						</div>
					)}
				</>
			)}
		</form.Subscribe>
	);
};

export const ArtworkSection = () => {
	const { form } = useFormSession();
	const translator = useTranslator();
	return (
		<section
			className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-3"
			data-ui="StudioArtworkForm"
		>
			<StudioFormCard>
				<ArtworkFields
					form={form}
					fields="artwork"
				/>
				<ArtworkEffectFields />
			</StudioFormCard>
			<div
				className="grid min-h-0 min-w-0 [container-type:size]"
				data-ui="StudioArtworkPreviewArea"
			>
				<form.Subscribe selector={(state) => state.values.artwork}>
					{(artwork) => (
						<div
							className="group/previews grid min-h-0 min-w-0 place-items-center gap-4 data-[ui-effect=true]:grid-cols-2"
							{...readDataUiFn({
								dataUi: "StudioArtworkPreviews",
								state: {
									effect: artwork.effect !== undefined,
								},
							})}
						>
							<figure className="grid min-h-0 min-w-0 justify-items-center gap-2">
								<figcaption className="text-sm font-semibold text-muted">
									{translator.textFn("Item render")}
								</figcaption>
								<ArtworkTilePreview
									className="aspect-square size-[min(72cqh,44cqw)] rounded-2xl border-2 border-accent group-data-[ui-effect=false]/previews:size-[min(72cqh,90cqw)]"
									resourceUids={
										artwork.default[1]
											? [
													artwork.default[0],
													artwork.default[1],
												]
											: [
													artwork.default[0],
												]
									}
									scale={artwork.scale}
									effect={artwork.effect}
								/>
							</figure>
							{artwork.effect === undefined ? null : (
								<figure className="grid min-h-0 min-w-0 justify-items-center gap-2">
									<figcaption className="text-sm font-semibold text-muted">
										{translator.textFn("Effect only")}
									</figcaption>
									<ArtworkTilePreview
										className="aspect-square size-[min(72cqh,44cqw)] rounded-2xl"
										resourceUids={[]}
										scale={1}
										effect={artwork.effect}
									/>
								</figure>
							)}
						</div>
					)}
				</form.Subscribe>
			</div>
		</section>
	);
};
