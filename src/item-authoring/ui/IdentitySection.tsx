import { ItemCountersControl } from "~/item-authoring/ui/ItemCountersControl";
import { ItemInterfaceField } from "~/item-authoring/ui/ItemInterfaceField";
import { ChartNoAxesColumnIncreasing, EyeOff } from "lucide-react";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioMusicSelection } from "~/music-authoring/ui/StudioMusicSelection";

export const IdentitySection = () => {
	const { form, counterUid } = useFormSession();

	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ItemIdentitySection"
		>
			<div className="grid min-w-0 gap-4">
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
				<div className="grid min-w-0 content-start gap-4">
					<ItemInterfaceField />
					<form.AppField name="progress">
						{(field) => (
							<field.ChoiceField
								label="Board progress"
								description="Show or hide this Item's progress on the Board."
								options={[
									{
										label: "Default",
										icon: ChartNoAxesColumnIncreasing,
										value: "default",
										description:
											"Show current Production or Lifetime progress on the Board.",
									},
									{
										label: "Hidden",
										icon: EyeOff,
										value: "hidden",
										description:
											"Hide the Board progress indicator. Work and timers continue normally.",
									},
								]}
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
				<ItemCountersControl
					key={counterUid}
					counterUid={counterUid}
					initialOpen
				/>
				<form.AppField name="description">
					{(field) => (
						<field.TextAreaField
							label="Description"
							optional
							resizable={false}
							rows={6}
						/>
					)}
				</form.AppField>
			</div>
		</div>
	);
};
