import { MaterialSelector } from "~/material-authoring/ui/MaterialSelector";
import { Markdown } from "~/ui/ui/Markdown";
import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";
import { Trash2 } from "lucide-react";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";

import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import type { FormValues } from "~/item-authoring/type/FormValues";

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
		return (
			<>
				<StudioFormSectionDivider title="Materials" />
				<div className="grid grid-cols-[minmax(0,1fr)_12rem] items-start gap-4">
					<group.AppField name="default[0]">
						{(field) => (
							<MaterialSelector
								label="Base material"
								value={field.state.value}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
					<group.AppField name="scale">
						{(field) => (
							<StudioNumberControl
								label="Base tile scale"
								description={
									<Markdown>
										{
											"Sizes the base image and overlay inside one Board tile.\n\n**1** uses the full image canvas; **0.5** uses half. It never changes occupied cells.\n"
										}
									</Markdown>
								}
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
							<MaterialSelector
								label="Overlay material"
								optional
								value={field.state.value}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
								onBlurFn={field.handleBlur}
								onChangeFn={field.handleChange}
							/>
						)}
					</group.AppField>
					<StudioIconButton
						data-action="clear overlay material"
						onClick={() => group.setFieldValue("default[1]", "")}
					>
						<Trash2 className="size-4" />
					</StudioIconButton>
				</div>
			</>
		);
	},
});

export const ArtworkSection = () => {
	const { form } = useFormSession();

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
			</StudioFormCard>
			<div
				className="grid min-h-0 min-w-0 [container-type:size]"
				data-ui="StudioArtworkPreviewArea"
			>
				<form.Subscribe
					selector={(state) =>
						[
							state.values.artwork,
							state.values.lighting,
						] as const
					}
				>
					{([artwork, lighting]) => (
						<div
							className="grid min-h-0 min-w-0 place-items-center"
							data-ui="StudioArtworkPreviews"
						>
							<ArtworkTilePreview
								className="aspect-square size-[min(72cqh,90cqw)] rounded-2xl border-2 border-accent"
								materialUids={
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
								lighting={lighting}
							/>
						</div>
					)}
				</form.Subscribe>
			</div>
		</section>
	);
};
