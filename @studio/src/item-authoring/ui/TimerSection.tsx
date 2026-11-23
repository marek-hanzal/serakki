import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { IntervalCollectionControl } from "~studio/production-authoring/ui/IntervalCollectionControl";

export const TimerSection = () => {
	const { value, editFn, validationIssues } = useFormSession();
	return (
		<IntervalCollectionControl
			path={[
				"interval",
			]}
			value={value.interval}
			error={
				validationIssues.find(({ path }) => path.length === 1 && path[0] === "interval")
					?.message
			}
			onChangeFn={(interval) =>
				editFn({
					interval: interval.length ? interval : undefined,
				})
			}
		/>
	);
};
