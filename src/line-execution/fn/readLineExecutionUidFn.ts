import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace readLineExecutionUidFn {
	export interface Props {
		readonly type: "production" | "interval" | "lifetime" | "units";
		readonly uid: IdSchema.Type;
	}
}

/** A source bucket separates reused recipes and preserves their exact input slots. */
export const readLineExecutionUidFn = ({ type, uid }: readLineExecutionUidFn.Props) =>
	JSON.stringify([
		type,
		uid,
	]);
