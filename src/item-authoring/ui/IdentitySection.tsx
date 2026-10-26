import { Markdown } from "~/ui/ui/Markdown";
import { ItemInterfaceField } from "~/item-authoring/ui/ItemInterfaceField";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";

import { useIdentitySectionFocus } from "~/item-authoring/ui/useIdentitySectionFocus";

export const IdentitySection = () => {
	const { form } = useFormSession();

	const rootRef = useIdentitySectionFocus();
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ItemIdentitySection"
			ref={rootRef}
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
						<ItemInterfaceField />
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
														"Lets already accepted work finish before the item ends. Then one eligible termination line can run as a Job. If its output has nowhere to go, the completed Job waits for space.\n"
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
														"Cancels earlier jobs and queued work when the item runs out of lifetime or units. One eligible termination line can still run as a Job. Its completed output and the item removal settle together.\n"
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
