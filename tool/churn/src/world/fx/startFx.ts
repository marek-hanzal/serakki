import assert from "node:assert/strict";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { exerciseNavigationFx } from "../../coverage/fx/exerciseNavigationFx";
import type { Session } from "../../session/type/Session";
import { Uids } from "../constant/Uids";

/** Mounts the authored starting world and checks its two independent native read paths. */
export const startFx = (session: Session, warehouses: number) =>
	Effect.gen(function* () {
		session.startFn();
		const initial = session.observeFn();
		assert.equal(initial.state.spaces.length, warehouses + 10);
		assert.equal(initial.state.items.length, 2);
		assert.ok(initial.state.items.some(({ itemUid }) => itemUid === Uids.plug));
		assert.equal(initial.state.currentPlaylistUid, Uids.shipmentPlaylist);
		const inspection = session.readFn({
			op: "state.inspect",
			payload: {
				focus: {
					kind: "world",
				},
			},
		});
		assert.ok(inspection.op === "state.inspect");
		assert.deepEqual(inspection.value.value, {
			kind: "world",
			value: initial.state,
		});
		const context = session.view.contextFn();
		assert.throws(session.startFn, {
			message: JSON.stringify([
				EngineErrorCode.RuntimeNotEmptyError,
				[
					Skb3.FailureField.itemCount,
					initial.state.items.length,
				],
			]),
		});
		assert.deepEqual(session.view.contextFn(), context);
		assert.deepEqual(session.observeFn(false), initial);
		const navigation = yield* exerciseNavigationFx(session, initial);
		return {
			checkpoint: initial,
			...navigation,
		};
	});
