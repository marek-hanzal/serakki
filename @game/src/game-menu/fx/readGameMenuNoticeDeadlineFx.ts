import { Clock, Effect } from "effect";

/** Each outcome expires five seconds after settlement, independently of its presentation. */
export const readGameMenuNoticeDeadlineFx = Clock.currentTimeMillis.pipe(
	Effect.map((now) => now + 5000),
);
