import { StudioProjectSizeMax } from "~/project-authoring/constant/StudioProjectSizeMax";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { Mx } from "~/translation/ui/Mx";

export const ProjectGeneralSection = () => {
	const { form } = useProjectFormSession();
	const translator = useTranslator();
	return (
		<>
			<StudioFormCard>
				<form.AppField name="title">
					{(field) => <field.TextField label={translator.textFn("Title")} />}
				</form.AppField>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="runtime">
						{(field) => (
							<field.ChoiceField
								label={translator.textFn("Project runtime")}
								description={<Mx label="Project runtime help" />}
								options={GameRuntimeEnumSchema.options.map((value) => ({
									value,
									label: value,
								}))}
							/>
						)}
					</form.AppField>
					<div className="grid grid-cols-2 gap-4">
						<form.AppField name="board.width">
							{(field) => (
								<field.NumberField
									label={translator.textFn("Default board width")}
									min={1}
									max={StudioProjectSizeMax}
								/>
							)}
						</form.AppField>
						<form.AppField name="board.height">
							{(field) => (
								<field.NumberField
									label={translator.textFn("Default board height")}
									min={1}
									max={StudioProjectSizeMax}
								/>
							)}
						</form.AppField>
					</div>
				</div>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="icon">
						{(field) => (
							<field.ResourceField
								label={translator.textFn("Preview icon")}
								emptyLabel={translator.textFn("No artwork matches this search.")}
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
