import { match } from "ts-pattern";

export namespace editStudioCollectionFn {
	export type Edit<Value> =
		| {
				readonly type: "move";
				readonly from: number;
				readonly to: number;
		  }
		| {
				readonly type: "append";
				readonly value: Value;
		  }
		| {
				readonly type: "duplicate";
				readonly index: number;
				readonly copyFn: (value: Value) => Value;
		  }
		| {
				readonly type: "replace";
				readonly index: number;
				readonly value: Value;
		  }
		| {
				readonly type: "remove";
				readonly index: number;
		  };
}

const isCollectionIndexFn = (index: number, length: number): boolean =>
	Number.isInteger(index) && index >= 0 && index < length;

/**
 * Edits one indexed draft collection without mutating its entries. Missing indices
 * leave the collection unchanged; the owner supplies duplication/identity policy.
 * Empty results remain valid drafts, not proof of a non-empty saved contract.
 */
export const editStudioCollectionFn = <Value>(
	values: readonly Value[],
	edit: editStudioCollectionFn.Edit<NoInfer<Value>>,
): Value[] =>
	match(edit)
		.returnType<Value[]>()
		.with(
			{
				type: "move",
			},
			({ from, to }) => {
				const next = [
					...values,
				];
				if (
					!isCollectionIndexFn(from, values.length) ||
					!isCollectionIndexFn(to, values.length)
				)
					return next;
				const [entry] = next.splice(from, 1);
				next.splice(to, 0, entry);
				return next;
			},
		)
		.with(
			{
				type: "append",
			},
			({ value }) => [
				...values,
				value,
			],
		)
		.with(
			{
				type: "duplicate",
			},
			({ index: selectedIndex, copyFn }) =>
				values.flatMap((value, index) =>
					index === selectedIndex
						? [
								value,
								copyFn(value),
							]
						: [
								value,
							],
				),
		)
		.with(
			{
				type: "replace",
			},
			({ index: selectedIndex, value: next }) =>
				values.map((value, index) => (index === selectedIndex ? next : value)),
		)
		.with(
			{
				type: "remove",
			},
			({ index: selectedIndex }) => values.filter((_value, index) => index !== selectedIndex),
		)
		.exhaustive();
