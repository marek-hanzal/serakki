import type { IdSchema } from "~/game-value/schema/IdSchema";
export namespace readItemLineUseUidFn {
	export interface Props {
		readonly type: "production";
		readonly uid: IdSchema.Type;
		readonly lineUid?: never;
	}
}
/** A Production recipe owns its stable execution bucket. */
export const readItemLineUseUidFn = ({ uid }: readItemLineUseUidFn.Props) =>
	JSON.stringify([
		"production",
		uid,
	]);
