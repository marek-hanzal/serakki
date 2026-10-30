import { Markdown } from "~/ui/ui/Markdown";
import { ItemInterfaceField } from "~/item-authoring/ui/ItemInterfaceField";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";

export const IdentitySection = () => {
	const { form } = useFormSession();

	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ItemIdentitySection"
		>
			<StudioFormSectionDivider title="Item details" />
			<div className="grid grid-cols-2 items-stretch gap-4">
				<div className="grid content-start gap-4">
					<div className="grid min-w-0 items-start gap-3">
						<form.AppField name="title">
							{(field) => (
								<StudioTextControl
									autoComplete="off"
									label="Title"
									name={field.name}
									value={field.state.value}
									error={readStudioFieldErrorFn(field.state.meta.errors)}
									onBlurFn={field.handleBlur}
									onChangeFn={field.handleChange}
								/>
							)}
						</form.AppField>
					</div>
					<div className="flex items-start justify-between gap-4">
						<div className="grid content-start gap-4">
							<ItemInterfaceField />
							<form.AppField name="progress">
								{(field) => (
									<field.ChoiceField
										label="Board progress"
										description="Show or hide this Item's progress on the Board."
										options={[
											{
												label: "Default",
												value: "default",
											},
											{
												label: "Hidden",
												value: "hidden",
											},
										]}
									/>
								)}
							</form.AppField>
						</div>
						<form.AppField name="terminationMode">
							{(field) => (
								<StudioChoiceControl
									label="Termination mode"
									value={field.state.value ?? "loose-kill"}
									options={[
										{
											value: "loose-kill",
											label: "Wait for output",
											description: (
												<Markdown>
													{
														"When Lifetime or Units run out, let the Item finish the work it has already accepted. It can then run one of the jobs you added for that ending. If there is no room for the result, it waits until space is available."
													}
												</Markdown>
											),
										},
										{
											value: "kill-switch",
											label: "Stop immediately",
											description: (
												<Markdown>
													{
														"When Lifetime or Units run out, cancel the Item's current and queued jobs. It can still run one of the jobs you added for that ending before it disappears."
													}
												</Markdown>
											),
										},
									]}
									onChangeFn={field.handleChange}
								/>
							)}
						</form.AppField>
					</div>
					<form.AppField name="music">
						{(field) => (
							<StudioMusicSelection
								resourceUid={field.state.value}
								onChangeFn={field.handleChange}
								error={readStudioFieldErrorFn(field.state.meta.errors)}
							/>
						)}
					</form.AppField>
					<form.AppField name="keywords">
						{(field) => (
							<field.TextAreaField
								label="Keywords"
								optional
								resizable={false}
								rows={2}
							/>
						)}
					</form.AppField>
				</div>
				<form.AppField name="description">
					{(field) => (
						<field.TextAreaField
							fill
							label="Description"
							optional
						/>
					)}
				</form.AppField>
			</div>
		</div>
	);
};
