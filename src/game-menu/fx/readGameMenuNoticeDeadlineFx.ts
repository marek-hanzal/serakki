import { Clock, Effect } from "effect";

/** Each outcome expires four seconds after settlement, independently of its presentation. */
export const readGameMenuNoticeDeadlineFx = Clock.currentTimeMillis.pipe(
	Effect.map((now) => now + 4000),
);
