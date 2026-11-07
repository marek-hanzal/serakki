import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { IntervalCollectionControl } from "~/production-authoring/ui/IntervalCollectionControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";

export const TimerSection = () => {
	const { form } = useFormSession();
	return (
		<form.AppField name="interval">
			{(field) => (
				<IntervalCollectionControl
					value={field.state.value}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					onChangeFn={(value) => field.handleChange(value.length ? value : undefined)}
				/>
			)}
		</form.AppField>
	);
};
