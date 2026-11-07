import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match, P } from "ts-pattern";

export namespace readItemLineUseUidFn {
	export type Props =
		| {
				readonly type: "production";
				readonly uid: IdSchema.Type;
				readonly lineUid?: never;
		  }
		| {
				readonly type: "reaction" | "interval";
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
					type: P.union("reaction", "interval"),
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
