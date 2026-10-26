import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";

export const ProjectGeneralSection = () => {
	const { form } = useProjectFormSession();
	return (
		<>
			<StudioFormCard>
				<form.AppField name="title">
					{(field) => <field.TextField label="Title" />}
				</form.AppField>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="board.width">
						{(field) => (
							<field.NumberField
								label="Default board width"
								min={1}
								max={SizeSchema.shape.width.maxValue ?? undefined}
							/>
						)}
					</form.AppField>
					<form.AppField name="board.height">
						{(field) => (
							<field.NumberField
								label="Default board height"
								min={1}
								max={SizeSchema.shape.height.maxValue ?? undefined}
							/>
						)}
					</form.AppField>
				</div>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="icon">
						{(field) => (
							<field.ResourceField
								label="Preview icon"
								emptyLabel="No artwork matches this search."
								optional={true}
								resourceType="artwork"
							/>
						)}
					</form.AppField>
				</div>
			</StudioFormCard>
		</>
	);
};
