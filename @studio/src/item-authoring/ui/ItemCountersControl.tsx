import { useLayoutEffect, useRef, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { Gauge } from "lucide-react";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { CounterFields } from "~studio/counter/ui/CounterFields";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

/** Initial equipment selects catalogue identities within the one Item draft. */
export const ItemCountersControl = ({
	counterUid,
	initialOpen = false,
}: {
	readonly counterUid?: number;
	readonly initialOpen?: boolean;
}) => {
	const { form, project } = useFormSession();
	const draft = useStore(form.store, ({ values }) => values);
	const values = draft.counters;
	const issues = useFormValidationIssues(values);
	const invalidFocus = useFormValidationFocus(values);
	const focusRequest = invalidFocus;
	const [editorUid, setEditorUidFn] = useState(counterUid ?? values[0]?.uid);
	const lastFocusAttempt = useRef<number | undefined>(undefined);
	useLayoutEffect(() => {
		if (focusRequest === undefined || lastFocusAttempt.current === focusRequest.attempt) return;
		lastFocusAttempt.current = focusRequest.attempt;
		setEditorUidFn(values[focusRequest.index]?.uid);
	}, [
		focusRequest,
		values,
	]);
	const selectedIndex = values.findIndex(({ uid }) => uid === editorUid);
	const referencedCounter = values.find(({ uid }) => uid === counterUid);
	const editFn = (edit: editStudioCollectionFn.Edit<InitialCounterSchema.Type>) =>
		form.setFieldValue("counters", (current) => editStudioCollectionFn(current, edit));
	return (
		<StudioCollectionSelector
			dataUi="StudioItemCountersCollection"
			label="Initial Counters"
			count={values.length}
			panel={{
				title: "Initial Counters",
				entryTitle: "Counter",
				openLabel: "View initial counters",
				openAction: "open item initial counters",
				createLabel: "Add initial Counter",
				icon: Gauge,
				initialOpen: initialOpen && referencedCounter !== undefined,
			}}
			selectedIndex={Math.max(0, selectedIndex)}
			focusRequest={focusRequest}
			onSelectedIndexChangeFn={(index) =>
				setEditorUidFn(form.state.values.counters[index]?.uid)
			}
			error={issues.find(({ path }) => path.length === 0)?.message}
			itemKeyFn={(index) => values[index].uid}
			itemLabelFn={(index) =>
				project.config.counters.find(({ uid }) => uid === values[index].uid)?.title ||
				`Counter ${index + 1}`
			}
			itemSearchTermsFn={(index) => [
				values[index].uid,
			]}
			addChoiceTitle="Add initial Counter"
			addOptions={project.config.counters
				.filter(({ uid }) => !values.some((counter) => counter.uid === uid))
				.map(({ uid, title }) => ({
					id: String(uid),
					label: title,
					description: "Set this Counter’s initial value and bounds for fresh instances.",
					icon: <Gauge className="size-5" />,
					onSelectFn: () => {
						editFn({
							type: "append",
							value: {
								uid,
								initial: Number.NaN,
							},
						});
						setEditorUidFn(uid);
					},
				}))}
			onMoveFn={(from, to) =>
				editFn({
					type: "move",
					from,
					to,
				})
			}
			onRemoveFn={(index) =>
				editFn({
					type: "remove",
					index,
				})
			}
		>
			{(index) => (
				<CounterFields
					value={values[index]}
					validationIssues={readStudioFormValidationIssuesFn(issues, [
						index,
					])}
					onChangeFn={(replacement) =>
						form.setFieldValue("counters", (current) =>
							current.map((value) =>
								value.uid === values[index].uid ? replacement : value,
							),
						)
					}
				/>
			)}
		</StudioCollectionSelector>
	);
};
