import { ItemCountersControl } from "~studio/item-authoring/ui/ItemCountersControl";
import { ItemInterfaceField } from "~studio/item-authoring/ui/ItemInterfaceField";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTextAreaControl } from "~studio/studio-control/ui/StudioTextAreaControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

export const IdentitySection = () => {
	const {
		value,
		editFn,
		validationIssues,
		selection: { counterUid },
	} = useFormSession();

	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ItemIdentitySection"
		>
			<div className="grid min-w-0 gap-4">
				<div className="grid min-w-0 items-start gap-3">
					<StudioTextControl
						autoComplete="off"
						label="Title"
						name="title"
						value={value.title}
						error={readStudioFormValidationErrorFn(validationIssues, "title")}
						onChangeFn={(title) =>
							editFn({
								title,
							})
						}
					/>
				</div>
				<div className="grid min-w-0 content-start gap-4">
					<ItemInterfaceField />
				</div>
				<StudioTextAreaControl
					label="Keywords"
					name="keywords"
					required={false}
					resizable={false}
					rows={2}
					value={value.keywords}
					error={readStudioFormValidationErrorFn(validationIssues, "keywords")}
					onChangeFn={(keywords) =>
						editFn({
							keywords,
						})
					}
				/>
				<ItemCountersControl
					key={counterUid}
					counterUid={counterUid}
					initialOpen
				/>
				<StudioTextAreaControl
					label="Description"
					name="description"
					required={false}
					resizable={false}
					rows={6}
					value={value.description}
					error={readStudioFormValidationErrorFn(validationIssues, "description")}
					onChangeFn={(description) =>
						editFn({
							description,
						})
					}
				/>
			</div>
		</div>
	);
};
