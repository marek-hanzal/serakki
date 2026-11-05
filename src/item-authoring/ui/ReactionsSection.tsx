import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { ReactionCollectionControl } from "~/reaction/ui/ReactionCollectionControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

/** Reactions share the Item draft and its submitted validation feedback. */
export const ReactionsSection = () => {
	const { form } = useFormSession();
	return (
		<form.AppField name="reactions">
			{(field) => (
				<ReactionCollectionControl
					value={field.state.value}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					onChangeFn={field.handleChange}
				/>
			)}
		</form.AppField>
	);
};
