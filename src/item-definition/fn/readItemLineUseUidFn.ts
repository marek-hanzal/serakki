import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match } from "ts-pattern";

export namespace readItemLineUseUidFn {
	export type Props =
		| {
				readonly type: "production" | "interval" | "lifetime";
				readonly uid: IdSchema.Type;
				readonly lineUid?: never;
		  }
		| {
				readonly type: "reaction";
				readonly uid: IdSchema.Type;
				readonly lineUid: IdSchema.Type;
		  };
}

/** A source bucket separates reused recipes and preserves their exact input slots. */
export const readItemLineUseUidFn = (props: readItemLineUseUidFn.Props) =>
	JSON.stringify(
		match(props)
			.with(
				{
					type: "reaction",
				},
				({ type, uid, lineUid }) => [
					type,
					uid,
					lineUid,
				],
			)
			.otherwise(({ type, uid }) => [
				type,
				uid,
			]),
	);
