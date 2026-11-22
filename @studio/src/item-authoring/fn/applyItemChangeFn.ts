// long-file: 289 lines; one Item change: the shared UID-addressed entry editor, its per-collection dispatch and the whole-field patch merge.
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemEditSchema } from "~studio/item-authoring/schema/ItemEditSchema";
import type { ItemEntryCollectionSchema } from "~studio/item-authoring/schema/ItemEntryCollectionSchema";
import type { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";

export namespace applyItemChangeFn {
	export interface Change {
		readonly patch?: ItemPatchSchema.Type;
		readonly edits?: readonly ItemEditSchema.Type[];
	}
	export type Result =
		| {
				readonly success: true;
				/** Unparsed: canonical parsing and authoring admission belong to the caller. */
				readonly candidate: Record<string, unknown>;
		  }
		| {
				readonly success: false;
				readonly message: string;
		  };
}

type EntryEdit<Value> =
	| {
			readonly operation: "create" | "replace";
			readonly value: Value;
	  }
	| {
			readonly operation: "delete";
			readonly uid: number;
	  }
	| {
			readonly operation: "order";
			readonly uids: readonly number[];
	  };
type EditResult<Value> =
	| {
			readonly success: true;
			readonly value: Value;
	  }
	| {
			readonly success: false;
			readonly message: string;
	  };

const readMissingFn = (at: ItemEntryCollectionSchema.Type, uid: number) =>
	({
		success: false,
		message: `Entry ${uid} does not exist in ${at}.`,
	}) as const;

/** Only the addressed entries move; identity and order checks never normalize peers. */
const editEntriesFn = <
	Value extends {
		readonly uid: number;
	},
>(
	at: ItemEntryCollectionSchema.Type,
	entries: readonly Value[],
	edit: EntryEdit<Value>,
): EditResult<Value[]> =>
	match(edit)
		.returnType<EditResult<Value[]>>()
		.with(
			{
				operation: "order",
			},
			({ uids }) => {
				const byUid = new Map(
					entries.map((entry) => [
						entry.uid,
						entry,
					]),
				);
				const ordered = uids.flatMap((uid) => {
					const entry = byUid.get(uid);
					return entry === undefined
						? []
						: [
								entry,
							];
				});
				return uids.length === entries.length &&
					new Set(uids).size === entries.length &&
					ordered.length === entries.length
					? {
							success: true,
							value: ordered,
						}
					: {
							success: false,
							message: `uids must list every current ${at} UID exactly once: [${entries.map(({ uid }) => uid).join(", ")}].`,
						};
			},
		)
		.with(
			{
				operation: "create",
			},
			({ value }) =>
				entries.some(({ uid }) => uid === value.uid)
					? {
							success: false,
							message: `Entry ${value.uid} already exists in ${at}; choose an unused UID or replace it.`,
						}
					: {
							success: true,
							value: [
								...entries,
								value,
							],
						},
		)
		.with(
			{
				operation: "replace",
			},
			({ value }) =>
				entries.some(({ uid }) => uid === value.uid)
					? {
							success: true,
							value: entries.map((entry) =>
								entry.uid === value.uid ? value : entry,
							),
						}
					: readMissingFn(at, value.uid),
		)
		.with(
			{
				operation: "delete",
			},
			({ uid }) =>
				entries.some((entry) => entry.uid === uid)
					? {
							success: true,
							value: entries.filter((entry) => entry.uid !== uid),
						}
					: readMissingFn(at, uid),
		)
		.exhaustive();

const applyItemEditFn = (
	item: ItemSchema.Type,
	edit: ItemEditSchema.Type,
): EditResult<ItemSchema.Type> => {
	const updateFn = <
		Value extends {
			readonly uid: number;
		},
	>(
		entries: readonly Value[],
		entryEdit: EntryEdit<Value>,
		replaceFn: (entries: Value[]) => ItemSchema.Type,
	): EditResult<ItemSchema.Type> => {
		const result = editEntriesFn(edit.at, entries, entryEdit);
		return result.success
			? {
					success: true,
					value: replaceFn(result.value),
				}
			: result;
	};
	return match(edit)
		.returnType<EditResult<ItemSchema.Type>>()
		.with(
			{
				at: "counters",
			},
			(edit) =>
				updateFn(item.counters ?? [], edit, (counters) => ({
					...item,
					counters,
				})),
		)
		.with(
			{
				at: "conditions",
			},
			(edit) =>
				updateFn(item.conditions, edit, (conditions) => ({
					...item,
					conditions,
				})),
		)
		.with(
			{
				at: "interactions",
			},
			(edit) =>
				updateFn(item.interactions ?? [], edit, ([first, ...rest]) => {
					const { interactions: _removed, ...remaining } = item;
					return first === undefined
						? remaining
						: {
								...item,
								interactions: [
									first,
									...rest,
								],
							};
				}),
		)
		.with(
			{
				at: "interval",
			},
			(edit) =>
				updateFn(item.interval ?? [], edit, ([first, ...rest]) => {
					const { interval: _removed, ...remaining } = item;
					return first === undefined
						? remaining
						: {
								...item,
								interval: [
									first,
									...rest,
								],
							};
				}),
		)
		.with(
			{
				at: "production.lines",
			},
			(edit) => {
				const production = item.production;
				return production === undefined
					? {
							success: false,
							message:
								"Production is absent; set patch.production with its Lines instead.",
						}
					: updateFn(production.lines, edit, (lines) => ({
							...item,
							production: {
								...production,
								lines,
							},
						}));
			},
		)
		.exhaustive();
};

const readEditAddressFn = (edit: ItemEditSchema.Type, index: number) =>
	`edits[${index}] (${edit.operation} ${edit.at}${match(edit)
		.with(
			{
				operation: "order",
			},
			() => "",
		)
		.with(
			{
				operation: "delete",
			},
			({ uid }) => ` ${uid}`,
		)
		.otherwise(({ value }) => ` ${value.uid}`)})`;

/** Edits address entries of the current Item by UID; the patch then replaces whole fields, which input admission keeps disjoint from the edits. */
export const applyItemChangeFn = (
	item: ItemSchema.Type,
	{ patch, edits = [] }: applyItemChangeFn.Change,
): applyItemChangeFn.Result => {
	let current = item;
	for (const [index, edit] of edits.entries()) {
		const result = applyItemEditFn(current, edit);
		if (!result.success)
			return {
				success: false,
				message: `${readEditAddressFn(edit, index)}: ${result.message}`,
			};
		current = result.value;
	}
	const candidate: Record<string, unknown> = {
		...current,
	};
	for (const [field, value] of Object.entries(patch ?? {})) {
		if (value === null) delete candidate[field];
		else candidate[field] = value;
	}
	return {
		success: true,
		candidate,
	};
};
