import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { Gauge } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { CounterFields } from "~/counter/ui/CounterFields";
import { readReferencedCounterUidsFn } from "~/item-authoring/fn/readReferencedCounterUidsFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Each open panel owns its selection; all of them edit the Item's single Counter registry. */
export const ItemCountersControl = ({
	counterUid,
	onSelectCounterFn,
	initialOpen = false,
}: {
	readonly counterUid?: string;
	readonly onSelectCounterFn?: (uid: string) => void;
	readonly initialOpen?: boolean;
}) => {
	const { form, project } = useFormSession();
	const draft = useStore(form.store, ({ values }) => values);
	const values = draft.counters;
	const referenced = useMemo(
		() => readReferencedCounterUidsFn(project.config, draft),
		[
			project.config,
			draft,
		],
	);
	const issues = useFormValidationIssues(values);
	const invalidFocus = useFormValidationFocus(values);
	const focusRequest = onSelectCounterFn === undefined ? invalidFocus : undefined;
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
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	const editFn = (edit: editStudioCollectionFn.Edit<CounterSchema.Type>) =>
		form.setFieldValue("counters", (current) => editStudioCollectionFn(current, edit));
	return (
		<StudioCollectionSelector
			dataUi="StudioItemCountersCollection"
			label="Counters"
			count={values.length}
			panel={{
				title: "Counters",
				entryTitle: "Counter",
				openLabel:
					onSelectCounterFn === undefined
						? "View counters"
						: referencedCounter?.title || "Choose a Counter",
				openAction:
					onSelectCounterFn === undefined
						? "open item counters"
						: "open counter selection",
				createLabel: "Create counter",
				icon: Gauge,
				initialOpen: initialOpen && referencedCounter !== undefined,
			}}
			selectedIndex={Math.max(0, selectedIndex)}
			focusRequest={focusRequest}
			onSelectedIndexChangeFn={(index) =>
				setEditorUidFn(form.state.values.counters[index]?.uid)
			}
			onEntrySelectFn={(index) => onSelectCounterFn?.(values[index].uid)}
			error={issues.find(({ path }) => path.length === 0)?.message}
			itemKeyFn={(index) => values[index].uid}
			itemLabelFn={(index) => values[index].title || `Counter ${index + 1}`}
			itemSearchTermsFn={(index) => [
				values[index].uid,
			]}
			onAddFn={() => {
				const uid = freshUidFn();
				editFn({
					type: "append",
					value: {
						uid,
						title: "",
						initial: Number.NaN,
					},
				});
				onSelectCounterFn?.(uid);
			}}
			onDuplicateFn={(index) => {
				const uid = freshUidFn();
				editFn({
					type: "duplicate",
					index,
					copyFn: (value) => ({
						...structuredClone(value),
						uid,
					}),
				});
			}}
			onMoveFn={(from, to) =>
				editFn({
					type: "move",
					from,
					to,
				})
			}
			removeDisabledFn={(index) => referenced.has(values[index].uid)}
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
								value.uid === replacement.uid ? replacement : value,
							),
						)
					}
				/>
			)}
		</StudioCollectionSelector>
	);
};
