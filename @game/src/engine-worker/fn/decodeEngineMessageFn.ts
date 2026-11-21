// long-file: 1931 lines; SKB3 frame and compound decoders share one bounded cursor per docs/skb3.md.
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

const MAX_SHORT_HUNDREDTHS = 0x4000000000000; // 2^50
const MAX_U32 = 0xffffffff;
const utf8Decoder = new TextDecoder("utf-8", {
	fatal: true,
	ignoreBOM: true,
});

interface Reader {
	readonly bytes: Uint8Array;
	view: DataView | null;
	offset: number;
	invalid: boolean;
}

type ValueFrame =
	| {
			readonly kind: "array";
			readonly value: unknown[];
			remaining: number;
	  }
	| {
			readonly kind: "object";
			readonly value: Record<string, unknown>;
			remaining: number;
	  };

const availableFn = (reader: Reader, count: number): boolean => {
	if (reader.invalid || count > reader.bytes.byteLength - reader.offset) {
		reader.invalid = true;
		return false;
	}
	return true;
};

const byteFn = (reader: Reader): number => {
	if (reader.invalid || reader.offset >= reader.bytes.byteLength) {
		reader.invalid = true;
		return 0;
	}
	return reader.bytes[reader.offset++];
};

const boolFn = (reader: Reader): boolean => {
	const value = byteFn(reader);
	if (value > 1) {
		reader.invalid = true;
		return false;
	}
	return value === 1;
};

const flagsFn = (reader: Reader, mask: number): number => {
	const value = byteFn(reader);
	if ((value & ~mask) !== 0) {
		reader.invalid = true;
		return 0;
	}
	return value;
};

// Minimal canonical unsigned LEB128 bounded to JS safe integers (<= 2^53 - 1).
const varintFn = (reader: Reader): number => {
	const bytes = reader.bytes;
	let off = reader.offset;
	const len = bytes.byteLength;
	if (reader.invalid || off >= len) {
		reader.invalid = true;
		return 0;
	}
	const b0 = bytes[off++];
	if (b0 < 0x80) {
		reader.offset = off;
		return b0;
	}
	if (off >= len) {
		reader.invalid = true;
		return 0;
	}
	const b1 = bytes[off++];
	if (b1 < 0x80) {
		if (b1 === 0) {
			reader.invalid = true;
			return 0;
		}
		reader.offset = off;
		return (b0 & 0x7f) | (b1 << 7);
	}
	let result = (b0 & 0x7f) | ((b1 & 0x7f) << 7);
	let factor = 16384; // 2^14
	for (let shift = 14; shift <= 49; shift += 7) {
		if (off >= len) {
			reader.invalid = true;
			return 0;
		}
		const b = bytes[off++];
		if (b < 0x80) {
			if (b === 0 || (shift === 49 && b >= 0x10)) {
				reader.invalid = true;
				return 0;
			}
			reader.offset = off;
			return result + b * factor;
		}
		if (shift === 49) {
			// Exceeds 2^53 - 1 (safe integer ceiling for all SKB3 varint fields).
			reader.invalid = true;
			return 0;
		}
		result += (b & 0x7f) * factor;
		factor *= 128;
	}
	reader.invalid = true;
	return 0;
};

const safeIntFn = (reader: Reader, positive: boolean): number => {
	const value = varintFn(reader);
	if (positive && value === 0) {
		reader.invalid = true;
		return 0;
	}
	return value;
};

const uidFn = (reader: Reader): number => {
	const value = varintFn(reader);
	if (value === 0 || value > MAX_U32) {
		reader.invalid = true;
		return 0;
	}
	return value;
};

const countFn = (reader: Reader, minElementBytes: number): number => {
	const count = varintFn(reader);
	if (count > (reader.bytes.byteLength - reader.offset) / minElementBytes) {
		reader.invalid = true;
		return 0;
	}
	return count;
};

const f64LongFn = (reader: Reader): number => {
	if (!availableFn(reader, 8)) return 0;
	const bytes = reader.bytes;
	if (reader.view === null) {
		reader.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	}
	const value = reader.view.getFloat64(reader.offset, true);
	reader.offset += 8;
	if (!Number.isFinite(value) || Object.is(value, -0)) {
		reader.invalid = true;
		return 0;
	}
	const units = Math.round(value * 100);
	if (Math.abs(units) <= MAX_SHORT_HUNDREDTHS && units / 100 === value) {
		reader.invalid = true;
		return 0;
	}
	return value;
};

const f64SlowTagFn = (reader: Reader): number => {
	const tag = varintFn(reader);
	if (reader.invalid) return 0;
	if (tag < 0x80000000) {
		if ((tag & 1) !== 0) {
			reader.invalid = true;
			return 0;
		}
		const zz = tag >>> 1;
		return ((zz >>> 1) ^ -(zz & 1)) / 100;
	}
	if (tag % 2 !== 0) {
		reader.invalid = true;
		return 0;
	}
	const zz = tag / 2;
	const units = zz % 2 === 0 ? zz / 2 : -((zz + 1) / 2);
	if (Math.abs(units) > MAX_SHORT_HUNDREDTHS) {
		reader.invalid = true;
		return 0;
	}
	return units === 0 ? 0 : units / 100;
};

const f64Fn = (reader: Reader): number => {
	const bytes = reader.bytes;
	const off = reader.offset;
	const len = bytes.byteLength;
	if (reader.invalid || off >= len) {
		reader.invalid = true;
		return 0;
	}
	const b0 = bytes[off];
	if (b0 < 0x80) {
		if ((b0 & 1) === 0) {
			reader.offset = off + 1;
			const zz = b0 >>> 1;
			const units = (zz >>> 1) ^ -(zz & 1);
			return units === 0 ? 0 : units / 100;
		}
		if (b0 === 1) {
			reader.offset = off + 1;
			return f64LongFn(reader);
		}
		reader.invalid = true;
		return 0;
	}
	if (off + 1 < len) {
		const b1 = bytes[off + 1];
		if (b1 < 0x80) {
			if (b1 === 0 || (b0 & 1) !== 0) {
				reader.invalid = true;
				return 0;
			}
			reader.offset = off + 2;
			const zz = ((b0 & 0x7f) | (b1 << 7)) >>> 1;
			return ((zz >>> 1) ^ -(zz & 1)) / 100;
		}
	}
	return f64SlowTagFn(reader);
};

const textFn = (reader: Reader): string => {
	const size = varintFn(reader);
	if (!availableFn(reader, size)) return "";
	const at = reader.offset;
	reader.offset += size;
	try {
		return utf8Decoder.decode(reader.bytes.subarray(at, reader.offset));
	} catch {
		reader.invalid = true;
		return "";
	}
};

const locationFn = (reader: Reader) => ({
	space: safeIntFn(reader, true),
	position: {
		x: safeIntFn(reader, false),
		y: safeIntFn(reader, false),
	},
});

const zigzagFn = (reader: Reader): number => {
	/* The sign stays in the first byte. The remaining magnitude must fit a JS safe integer. */
	const first = byteFn(reader);
	const negative = (first & 1) !== 0;
	let magnitude = (first & 0x7f) >>> 1;
	if (first >= 0x80) {
		const tail = varintFn(reader);
		magnitude += tail * 64;
		if (tail === 0 || magnitude > Number.MAX_SAFE_INTEGER - (negative ? 1 : 0)) {
			reader.invalid = true;
			return 0;
		}
	}
	return negative ? -magnitude - 1 : magnitude;
};

const counterFn = (reader: Reader) => {
	switch (byteFn(reader)) {
		case 0:
			return {
				value: zigzagFn(reader),
			};
		case 1:
			return {
				value: zigzagFn(reader),
				min: zigzagFn(reader),
			};
		case 2:
			return {
				value: zigzagFn(reader),
				max: zigzagFn(reader),
			};
		case 3:
			return {
				value: zigzagFn(reader),
				min: zigzagFn(reader),
				max: zigzagFn(reader),
			};
		default:
			reader.invalid = true;
			return {
				value: 0,
			};
	}
};

const stateItemFn = (reader: Reader) => {
	const id = safeIntFn(reader, true);
	const revision = safeIntFn(reader, true);
	const flags = flagsFn(reader, 7);
	const itemHoldId = (flags & 1) !== 0 ? safeIntFn(reader, true) : undefined;
	const itemUid = uidFn(reader);
	const location = locationFn(reader);
	let counters: Record<string, unknown> | undefined;
	if ((flags & 2) !== 0) {
		counters = {};
		const count = countFn(reader, 3);
		for (let i = 0; i < count && !reader.invalid; i++) {
			counters[`${uidFn(reader)}`] = counterFn(reader);
		}
	}
	let schedule: Record<string, unknown> | undefined;
	if ((flags & 4) !== 0) {
		schedule = {};
		const count = countFn(reader, 2);
		for (let i = 0; i < count && !reader.invalid; i++) {
			schedule[`${uidFn(reader)}`] = {
				remainingMs: safeIntFn(reader, false),
			};
		}
	}
	if (itemHoldId === undefined) {
		if (counters !== undefined) {
			return schedule !== undefined
				? { id, revision, itemUid, location, counters, schedule }
				: { id, revision, itemUid, location, counters };
		}
		return schedule !== undefined
			? { id, revision, itemUid, location, schedule }
			: { id, revision, itemUid, location };
	}
	const item: Record<string, unknown> = { id, revision, itemHoldId, itemUid, location };
	if (counters !== undefined) item.counters = counters;
	if (schedule !== undefined) item.schedule = schedule;
	return item;
};

const jobStateFn = (reader: Reader) => ({
	id: safeIntFn(reader, true),
	ownerItemId: safeIntFn(reader, true),
	productionUid: uidFn(reader),
	durationMs: safeIntFn(reader, false),
	remainingMs: safeIntFn(reader, false),
});

const atmosphereTransitionFn = (reader: Reader) => ({
	fromAtmosphereUid: uidFn(reader),
	durationMs: safeIntFn(reader, false),
	elapsedMs: safeIntFn(reader, false),
});

const worldStateFn = (reader: Reader) => {
	const flags = flagsFn(reader, 0x3f);
	const state: Record<string, unknown> = {
		timeOfDayMs: safeIntFn(reader, false),
		entrySeen: (flags & 1) !== 0,
		cheats: {
			everEnabled: (flags & 2) !== 0,
			speedUpGameplay: (flags & 4) !== 0,
		},
		currentSpace: safeIntFn(reader, false),
	};
	if ((flags & 8) !== 0) state.previousSpace = safeIntFn(reader, true);
	if ((flags & 16) !== 0) state.currentPlaylistUid = uidFn(reader);

	const spaceCount = countFn(reader, 4);
	const spaces: unknown[] = new Array(spaceCount);
	for (let i = 0; i < spaceCount && !reader.invalid; i++) {
		spaces[i] = {
			id: safeIntFn(reader, true),
			ownerId: safeIntFn(reader, false),
			creatingDef: uidFn(reader),
			activeDef: uidFn(reader),
		};
	}
	state.spaces = spaces;

	const itemCount = countFn(reader, 7);
	const items: unknown[] = new Array(itemCount);
	for (let i = 0; i < itemCount && !reader.invalid; i++) {
		items[i] = stateItemFn(reader);
	}
	state.items = items;

	const jobCount = countFn(reader, 5);
	const jobs: unknown[] = new Array(jobCount);
	for (let i = 0; i < jobCount && !reader.invalid; i++) {
		jobs[i] = jobStateFn(reader);
	}
	state.jobs = jobs;

	if ((flags & 32) !== 0) {
		const atmoCount = countFn(reader, 3);
		const atmo: Record<string, unknown> = {};
		for (let i = 0; i < atmoCount && !reader.invalid; i++) {
			const spaceId = safeIntFn(reader, true);
			const atmosphereUid = uidFn(reader);
			const hasTransition = boolFn(reader);
			const entry: Record<string, unknown> = {
				atmosphereUid,
			};
			if (hasTransition) entry.transition = atmosphereTransitionFn(reader);
			atmo[`${spaceId}`] = entry;
		}
		state.atmosphereBySpace = atmo;
	}
	return state;
};

const randomWordsFn = (reader: Reader): GameRandomStateSchema.Type => {
	const words: GameRandomStateSchema.Type = [
		safeIntFn(reader, false),
		safeIntFn(reader, false),
		safeIntFn(reader, false),
		safeIntFn(reader, false),
	];
	for (let i = 0; i < 4; i++) {
		if (words[i] > MAX_U32) reader.invalid = true;
	}
	return words;
};

const checkpointFn = (reader: Reader) => {
	const sequence = safeIntFn(reader, false);
	const identityCursor = safeIntFn(reader, false);
	const random = randomWordsFn(reader);
	const state = worldStateFn(reader);
	return {
		sequence,
		identityCursor,
		random,
		state,
	};
};

const scheduleReasons = ["unexpected-state", "missing-state", "invalid-phase"] as const;

const worldIssueFn = (reader: Reader): unknown => {
	switch (byteFn(reader)) {
		case 0:
			return {
				type: "item:counter",
				itemId: safeIntFn(reader, true),
				counterUid: uidFn(reader),
				reason: boolFn(reader) ? "invalid" : "unexpected",
			};
		case 1: {
			const itemId = safeIntFn(reader, true);
			const reasonCode = byteFn(reader);
			const reason = scheduleReasons[reasonCode];
			if (reason === undefined) {
				reader.invalid = true;
				return null;
			}
			return {
				type: "item:schedule",
				itemId,
				reason,
			};
		}
		case 2:
			return {
				type: "atmosphere:state",
				space: safeIntFn(reader, true),
			};
		case 3:
			return {
				type: "music:playlist-missing",
				playlistUid: uidFn(reader),
			};
		case 4:
			return {
				type: "job:owner-missing",
				jobId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
			};
		case 5:
			return {
				type: "job:line-missing",
				jobId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
				productionUid: uidFn(reader),
			};
		case 6: {
			const jobId = safeIntFn(reader, true);
			const durationMs = safeIntFn(reader, false);
			const remainingMs = safeIntFn(reader, false);
			const reasonCode = byteFn(reader);
			if (reasonCode > 1) {
				reader.invalid = true;
				return null;
			}
			return {
				type: "job:time-invalid",
				jobId,
				durationMs,
				remainingMs,
				reason: reasonCode === 0 ? "invalid-duration" : "remaining-exceeds-duration",
			};
		}
		case 7:
			return {
				type: "location:unavailable",
				itemId: safeIntFn(reader, true),
				location: locationFn(reader),
			};
		case 8: {
			const count = countFn(reader, 1);
			const itemIds: number[] = new Array(count);
			for (let i = 0; i < count && !reader.invalid; i++) itemIds[i] = safeIntFn(reader, true);
			return {
				type: "location:occupied",
				itemIds,
				location: locationFn(reader),
			};
		}
		default:
			reader.invalid = true;
			return null;
	}
};

const failureFn = (reader: Reader): unknown => {
	switch (byteFn(reader)) {
		case 0:
			return {
				code: safeIntFn(reader, false),
			};
		case 1: {
			const code = safeIntFn(reader, false);
			const count = countFn(reader, 2);
			const out: unknown[] = new Array(1 + count);
			out[0] = code;
			for (let i = 0; i < count && !reader.invalid; i++) {
				const field = byteFn(reader);
				if (field >= 1 && field <= 17) {
					out[i + 1] = [field, safeIntFn(reader, false)];
				} else if (field === 18) {
					out[i + 1] = [18, textFn(reader)];
				} else if (field === 19) {
					out[i + 1] = [19, [safeIntFn(reader, true)]];
				} else {
					reader.invalid = true;
				}
			}
			return out;
		}
		case 2: {
			const code = safeIntFn(reader, false);
			const interactionUid = uidFn(reader);
			const branchCode = byteFn(reader);
			if (branchCode > 1) {
				reader.invalid = true;
				return null;
			}
			const branch = branchCode === 0 ? "dragged" : "target";
			const detailKind = byteFn(reader);
			let detail: Record<string, unknown>;
			if (detailKind === 0) {
				detail = {
					reason: "subject-changed",
					itemId: safeIntFn(reader, true),
				};
			} else if (detailKind === 1) {
				const fl = flagsFn(reader, 0x1f);
				const cond: Record<string, unknown> = {
					active: (fl & 1) !== 0,
					hasHint: (fl & 2) !== 0,
				};
				if ((fl & 4) !== 0) cond.conditionUid = uidFn(reader);
				if ((fl & 8) !== 0) cond.ruleSetUid = uidFn(reader);
				if ((fl & 16) !== 0) cond.ruleIndex = safeIntFn(reader, false);
				detail = {
					reason: "availability-unmet",
					condition: cond,
				};
			} else {
				reader.invalid = true;
				return null;
			}
			return {
				code,
				interactionUid,
				branch,
				detail,
			};
		}
		case 3: {
			const code = safeIntFn(reader, false);
			const count = countFn(reader, 2);
			const issues: unknown[] = new Array(count);
			for (let i = 0; i < count && !reader.invalid; i++) issues[i] = worldIssueFn(reader);
			return {
				code,
				result: {
					issues,
				},
			};
		}
		default:
			reader.invalid = true;
			return null;
	}
};

const interactionEventBodyFn = (reader: Reader) => {
	const space = safeIntFn(reader, true);
	const sourceItemId = safeIntFn(reader, true);
	const sourceItemUid = uidFn(reader);
	const targetItemId = safeIntFn(reader, true);
	const targetItemUid = uidFn(reader);
	const interactionUid = uidFn(reader);
	const flags = flagsFn(reader, 7);
	const value: Record<string, unknown> = {
		type: "item:interacted",
		space,
		sourceItemId,
		sourceItemUid,
		targetItemId,
		targetItemUid,
		interactionUid,
		on: (flags & 1) !== 0 ? "receive" : "apply",
	};
	if ((flags & 2) !== 0) value.via = "move";
	if ((flags & 4) !== 0) value.targetLocation = locationFn(reader);
	return value;
};

const eventFn = (reader: Reader): unknown => {
	const tag = byteFn(reader);
	switch (tag) {
		case Skb3.EventTag.JobStarted:
			return {
				type: "job:started",
				space: safeIntFn(reader, true),
				jobId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				productionUid: uidFn(reader),
			};
		case Skb3.EventTag.JobCompleted:
			return {
				type: "job:completed",
				space: safeIntFn(reader, true),
				jobId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				productionUid: uidFn(reader),
			};
		case Skb3.EventTag.JobAborted: {
			const space = safeIntFn(reader, true);
			const jobId = safeIntFn(reader, true);
			const ownerItemId = safeIntFn(reader, true);
			const itemUid = uidFn(reader);
			const productionUid = uidFn(reader);
			const reasonCode = byteFn(reader);
			if (reasonCode > 1) {
				reader.invalid = true;
				return null;
			}
			return {
				type: "job:aborted",
				space,
				jobId,
				ownerItemId,
				itemUid,
				productionUid,
				reason: reasonCode === 0 ? "owner-removed" : "player-cancelled",
			};
		}
		case Skb3.EventTag.SpaceReset:
		case Skb3.EventTag.SpaceInit:
			return {
				type: tag === Skb3.EventTag.SpaceReset ? "space:reset" : "space:init",
				space: safeIntFn(reader, true),
				spaceUid: uidFn(reader),
			};
		case Skb3.EventTag.ItemMoved:
			return {
				type: "item:moved",
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				previousLocation: locationFn(reader),
				location: locationFn(reader),
			};
		case Skb3.EventTag.ItemPlaced:
			return {
				type: "item:placed",
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				previousLocation: locationFn(reader),
				location: locationFn(reader),
				originItemId: safeIntFn(reader, true),
			};
		case Skb3.EventTag.ItemSwapped:
			return {
				type: "item:swapped",
				sourceItemId: safeIntFn(reader, true),
				sourceItemUid: uidFn(reader),
				targetItemId: safeIntFn(reader, true),
				targetItemUid: uidFn(reader),
				sourceLocation: locationFn(reader),
				targetLocation: locationFn(reader),
			};
		case Skb3.EventTag.ItemInteracted:
			return interactionEventBodyFn(reader);
		case Skb3.EventTag.ItemDisappeared:
			return {
				type: "item:disappeared",
				space: safeIntFn(reader, true),
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				location: locationFn(reader),
			};
		case Skb3.EventTag.CounterChanged:
			return {
				type: "counter:changed",
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				counterUid: uidFn(reader),
				previous: counterFn(reader),
				state: counterFn(reader),
			};
		case Skb3.EventTag.ItemRemoved:
			return {
				type: "item:removed",
				snapshot: stateItemFn(reader),
			};
		case Skb3.EventTag.ItemSpawned:
			return {
				type: "item:spawned",
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				originItemId: safeIntFn(reader, true),
				location: locationFn(reader),
			};
		case Skb3.EventTag.ItemConsumed:
			return {
				type: "item:consumed",
				space: safeIntFn(reader, true),
				sourceItemId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				sourceLocation: locationFn(reader),
			};
		case Skb3.EventTag.CurrentSpaceChanged: {
			const value: Record<string, unknown> = {
				type: "current-space:changed",
				previousSpace: safeIntFn(reader, false),
				currentSpace: safeIntFn(reader, true),
			};
			if (boolFn(reader)) value.destroyedSpaceUid = uidFn(reader);
			return value;
		}
		default:
			reader.invalid = true;
			return null;
	}
};

const movedActorFn = (reader: Reader) => ({
	itemId: safeIntFn(reader, true),
	revision: safeIntFn(reader, true),
	previousLocation: locationFn(reader),
	location: locationFn(reader),
});

const interactedActorFn = (reader: Reader) => {
	const itemId = safeIntFn(reader, true);
	const previousRevision = safeIntFn(reader, true);
	const previousLocation = locationFn(reader);
	const hasCurrent = boolFn(reader);
	const current = hasCurrent
		? {
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				revision: safeIntFn(reader, true),
				location: locationFn(reader),
			}
		: null;
	return {
		itemId,
		previousRevision,
		previousLocation,
		current,
	};
};

const dropResultFn = (reader: Reader): unknown => {
	const kind = byteFn(reader);
	switch (kind) {
		case Skb3.DropKind.move:
			return {
				...movedActorFn(reader),
				kind,
			};
		case Skb3.DropKind.swap:
			return {
				kind,
				source: movedActorFn(reader),
				target: movedActorFn(reader),
			};
		case Skb3.DropKind.interaction: {
			const interactionUid = uidFn(reader);
			const onCode = byteFn(reader);
			if (onCode > 1) {
				reader.invalid = true;
				return null;
			}
			const source = interactedActorFn(reader);
			const targetActor = interactedActorFn(reader);
			const targetItemUid = uidFn(reader);
			return {
				kind,
				interactionUid,
				on: onCode === 0 ? "apply" : "receive",
				source,
				target: {
					...targetActor,
					itemUid: targetItemUid,
				},
			};
		}
		case Skb3.DropKind.ignored:
			return {
				kind,
				reason: "same-location",
				itemId: safeIntFn(reader, true),
				location: locationFn(reader),
			};
		case Skb3.DropKind.reject: {
			const reason = byteFn(reader);
			if (reason < 1 || reason > 5) {
				reader.invalid = true;
				return null;
			}
			const itemId = safeIntFn(reader, true);
			const out: Record<string, unknown> = {
				kind,
				reason,
				itemId,
			};
			if (boolFn(reader)) out.targetItemId = safeIntFn(reader, true);
			return out;
		}
		default:
			reader.invalid = true;
			return null;
	}
};

const commandResultFn = (reader: Reader, op: number): unknown => {
	switch (op) {
		case Skb3.Command["session.preferences"]:
		case Skb3.Command["cheat.setWorldTime"]:
		case Skb3.Command["game.start"]:
		case Skb3.Command["interaction.release"]:
		case Skb3.Command["studio.showSpace"]:
		case Skb3.Command["studio.resetSpace"]:
		case Skb3.Command["ui.interaction.cancel"]:
			return null;
		case Skb3.Command["game.acknowledgeEntry"]:
		case Skb3.Command["production.cancelJob"]:
		case Skb3.Command["ui.production.cancelJob"]:
		case Skb3.Command["ui.interaction.start"]:
			return boolFn(reader);
		case Skb3.Command["cheat.setSpeedUp"]:
			return {
				everEnabled: boolFn(reader),
				speedUpGameplay: boolFn(reader),
			};
		case Skb3.Command["cheat.spawnItem"]:
		case Skb3.Command["cheat.removeItem"]:
		case Skb3.Command["ui.cheat.removeItem"]:
			return stateItemFn(reader);
		case Skb3.Command["interaction.hold"]:
			return boolFn(reader)
				? {
						itemId: safeIntFn(reader, true),
						holdId: safeIntFn(reader, true),
					}
				: null;
		case Skb3.Command["studio.relocateItem"]:
			return {
				itemId: safeIntFn(reader, true),
				itemUid: uidFn(reader),
				previousLocation: locationFn(reader),
				location: locationFn(reader),
			};
		case Skb3.Command["production.start"]:
		case Skb3.Command["item.activate"]:
		case Skb3.Command["ui.production.start"]:
			return jobStateFn(reader);
		case Skb3.Command["simulation.advance"]:
			return safeIntFn(reader, false);
		case Skb3.Command["interaction.drop"]:
		case Skb3.Command["ui.interaction.execute"]:
			return dropResultFn(reader);
		case Skb3.Command["internal.applyReceive"]: {
			const result: Record<string, unknown> = {
				event: interactionEventBodyFn(reader),
				sourceBefore: stateItemFn(reader),
				targetBefore: stateItemFn(reader),
			};
			if (boolFn(reader)) result.sourceAfter = stateItemFn(reader);
			if (boolFn(reader)) result.targetAfter = stateItemFn(reader);
			return result;
		}
		case Skb3.Command["ui.item.activate"]: {
			const code = byteFn(reader);
			if (code < 1 || code > 3) {
				reader.invalid = true;
				return null;
			}
			return code;
		}
		default:
			reader.invalid = true;
			return null;
	}
};

const boardViewFn = (reader: Reader) => {
	const boardEpoch = safeIntFn(reader, false);
	const space = safeIntFn(reader, true);
	const spaceUid = uidFn(reader);
	let navigationNotice: Record<string, unknown> | null = null;
	if (boolFn(reader)) {
		const sequence = safeIntFn(reader, false);
		const destroyed = boolFn(reader);
		if (destroyed) {
			navigationNotice = {
				sequence,
				reason: "destroyed",
				destroyedSpaceUid: uidFn(reader),
				destinationSpaceUid: uidFn(reader),
				home: boolFn(reader),
			};
		} else {
			navigationNotice = {
				sequence,
				reason: "rebuilt",
				destinationSpaceUid: uidFn(reader),
			};
		}
	}
	const actorCount = countFn(reader, 6);
	const actors: unknown[] = new Array(actorCount);
	for (let i = 0; i < actorCount && !reader.invalid; i++) {
		const id = safeIntFn(reader, true);
		const itemUid = uidFn(reader);
		const x = safeIntFn(reader, false);
		const y = safeIntFn(reader, false);
		const materialUid = uidFn(reader);
		const fl = flagsFn(reader, 7);
		let remainingMs = 0;
		let durationMs = 0;
		if ((fl & 4) !== 0) {
			remainingMs = safeIntFn(reader, false);
			durationMs = safeIntFn(reader, true);
		}
		actors[i] = [
			id,
			itemUid,
			x,
			y,
			materialUid,
			(fl & 1) !== 0,
			(fl & 2) !== 0,
			remainingMs,
			durationMs,
		];
	}
	const atmosphereUid = boolFn(reader) ? uidFn(reader) : null;
	const environment: Record<string, unknown> = {
		atmosphereUid,
	};
	if (boolFn(reader)) environment.transition = atmosphereTransitionFn(reader);
	return {
		boardEpoch,
		space,
		spaceUid,
		navigationNotice,
		actors,
		environment,
	};
};

const conditionWitnessFn = (reader: Reader, withType: boolean) => {
	const conditionUid = uidFn(reader);
	const ruleIndex = safeIntFn(reader, false);
	const fl = flagsFn(reader, 3);
	const out: Record<string, unknown> = withType
		? {
				type: "availability-unmet",
				conditionUid,
				ruleIndex,
				hasHint: (fl & 1) !== 0,
			}
		: {
				conditionUid,
				ruleIndex,
				hasHint: (fl & 1) !== 0,
			};
	if ((fl & 2) !== 0) out.ruleSetUid = uidFn(reader);
	return out;
};

const workStatuses = ["idle", "paused", "running", "awaiting-outcome"] as const;

const detailLineFn = (reader: Reader) => {
	const productionUid = uidFn(reader);
	const fl = flagsFn(reader, 0x1f);
	const runtimeMs = safeIntFn(reader, false);
	const statusCode = byteFn(reader);
	const status = workStatuses[statusCode];
	if (status === undefined) {
		reader.invalid = true;
		return null;
	}
	const work: Record<string, unknown> =
		statusCode === 0
			? {
					status,
				}
			: {
					status,
					jobId: safeIntFn(reader, true),
					remainingMs: safeIntFn(reader, false),
					durationMs: safeIntFn(reader, false),
				};
	const inputCount = countFn(reader, 2);
	const inputs: unknown[] = new Array(inputCount);
	for (let i = 0; i < inputCount && !reader.invalid; i++) {
		const inputIndex = safeIntFn(reader, false);
		const kind = byteFn(reader);
		if (kind === 0) {
			inputs[i] = {
				inputIndex,
				paid: false,
			};
		} else if (kind === 1) {
			inputs[i] = {
				inputIndex,
				paid: true,
				ready: true,
			};
		} else if (kind === 2) {
			inputs[i] = {
				inputIndex,
				paid: false,
				availableQuantity: safeIntFn(reader, false),
				ready: boolFn(reader),
			};
		} else {
			reader.invalid = true;
		}
	}
	const line: Record<string, unknown> = {
		productionUid,
		enabled: (fl & 1) !== 0,
		runtimeMs,
		materialVisualAvailable: (fl & 2) !== 0,
		playReady: (fl & 4) !== 0,
		controls: {
			canCancel: (fl & 8) !== 0,
		},
		work,
		inputs,
	};
	if ((fl & 16) !== 0) line.blockingHint = conditionWitnessFn(reader, false);
	return line;
};

const detailViewFn = (reader: Reader) => {
	const watchId = safeIntFn(reader, false);
	const targetKind = byteFn(reader);
	if (targetKind === 0) {
		return {
			watchId,
			target: {
				kind: "unavailable",
			},
			materialUid: null,
			counters: [],
			actionLine: null,
			canMake: false,
			lines: [],
		};
	}
	let target: Record<string, unknown>;
	if (targetKind === 1) {
		target = {
			kind: "live",
			itemId: safeIntFn(reader, true),
			itemUid: uidFn(reader),
			location: locationFn(reader),
		};
	} else if (targetKind === 2) {
		target = {
			kind: "removed",
			itemId: safeIntFn(reader, true),
			itemUid: uidFn(reader),
			removedAtSequence: safeIntFn(reader, false),
		};
	} else {
		reader.invalid = true;
		return null;
	}
	const materialUid = uidFn(reader);
	const counterCount = countFn(reader, 3);
	const counters: unknown[] = new Array(counterCount);
	for (let i = 0; i < counterCount && !reader.invalid; i++) {
		const uid = uidFn(reader);
		const st = counterFn(reader);
		counters[i] = {
			uid,
			...st,
		};
	}
	const actionLine = boolFn(reader) ? detailLineFn(reader) : null;
	const canMake = boolFn(reader);
	const lineCount = countFn(reader, 5);
	const lines: unknown[] = new Array(lineCount);
	for (let i = 0; i < lineCount && !reader.invalid; i++) lines[i] = detailLineFn(reader);
	const out: Record<string, unknown> = {
		watchId,
		target,
		materialUid,
		counters,
		actionLine,
		canMake,
		lines,
	};
	if (boolFn(reader)) {
		out.activeJob = {
			jobId: safeIntFn(reader, true),
			remainingMs: safeIntFn(reader, false),
			durationMs: safeIntFn(reader, false),
		};
	}
	return out;
};

const interactionViewFn = (reader: Reader) => {
	const state = byteFn(reader);
	if (state === 0) {
		const interactionId = safeIntFn(reader, false);
		const reasonCode = byteFn(reader);
		if (reasonCode > 1) {
			reader.invalid = true;
			return null;
		}
		return {
			interactionId,
			state: "invalidated",
			reason: reasonCode === 0 ? "source-moved" : "source-unavailable",
		};
	}
	if (state === 1) {
		const interactionId = safeIntFn(reader, false);
		const sourceItemId = safeIntFn(reader, true);
		const targetRevision = safeIntFn(reader, false);
		const preview = boolFn(reader) ? byteFn(reader) : null;
		if (preview !== null && (preview < 1 || preview > 5)) {
			reader.invalid = true;
			return null;
		}
		const enabled = boolFn(reader);
		const candCount = countFn(reader, 1);
		const candidateItemIds: number[] = new Array(candCount);
		for (let i = 0; i < candCount && !reader.invalid; i++) {
			candidateItemIds[i] = safeIntFn(reader, true);
		}
		return {
			interactionId,
			state: "active",
			sourceItemId,
			targetRevision,
			preview,
			assistance: {
				enabled,
				candidateItemIds,
			},
		};
	}
	reader.invalid = true;
	return null;
};

const audioEvents = [
	"job:started",
	"job:completed",
	"job:aborted",
	"item:consumed",
	"item:interacted",
	"item:spawned",
	"item:placed",
	"item:moved",
	"item:swapped",
	"item:disappeared",
	"current-space:changed",
] as const;

const hintActorFn = (reader: Reader) => ({
	itemId: safeIntFn(reader, true),
	location: locationFn(reader),
	appearance: {
		itemUid: uidFn(reader),
		materialUid: uidFn(reader),
	},
});

const hintFn = (reader: Reader): unknown => {
	const kind = byteFn(reader);
	const sequence = safeIntFn(reader, false);
	const space = safeIntFn(reader, true);
	switch (kind) {
		case 0:
			return {
				kind: "production-started",
				sequence,
				space,
				ownerItemId: safeIntFn(reader, true),
				productionUid: uidFn(reader),
			};
		case 1: {
			const ev = audioEvents[byteFn(reader)];
			const strengthQuarters = byteFn(reader);
			if (ev === undefined || strengthQuarters < 4 || strengthQuarters > 12) {
				reader.invalid = true;
				return null;
			}
			return {
				kind: "audio",
				sequence,
				space,
				event: ev,
				strengthQuarters,
			};
		}
		case 2:
			return {
				kind: "material-consumed",
				sequence,
				space,
				sourceItemId: safeIntFn(reader, true),
				ownerItemId: safeIntFn(reader, true),
			};
		case 3:
			return {
				kind: "move-contact",
				sequence,
				space,
				source: hintActorFn(reader),
				target: hintActorFn(reader),
			};
		case 4: {
			const out: Record<string, unknown> = {
				kind: "placement-origin",
				sequence,
				space,
				item: hintActorFn(reader),
			};
			if (boolFn(reader)) {
				out.origin = {
					itemId: safeIntFn(reader, true),
					location: locationFn(reader),
				};
			}
			return out;
		}
		default:
			reader.invalid = true;
			return null;
	}
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Decodes all 9 SKB3 query replies defined in docs/skb3.md.
const queryReplyFn = (reader: Reader): unknown => {
	const op = varintFn(reader);
	switch (op) {
		case Skb3.Query["checkpoint.save"]:
			return checkpointFn(reader);
		case Skb3.Query["publication.context"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const fl = flagsFn(reader, 0x1f);
			const timeOfDayMs = safeIntFn(reader, false);
			const currentSpace = safeIntFn(reader, false);
			const currentSpaceUid = safeIntFn(reader, false);
			const currentPlaylistUid = boolFn(reader) ? uidFn(reader) : null;
			const boardEpoch = safeIntFn(reader, false);
			const watchId = boolFn(reader) ? safeIntFn(reader, false) : null;
			const ownerItemId = boolFn(reader) ? safeIntFn(reader, true) : null;
			return {
				readSequence,
				identityCursor,
				hasBoardFacts: (fl & 1) !== 0,
				session: {
					timeOfDayMs,
					currentSpace,
					currentSpaceUid,
					currentPlaylistUid,
					entrySeen: (fl & 2) !== 0,
					cheats: {
						enabled: (fl & 4) !== 0,
						everEnabled: (fl & 8) !== 0,
						speedUpGameplay: (fl & 16) !== 0,
					},
				},
				boardEpoch,
				detail: {
					watchId,
					ownerItemId,
				},
				population: {
					items: safeIntFn(reader, false),
					jobs: safeIntFn(reader, false),
					initializedSpaces: safeIntFn(reader, false),
				},
			};
		}
		case Skb3.Query["publication.read"]: {
			const readSequence = safeIntFn(reader, false);
			const viewRevision = safeIntFn(reader, false);
			const simulationStep = safeIntFn(reader, false);
			const reset = boolFn(reader);
			const resetRevision = safeIntFn(reader, false);
			let liveCurrentSpaceChanged: Record<string, unknown> | null = null;
			if (boolFn(reader)) {
				const seq = safeIntFn(reader, false);
				const init = boolFn(reader);
				liveCurrentSpaceChanged = init
					? {
							sequence: seq,
							initialized: true,
						}
					: {
							sequence: seq,
						};
			}
			const board = boolFn(reader) ? boardViewFn(reader) : null;
			const detail = boolFn(reader) ? detailViewFn(reader) : null;
			const interaction = boolFn(reader) ? interactionViewFn(reader) : null;
			const hintCount = countFn(reader, 3);
			const hints: unknown[] = new Array(hintCount);
			for (let i = 0; i < hintCount && !reader.invalid; i++) hints[i] = hintFn(reader);
			return {
				readSequence,
				viewRevision,
				simulationStep,
				reset,
				resetRevision,
				liveCurrentSpaceChanged,
				view: {
					board,
					detail,
					interaction,
					hints,
				},
			};
		}
		case Skb3.Query["board.read"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const ready = boolFn(reader);
			return {
				readSequence,
				identityCursor,
				value: ready
					? {
							kind: "ready",
							board: boardViewFn(reader),
						}
					: {
							kind: "not-found",
						},
			};
		}
		case Skb3.Query["studio.instances"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const instCount = countFn(reader, 7);
			const instances: unknown[] = new Array(instCount);
			for (let i = 0; i < instCount && !reader.invalid; i++) {
				const itemId = safeIntFn(reader, true);
				const revision = safeIntFn(reader, true);
				const itemUid = uidFn(reader);
				const location = locationFn(reader);
				let schedule: Record<string, unknown> | null = null;
				if (boolFn(reader)) {
					schedule = {};
					const sc = countFn(reader, 2);
					for (let j = 0; j < sc && !reader.invalid; j++) {
						schedule[`${uidFn(reader)}`] = {
							remainingMs: safeIntFn(reader, false),
						};
					}
				}
				instances[i] = {
					itemId,
					revision,
					itemUid,
					location,
					schedule,
				};
			}
			const missCount = countFn(reader, 1);
			const missingItemIds: number[] = new Array(missCount);
			for (let i = 0; i < missCount && !reader.invalid; i++) {
				missingItemIds[i] = safeIntFn(reader, true);
			}
			return {
				readSequence,
				identityCursor,
				value: {
					instances,
					missingItemIds,
				},
			};
		}
		case Skb3.Query["studio.productionStatus"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const ownerItemId = safeIntFn(reader, true);
			const itemUid = uidFn(reader);
			const location = locationFn(reader);
			const jobCount = countFn(reader, 7);
			const jobs: unknown[] = new Array(jobCount);
			for (let i = 0; i < jobCount && !reader.invalid; i++) {
				const jobId = safeIntFn(reader, true);
				const productionUid = uidFn(reader);
				const durationMs = safeIntFn(reader, false);
				const remainingMs = safeIntFn(reader, false);
				const stCode = byteFn(reader);
				const status = stCode >= 1 && stCode <= 3 ? workStatuses[stCode] : undefined;
				if (status === undefined) {
					reader.invalid = true;
					break;
				}
				const canContinue = boolFn(reader);
				const bCount = countFn(reader, 3);
				const blockers: unknown[] = new Array(bCount);
				for (let j = 0; j < bCount && !reader.invalid; j++) {
					blockers[j] = conditionWitnessFn(reader, true);
				}
				jobs[i] = {
					jobId,
					productionUid,
					durationMs,
					remainingMs,
					status,
					canContinue,
					blockers,
				};
			}
			const lineCount = countFn(reader, 6);
			const lines: unknown[] = new Array(lineCount);
			for (let i = 0; i < lineCount && !reader.invalid; i++) {
				const productionUid = uidFn(reader);
				const fl = flagsFn(reader, 0x0f);
				const runtimeMs = safeIntFn(reader, false);
				const inCount = countFn(reader, 4);
				const inputs: unknown[] = new Array(inCount);
				for (let j = 0; j < inCount && !reader.invalid; j++) {
					inputs[j] = {
						inputIndex: safeIntFn(reader, false),
						ready: boolFn(reader),
						availableQuantity: safeIntFn(reader, false),
						missingQuantity: safeIntFn(reader, false),
					};
				}
				const rbCount = countFn(reader, 3);
				const ruleBlockers: unknown[] = new Array(rbCount);
				for (let j = 0; j < rbCount && !reader.invalid; j++) {
					ruleBlockers[j] = conditionWitnessFn(reader, true);
				}
				const sbCount = countFn(reader, 1);
				const startBlockers: unknown[] = new Array(sbCount);
				for (let j = 0; j < sbCount && !reader.invalid; j++) {
					const bk = byteFn(reader);
					if (bk === 0) {
						startBlockers[j] = conditionWitnessFn(reader, true);
					} else if (bk === 1) {
						startBlockers[j] = {
							type: "missing-material",
							inputIndex: safeIntFn(reader, false),
							missingQuantity: safeIntFn(reader, false),
						};
					} else if (bk === 2) {
						startBlockers[j] = {
							type: "owner-busy",
						};
					} else {
						reader.invalid = true;
					}
				}
				lines[i] = {
					productionUid,
					shown: (fl & 1) !== 0,
					enabled: (fl & 2) !== 0,
					runtimeMs,
					inputsReady: (fl & 4) !== 0,
					inputs,
					ruleBlockers,
					start: {
						allowed: (fl & 8) !== 0,
						blockers: startBlockers,
					},
				};
			}
			return {
				readSequence,
				identityCursor,
				value: {
					ownerItemId,
					itemUid,
					location,
					jobs,
					lines,
				},
			};
		}
		case Skb3.Query["studio.boardText"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const ready = boolFn(reader);
			const space = safeIntFn(reader, false);
			if (!ready) {
				return {
					readSequence,
					identityCursor,
					value: {
						kind: "not-found",
						space,
					},
				};
			}
			const spaceUid = uidFn(reader);
			const current = boolFn(reader);
			const width = safeIntFn(reader, true);
			const height = safeIntFn(reader, true);
			const maskCount = countFn(reader, 2);
			const mask: unknown[] = new Array(maskCount);
			for (let i = 0; i < maskCount && !reader.invalid; i++) {
				mask[i] = {
					x: safeIntFn(reader, false),
					y: safeIntFn(reader, false),
				};
			}
			const itemCount = countFn(reader, 4);
			const items: unknown[] = new Array(itemCount);
			for (let i = 0; i < itemCount && !reader.invalid; i++) {
				items[i] = {
					itemId: safeIntFn(reader, true),
					itemUid: uidFn(reader),
					position: {
						x: safeIntFn(reader, false),
						y: safeIntFn(reader, false),
					},
				};
			}
			return {
				readSequence,
				identityCursor,
				value: {
					kind: "ready",
					space,
					spaceUid,
					current,
					width,
					height,
					mask,
					items,
				},
			};
		}
		case Skb3.Query["studio.inspectState"]: {
			const readSequence = safeIntFn(reader, false);
			const identityCursor = safeIntFn(reader, false);
			const kind = byteFn(reader);
			if (kind === 0) {
				return {
					readSequence,
					identityCursor,
					value: {
						kind: "world",
						value: worldStateFn(reader),
					},
				};
			}
			if (kind === 1) {
				return {
					readSequence,
					identityCursor,
					value: {
						kind: "not-found",
					},
				};
			}
			if (kind === 2) {
				const selectedItem = stateItemFn(reader);
				const rootCount = countFn(reader, 7);
				const inventoryRootItems: unknown[] = new Array(rootCount);
				for (let i = 0; i < rootCount && !reader.invalid; i++) {
					inventoryRootItems[i] = stateItemFn(reader);
				}
				const jobCount = countFn(reader, 5);
				const jobs: unknown[] = new Array(jobCount);
				for (let i = 0; i < jobCount && !reader.invalid; i++) jobs[i] = jobStateFn(reader);
				const spCount = countFn(reader, 4);
				const ownedInventorySpaces: unknown[] = new Array(spCount);
				for (let i = 0; i < spCount && !reader.invalid; i++) {
					ownedInventorySpaces[i] = {
						ownerItemId: safeIntFn(reader, true),
						spaceUid: uidFn(reader),
						space: safeIntFn(reader, true),
						activeSpaceUid: uidFn(reader),
					};
				}
				return {
					readSequence,
					identityCursor,
					value: {
						kind: "item",
						value: {
							selectedItem,
							inventoryRootItems,
							jobs,
							ownedInventorySpaces,
						},
					},
				};
			}
			reader.invalid = true;
			return null;
		}
		case Skb3.Query["checkpoint.validate"]:
			return {
				readSequence: safeIntFn(reader, false),
				identityCursor: safeIntFn(reader, false),
				value: {},
			};
		default:
			reader.invalid = true;
			return null;
	}
};

const controlReplyFn = (reader: Reader): unknown => {
	const op = varintFn(reader);
	const readSequence = safeIntFn(reader, false);
	const identityCursor = safeIntFn(reader, false);
	switch (op) {
		case Skb3.Control["view.set"]:
			return {
				readSequence,
				identityCursor,
				value: {
					viewRevision: safeIntFn(reader, false),
				},
			};
		case Skb3.Control["interaction.target"]:
		case Skb3.Control["publication.reset"]:
			return {
				readSequence,
				identityCursor,
				value: {},
			};
		case Skb3.Control["publication.consume"]:
			return {
				readSequence,
				identityCursor,
				value: {
					pending: boolFn(reader),
				},
			};
		default:
			reader.invalid = true;
			return null;
	}
};

const taggedValueFn = (reader: Reader): unknown => {
	const frames: ValueFrame[] = [];
	let root: unknown;
	let key: string | undefined;
	while (!reader.invalid) {
		let value: unknown;
		let container: ValueFrame | undefined;
		switch (byteFn(reader)) {
			case Skb3.ValueTag.Null:
				value = null;
				break;
			case Skb3.ValueTag.False:
				value = false;
				break;
			case Skb3.ValueTag.True:
				value = true;
				break;
			case Skb3.ValueTag.Integer:
				value = zigzagFn(reader);
				break;
			case Skb3.ValueTag.String:
				value = textFn(reader);
				break;
			case Skb3.ValueTag.Array: {
				const count = countFn(reader, 1);
				const items: unknown[] = [];
				value = items;
				if (count !== 0) {
					container = {
						kind: "array",
						value: items,
						remaining: count,
					};
				}
				break;
			}
			case Skb3.ValueTag.Object: {
				const count = countFn(reader, 2);
				const members: Record<string, unknown> = {};
				value = members;
				if (count !== 0) {
					container = {
						kind: "object",
						value: members,
						remaining: count,
					};
				}
				break;
			}
			default:
				reader.invalid = true;
				return undefined;
		}
		if (reader.invalid) return undefined;
		const parent = frames[frames.length - 1];
		if (parent === undefined) root = value;
		else if (parent.kind === "array") {
			parent.value.push(value);
			parent.remaining--;
		} else {
			Object.defineProperty(parent.value, key ?? "", {
				value,
				writable: true,
				enumerable: true,
				configurable: true,
			});
			parent.remaining--;
		}
		if (container !== undefined) frames.push(container);
		while (frames.length !== 0 && frames[frames.length - 1].remaining === 0) frames.pop();
		const active = frames[frames.length - 1];
		if (active === undefined) return root;
		key = active.kind === "object" ? textFn(reader) : undefined;
	}
	return undefined;
};

const hasSkb3MagicFn = (bytes: Uint8Array): boolean => {
	if (bytes.byteLength < 5) return false;
	return bytes[0] === 0x53 && bytes[1] === 0x4b && bytes[2] === 0x42 && bytes[3] === 0x33;
};

interface Construct {
	readonly config: unknown;
	readonly preferences: {
		readonly simpleMode: boolean;
		readonly cheats: boolean;
	};
	readonly initial:
		| {
				readonly kind: "new";
				readonly random: GameRandomStateSchema.Type;
		  }
		| {
				readonly kind: "restore";
				readonly checkpoint: unknown;
		  };
}

const constructFn = (reader: Reader): Construct | undefined => {
	const config = taggedValueFn(reader);
	const preferences = {
		simpleMode: boolFn(reader),
		cheats: boolFn(reader),
	};
	switch (byteFn(reader)) {
		case 0:
			return {
				config,
				preferences,
				initial: {
					kind: "new",
					random: randomWordsFn(reader),
				},
			};
		case 1:
			return {
				config,
				preferences,
				initial: {
					kind: "restore",
					checkpoint: checkpointFn(reader),
				},
			};
		default:
			reader.invalid = true;
			return undefined;
	}
};

/** Decodes replies and host-local values by default. Reading a Construct request requires its kind. */
export function decodeEngineMessageFn(bytes: Uint8Array): decodeEngineMessageFn.Result;
export function decodeEngineMessageFn(
	bytes: Uint8Array,
	expected: typeof Skb3.MessageKind.Construct,
): decodeEngineMessageFn.Result<Construct>;
export function decodeEngineMessageFn(
	bytes: Uint8Array,
	expected?: typeof Skb3.MessageKind.Construct,
): decodeEngineMessageFn.Result {
	const failure = {
		ok: false,
		diagnostic: "Invalid C++ binary message bytes.",
	} as const;
	if (!hasSkb3MagicFn(bytes)) return failure;
	const kind = bytes[4];
	if (expected !== undefined && kind !== expected)
		return {
			ok: false,
			diagnostic: `Expected an SKB3 Construct frame (message kind ${kind}).`,
		};
	const reader: Reader = {
		bytes,
		view: null,
		offset: 5,
		invalid: false,
	};
	try {
		let value: unknown;
		switch (kind) {
			case Skb3.MessageKind.Construct:
				if (expected === undefined) return failure;
				value = constructFn(reader);
				break;
			case Skb3.MessageKind.Command: {
				const flags = flagsFn(reader, 1);
				const op = varintFn(reader);
				const sequence = safeIntFn(reader, false);
				const identityCursor = safeIntFn(reader, false);
				const eventCount = countFn(reader, 3);
				const events: unknown[] = new Array(eventCount);
				for (let i = 0; i < eventCount && !reader.invalid; i++) events[i] = eventFn(reader);
				const outcomeKind = byteFn(reader);
				let outcome: unknown;
				if (outcomeKind === 0) {
					outcome = {
						kind: "ok",
						result: commandResultFn(reader, op),
					};
				} else if (outcomeKind === 1) {
					outcome = {
						kind: "error",
						error: failureFn(reader),
					};
				} else {
					reader.invalid = true;
				}
				const reply: Record<string, unknown> = {
					sequence,
					identityCursor,
					events,
					outcome,
				};
				if ((flags & 1) !== 0) {
					const coreMs = f64Fn(reader);
					if (coreMs < 0) reader.invalid = true;
					reply.coreMs = coreMs;
				}
				value = reply;
				break;
			}
			case Skb3.MessageKind.Query:
				value = queryReplyFn(reader);
				break;
			case Skb3.MessageKind.Control:
				value = controlReplyFn(reader);
				break;
			case Skb3.MessageKind.Inspection: {
				const engine = textFn(reader);
				const worldIntegrity = boolFn(reader);
				const out: Record<string, unknown> = {
					engine,
					worldIntegrity,
				};
				if (boolFn(reader)) out.worldIntegrityError = failureFn(reader);
				value = out;
				break;
			}
			case Skb3.MessageKind.Failure:
				value = failureFn(reader);
				break;
			case Skb3.MessageKind.Value:
				value = taggedValueFn(reader);
				break;
			default:
				return failure;
		}
		if (reader.invalid || reader.offset !== bytes.byteLength) return failure;
		return {
			ok: true,
			value,
		};
	} catch {
		return failure;
	}
}

export namespace decodeEngineMessageFn {
	export type Result<Value = unknown> =
		| {
				readonly ok: true;
				readonly value: Value;
		  }
		| {
				readonly ok: false;
				readonly diagnostic: string;
		  };
}
