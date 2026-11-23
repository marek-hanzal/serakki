import { ItemCountersControl } from "~studio/item-authoring/ui/ItemCountersControl";
import { ItemInterfaceField } from "~studio/item-authoring/ui/ItemInterfaceField";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";

import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

export const IdentitySection = () => {
	const {
		form,
		selection: { counterUid },
	} = useFormSession();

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
				</div>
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
