// long-file: 1224 lines; SKB3 encoder shares one invocation-local byte cursor across construct, command, query, control, checkpoint and tagged value envelopes per docs/skb3.md.
import { Skb3 } from "~/engine-worker/constant/Skb3";

const MAX_SHORT_HUNDREDTHS = 0x4000000000000; // 2^50
const MAX_U32 = 0xffffffff;
const utf8Encoder = new TextEncoder();

interface Writer {
	bytes: Uint8Array;
	view: DataView | null;
	offset: number;
	invalid: boolean;
}

interface Member {
	readonly key: string | undefined;
	readonly value: unknown;
}

interface ValueFrame {
	readonly source: object;
	readonly members: readonly Member[];
	at: number;
}

const reserveFn = (writer: Writer, count: number): boolean => {
	const end = writer.offset + count;
	if (writer.invalid || !Number.isSafeInteger(end) || end > MAX_U32) {
		writer.invalid = true;
		return false;
	}
	if (end > writer.bytes.byteLength) {
		const nextLen = Math.max(end, Math.min(writer.bytes.byteLength * 2, MAX_U32));
		const next = new Uint8Array(nextLen);
		next.set(writer.bytes.subarray(0, writer.offset));
		writer.bytes = next;
		writer.view = null;
	}
	return true;
};

const byteFn = (writer: Writer, value: number): void => {
	if (reserveFn(writer, 1)) writer.bytes[writer.offset++] = value;
};

const boolFn = (writer: Writer, value: unknown): void => {
	if (typeof value !== "boolean") {
		writer.invalid = true;
		return;
	}
	byteFn(writer, value ? 1 : 0);
};

const varintFn = (writer: Writer, value: number): void => {
	if (!Number.isSafeInteger(value) || value < 0) {
		writer.invalid = true;
		return;
	}
	if (value < 0x80) {
		if (reserveFn(writer, 1)) writer.bytes[writer.offset++] = value;
		return;
	}
	if (value < 0x4000) {
		if (reserveFn(writer, 2)) {
			writer.bytes[writer.offset++] = (value & 0x7f) | 0x80;
			writer.bytes[writer.offset++] = value >>> 7;
		}
		return;
	}
	if (!reserveFn(writer, 10)) return;
	let v = value;
	if (v <= MAX_U32) {
		while (v >= 0x80) {
			writer.bytes[writer.offset++] = (v & 0x7f) | 0x80;
			v >>>= 7;
		}
		writer.bytes[writer.offset++] = v;
		return;
	}
	while (v >= 0x80) {
		writer.bytes[writer.offset++] = (v % 128) | 0x80;
		v = Math.floor(v / 128);
	}
	writer.bytes[writer.offset++] = v;
};

const safeIntFn = (writer: Writer, value: unknown, positive: boolean): void => {
	if (
		typeof value !== "number" ||
		!Number.isSafeInteger(value) ||
		value < (positive ? 1 : 0) ||
		Object.is(value, -0)
	) {
		writer.invalid = true;
		return;
	}
	varintFn(writer, value);
};

const uidFn = (writer: Writer, value: unknown): void => {
	if (
		typeof value !== "number" ||
		!Number.isSafeInteger(value) ||
		value < 1 ||
		value > MAX_U32
	) {
		writer.invalid = true;
		return;
	}
	varintFn(writer, value);
};

const f64Fn = (writer: Writer, value: unknown): void => {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		writer.invalid = true;
		return;
	}
	const normalized = value === 0 ? 0 : value;
	const units = Math.round(normalized * 100);
	if (Math.abs(units) <= MAX_SHORT_HUNDREDTHS && units / 100 === normalized) {
		const zz = units >= 0 ? units * 2 : -units * 2 - 1;
		varintFn(writer, zz * 2);
		return;
	}
	if (!reserveFn(writer, 9)) return;
	writer.bytes[writer.offset++] = 1;
	if (writer.view === null) writer.view = new DataView(writer.bytes.buffer);
	writer.view.setFloat64(writer.offset, normalized, true);
	writer.offset += 8;
};

const textFn = (writer: Writer, value: string): void => {
	for (let at = 0; at < value.length; at++) {
		const code = value.charCodeAt(at);
		if (code >= 0xd800 && code <= 0xdbff) {
			const low = value.charCodeAt(++at);
			if (!(low >= 0xdc00 && low <= 0xdfff)) {
				writer.invalid = true;
				return;
			}
		} else if (code >= 0xdc00 && code <= 0xdfff) {
			writer.invalid = true;
			return;
		}
	}
	const encoded = utf8Encoder.encode(value);
	varintFn(writer, encoded.byteLength);
	if (!reserveFn(writer, encoded.byteLength)) return;
	writer.bytes.set(encoded, writer.offset);
	writer.offset += encoded.byteLength;
};

const writeHeaderFn = (writer: Writer, kind: number): void => {
	if (!reserveFn(writer, 5)) return;
	writer.bytes[0] = 0x53; // 'S'
	writer.bytes[1] = 0x4b; // 'K'
	writer.bytes[2] = 0x42; // 'B'
	writer.bytes[3] = 0x33; // '3'
	writer.bytes[4] = kind;
	writer.offset = 5;
};

const isPlainObjectFn = (value: unknown): value is object => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	const proto: unknown = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
};

const propFn = (writer: Writer, source: object, key: string): unknown => {
	const desc = Object.getOwnPropertyDescriptor(source, key);
	if (desc === undefined || !desc.enumerable) return undefined;
	if (!Object.hasOwn(desc, "value")) {
		writer.invalid = true;
		return undefined;
	}
	return desc.value;
};

const checkKeysFn = (writer: Writer, source: object, allowed: readonly string[]): boolean => {
	const keys = Reflect.ownKeys(source);
	for (let i = 0; i < keys.length; i++) {
		const key = keys[i];
		if (typeof key !== "string") {
			writer.invalid = true;
			return false;
		}
		const desc = Object.getOwnPropertyDescriptor(source, key);
		if (desc === undefined || !desc.enumerable) continue;
		if (!Object.hasOwn(desc, "value") || (desc.value !== undefined && !allowed.includes(key))) {
			writer.invalid = true;
			return false;
		}
	}
	return !writer.invalid;
};

const requirePlainFn = (writer: Writer, value: unknown): object | undefined => {
	if (!isPlainObjectFn(value)) {
		writer.invalid = true;
		return undefined;
	}
	return value;
};

const locFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined || !checkKeysFn(writer, obj, ["space", "position"])) return;
	safeIntFn(writer, propFn(writer, obj, "space"), true);
	const pos = requirePlainFn(writer, propFn(writer, obj, "position"));
	if (pos === undefined || !checkKeysFn(writer, pos, ["x", "y"])) return;
	safeIntFn(writer, propFn(writer, pos, "x"), false);
	safeIntFn(writer, propFn(writer, pos, "y"), false);
};

const originFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined) return;
	const kind = propFn(writer, obj, "kind");
	if (kind === "tool") {
		checkKeysFn(writer, obj, ["kind"]);
		byteFn(writer, 0);
	} else if (kind === "board") {
		const epoch = propFn(writer, obj, "boardEpoch");
		if (epoch === undefined) {
			checkKeysFn(writer, obj, ["kind"]);
			byteFn(writer, 1);
		} else {
			checkKeysFn(writer, obj, ["kind", "boardEpoch"]);
			byteFn(writer, 2);
			safeIntFn(writer, epoch, false);
		}
	} else if (kind === "detail") {
		checkKeysFn(writer, obj, ["kind", "watchId"]);
		byteFn(writer, 3);
		safeIntFn(writer, propFn(writer, obj, "watchId"), false);
	} else {
		writer.invalid = true;
	}
};

const itemRefFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined) return;
	const revision = propFn(writer, obj, "revision");
	if (revision !== undefined) {
		checkKeysFn(writer, obj, ["itemId", "revision"]);
		byteFn(writer, 1);
		safeIntFn(writer, propFn(writer, obj, "itemId"), true);
		safeIntFn(writer, revision, true);
	} else {
		checkKeysFn(writer, obj, ["itemId", "itemUid", "location"]);
		byteFn(writer, 0);
		safeIntFn(writer, propFn(writer, obj, "itemId"), true);
		uidFn(writer, propFn(writer, obj, "itemUid"));
		locFn(writer, propFn(writer, obj, "location"));
	}
};

const slotTargetFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined || !checkKeysFn(writer, obj, ["kind", "location", "occupant"])) return;
	if (propFn(writer, obj, "kind") !== "slot") {
		writer.invalid = true;
		return;
	}
	locFn(writer, propFn(writer, obj, "location"));
	const occ = propFn(writer, obj, "occupant");
	if (occ === null) {
		byteFn(writer, 0);
	} else {
		const occObj = requirePlainFn(writer, occ);
		if (occObj === undefined || !checkKeysFn(writer, occObj, ["itemId", "itemUid"])) return;
		byteFn(writer, 1);
		safeIntFn(writer, propFn(writer, occObj, "itemId"), true);
		uidFn(writer, propFn(writer, occObj, "itemUid"));
	}
};

const exactSlotTargetFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined || !checkKeysFn(writer, obj, ["kind", "location", "occupant"])) return;
	if (propFn(writer, obj, "kind") !== "slot") {
		writer.invalid = true;
		return;
	}
	locFn(writer, propFn(writer, obj, "location"));
	const occ = propFn(writer, obj, "occupant");
	if (occ === null) {
		byteFn(writer, 0);
	} else {
		const occObj = requirePlainFn(writer, occ);
		if (occObj === undefined || !checkKeysFn(writer, occObj, ["itemId", "revision"])) return;
		byteFn(writer, 1);
		safeIntFn(writer, propFn(writer, occObj, "itemId"), true);
		safeIntFn(writer, propFn(writer, occObj, "revision"), true);
	}
};

const semanticSourceFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined || !checkKeysFn(writer, obj, ["itemId", "itemUid", "location"])) return;
	safeIntFn(writer, propFn(writer, obj, "itemId"), true);
	uidFn(writer, propFn(writer, obj, "itemUid"));
	locFn(writer, propFn(writer, obj, "location"));
};

const exactSourceFn = (writer: Writer, value: unknown): void => {
	const obj = requirePlainFn(writer, value);
	if (obj === undefined || !checkKeysFn(writer, obj, ["itemId", "revision", "location"])) return;
	safeIntFn(writer, propFn(writer, obj, "itemId"), true);
	safeIntFn(writer, propFn(writer, obj, "revision"), true);
	locFn(writer, propFn(writer, obj, "location"));
};

const parseDecimalKeyFn = (key: string, max: number): number | undefined => {
	if (key.length === 0 || (key.length > 1 && key.charCodeAt(0) === 48)) return undefined;
	for (let i = 0; i < key.length; i++) {
		const c = key.charCodeAt(i);
		if (c < 48 || c > 57) return undefined;
	}
	const n = Number(key);
	if (!Number.isSafeInteger(n) || n < 1 || n > max) return undefined;
	return n;
};

const encodeDenseArrayFn = (
	writer: Writer,
	value: unknown,
	elemFn: (elem: unknown) => void,
): void => {
	if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
		writer.invalid = true;
		return;
	}
	varintFn(writer, value.length);
	for (let i = 0; i < value.length && !writer.invalid; i++) {
		const desc = Object.getOwnPropertyDescriptor(value, i);
		if (desc === undefined || !Object.hasOwn(desc, "value")) {
			writer.invalid = true;
			return;
		}
		elemFn(desc.value);
	}
};

const recordEntriesFn = (
	writer: Writer,
	obj: object,
): readonly (readonly [string, unknown])[] | undefined => {
	const keys = Reflect.ownKeys(obj);
	const out: (readonly [string, unknown])[] = [];
	for (let i = 0; i < keys.length; i++) {
		const key = keys[i];
		if (typeof key !== "string") {
			writer.invalid = true;
			return undefined;
		}
		const desc = Object.getOwnPropertyDescriptor(obj, key);
		if (desc === undefined || !desc.enumerable) continue;
		if (!Object.hasOwn(desc, "value")) {
			writer.invalid = true;
			return undefined;
		}
		if (desc.value === undefined) continue;
		out.push([key, desc.value]);
	}
	return out;
};

const encodeCheckpointItemFn = (writer: Writer, elem: unknown): void => {
	const it = requirePlainFn(writer, elem);
	if (
		it === undefined ||
		!checkKeysFn(writer, it, [
			"id",
			"revision",
			"itemUid",
			"location",
			"itemHoldId",
			"counters",
			"schedule",
		])
	)
		return;
	safeIntFn(writer, propFn(writer, it, "id"), true);
	safeIntFn(writer, propFn(writer, it, "revision"), true);
	const hold = propFn(writer, it, "itemHoldId");
	const counters = propFn(writer, it, "counters");
	const schedule = propFn(writer, it, "schedule");
	const ifl =
		(hold !== undefined ? 1 : 0) |
		(counters !== undefined ? 2 : 0) |
		(schedule !== undefined ? 4 : 0);
	byteFn(writer, ifl);
	if (hold !== undefined) safeIntFn(writer, hold, true);
	uidFn(writer, propFn(writer, it, "itemUid"));
	locFn(writer, propFn(writer, it, "location"));
	if (counters !== undefined) {
		const cObj = requirePlainFn(writer, counters);
		const entries = cObj === undefined ? undefined : recordEntriesFn(writer, cObj);
		if (entries === undefined) return;
		varintFn(writer, entries.length);
		for (let i = 0; i < entries.length && !writer.invalid; i++) {
			const [key, val] = entries[i];
			const cuid = parseDecimalKeyFn(key, MAX_U32);
			const cs = requirePlainFn(writer, val);
			if (
				cuid === undefined ||
				cs === undefined ||
				!checkKeysFn(writer, cs, ["value", "min", "max"])
			) {
				writer.invalid = true;
				return;
			}
			varintFn(writer, cuid);
			const mn = propFn(writer, cs, "min");
			const mx = propFn(writer, cs, "max");
			byteFn(writer, (mn !== undefined ? 1 : 0) | (mx !== undefined ? 2 : 0));
			f64Fn(writer, propFn(writer, cs, "value"));
			if (mn !== undefined) f64Fn(writer, mn);
			if (mx !== undefined) f64Fn(writer, mx);
		}
	}
	if (schedule !== undefined) {
		const sObj = requirePlainFn(writer, schedule);
		const entries = sObj === undefined ? undefined : recordEntriesFn(writer, sObj);
		if (entries === undefined) return;
		varintFn(writer, entries.length);
		for (let i = 0; i < entries.length && !writer.invalid; i++) {
			const [key, val] = entries[i];
			const suid = parseDecimalKeyFn(key, MAX_U32);
			const se = requirePlainFn(writer, val);
			if (suid === undefined || se === undefined || !checkKeysFn(writer, se, ["remainingMs"])) {
				writer.invalid = true;
				return;
			}
			varintFn(writer, suid);
			safeIntFn(writer, propFn(writer, se, "remainingMs"), false);
		}
	}
};

const encodeCheckpointAtmospheresFn = (writer: Writer, atmoRaw: unknown): void => {
	const aObj = requirePlainFn(writer, atmoRaw);
	const entries = aObj === undefined ? undefined : recordEntriesFn(writer, aObj);
	if (entries === undefined) return;
	varintFn(writer, entries.length);
	for (let i = 0; i < entries.length && !writer.invalid; i++) {
		const [key, val] = entries[i];
		const spId = parseDecimalKeyFn(key, Number.MAX_SAFE_INTEGER);
		const ae = requirePlainFn(writer, val);
		if (
			spId === undefined ||
			ae === undefined ||
			!checkKeysFn(writer, ae, ["atmosphereUid", "transition"])
		) {
			writer.invalid = true;
			return;
		}
		varintFn(writer, spId);
		uidFn(writer, propFn(writer, ae, "atmosphereUid"));
		const tr = propFn(writer, ae, "transition");
		if (tr === undefined) {
			byteFn(writer, 0);
		} else {
			const trObj = requirePlainFn(writer, tr);
			if (
				trObj === undefined ||
				!checkKeysFn(writer, trObj, ["fromAtmosphereUid", "duration", "elapsed"])
			) {
				writer.invalid = true;
				return;
			}
			byteFn(writer, 1);
			uidFn(writer, propFn(writer, trObj, "fromAtmosphereUid"));
			f64Fn(writer, propFn(writer, trObj, "duration"));
			f64Fn(writer, propFn(writer, trObj, "elapsed"));
		}
	}
};

const encodeCheckpointStateFn = (writer: Writer, stateRaw: unknown): void => {
	const state = requirePlainFn(writer, stateRaw);
	if (
		state === undefined ||
		!checkKeysFn(writer, state, [
			"time",
			"cheats",
			"currentSpace",
			"spaces",
			"items",
			"jobs",
			"entrySeen",
			"previousSpace",
			"currentPlaylistUid",
			"atmosphereBySpace",
		])
	)
		return;
	const cheats = requirePlainFn(writer, propFn(writer, state, "cheats"));
	if (cheats === undefined || !checkKeysFn(writer, cheats, ["everEnabled", "speedUpGameplay"]))
		return;
	const everEnabled = propFn(writer, cheats, "everEnabled");
	const speedUp = propFn(writer, cheats, "speedUpGameplay");
	const entrySeenRaw = propFn(writer, state, "entrySeen");
	if (
		typeof everEnabled !== "boolean" ||
		typeof speedUp !== "boolean" ||
		(entrySeenRaw !== undefined && typeof entrySeenRaw !== "boolean")
	) {
		writer.invalid = true;
		return;
	}
	const prevSpace = propFn(writer, state, "previousSpace");
	const playlistUid = propFn(writer, state, "currentPlaylistUid");
	const atmoRaw = propFn(writer, state, "atmosphereBySpace");

	const flags =
		(entrySeenRaw === true ? 1 : 0) |
		(everEnabled ? 2 : 0) |
		(speedUp ? 4 : 0) |
		(prevSpace !== undefined ? 8 : 0) |
		(playlistUid !== undefined ? 16 : 0) |
		(atmoRaw !== undefined ? 32 : 0);
	byteFn(writer, flags);
	f64Fn(writer, propFn(writer, state, "time"));
	safeIntFn(writer, propFn(writer, state, "currentSpace"), false);
	if (prevSpace !== undefined) safeIntFn(writer, prevSpace, true);
	if (playlistUid !== undefined) uidFn(writer, playlistUid);

	encodeDenseArrayFn(writer, propFn(writer, state, "spaces"), (elem) => {
		const sp = requirePlainFn(writer, elem);
		if (sp === undefined || !checkKeysFn(writer, sp, ["id", "ownerId", "creatingDef", "activeDef"]))
			return;
		safeIntFn(writer, propFn(writer, sp, "id"), true);
		safeIntFn(writer, propFn(writer, sp, "ownerId"), false);
		uidFn(writer, propFn(writer, sp, "creatingDef"));
		uidFn(writer, propFn(writer, sp, "activeDef"));
	});
	encodeDenseArrayFn(writer, propFn(writer, state, "items"), (elem) =>
		encodeCheckpointItemFn(writer, elem),
	);
	encodeDenseArrayFn(writer, propFn(writer, state, "jobs"), (elem) => {
		const jb = requirePlainFn(writer, elem);
		if (
			jb === undefined ||
			!checkKeysFn(writer, jb, ["id", "ownerItemId", "productionUid", "durationMs", "remainingMs"])
		)
			return;
		safeIntFn(writer, propFn(writer, jb, "id"), true);
		safeIntFn(writer, propFn(writer, jb, "ownerItemId"), true);
		uidFn(writer, propFn(writer, jb, "productionUid"));
		safeIntFn(writer, propFn(writer, jb, "durationMs"), false);
		safeIntFn(writer, propFn(writer, jb, "remainingMs"), false);
	});
	if (atmoRaw !== undefined) encodeCheckpointAtmospheresFn(writer, atmoRaw);
};

const tryEncodeCheckpointFn = (writer: Writer, input: unknown): boolean => {
	const savedOffset = writer.offset;
	const rollbackFn = () => {
		writer.offset = savedOffset;
		writer.invalid = false;
		return false;
	};
	const cp = requirePlainFn(writer, input);
	if (cp === undefined || !checkKeysFn(writer, cp, ["sequence", "identityCursor", "random", "state"]))
		return rollbackFn();
	safeIntFn(writer, propFn(writer, cp, "sequence"), false);
	safeIntFn(writer, propFn(writer, cp, "identityCursor"), false);
	const random = propFn(writer, cp, "random");
	if (
		!Array.isArray(random) ||
		Object.getPrototypeOf(random) !== Array.prototype ||
		random.length !== 4
	)
		return rollbackFn();
	for (let i = 0; i < 4; i++) {
		const desc = Object.getOwnPropertyDescriptor(random, i);
		if (desc === undefined || !Object.hasOwn(desc, "value")) return rollbackFn();
		const w = desc.value;
		if (typeof w !== "number" || !Number.isSafeInteger(w) || w < 0 || w > MAX_U32)
			return rollbackFn();
		varintFn(writer, w);
	}
	encodeCheckpointStateFn(writer, propFn(writer, cp, "state"));
	if (writer.invalid) return rollbackFn();
	return true;
};

// Descriptor admission avoids executing accessors. Optional object fields may be
// absent on the wire; array holes/undefined would change positions and reject.
const membersFn = (source: object) => {
	try {
		const array: readonly unknown[] | undefined = Array.isArray(source) ? source : undefined;
		const prototype: unknown = Object.getPrototypeOf(source);
		if (
			array === undefined
				? prototype !== Object.prototype && prototype !== null
				: prototype !== Array.prototype
		)
			return undefined;
		const members: Member[] = [];
		for (const key of Reflect.ownKeys(source)) {
			if (typeof key !== "string") return undefined;
			const descriptor = Object.getOwnPropertyDescriptor(source, key);
			if (descriptor === undefined || !Object.hasOwn(descriptor, "value")) return undefined;
			if (array !== undefined) {
				if (key === "length") continue;
				if (key !== String(members.length)) return undefined;
			} else if (!descriptor.enumerable) continue;
			const value: unknown = descriptor.value;
			if (array === undefined && value === undefined) continue;
			members.push({
				key: array === undefined ? key : undefined,
				value,
			});
		}
		const length: unknown = Object.getOwnPropertyDescriptor(source, "length")?.value;
		if (array !== undefined && length !== members.length) return undefined;
		return {
			array: array !== undefined,
			members,
		};
	} catch {
		return undefined;
	}
};

const encodeTaggedValueFn = (writer: Writer, root: unknown): void => {
	const frames: ValueFrame[] = [];
	const ancestors = new WeakSet<object>();
	let value = root;
	while (!writer.invalid) {
		switch (typeof value) {
			case "boolean":
				byteFn(writer, value ? Skb3.ValueTag.True : Skb3.ValueTag.False);
				break;
			case "number":
				byteFn(writer, Skb3.ValueTag.Number);
				f64Fn(writer, value);
				break;
			case "string":
				byteFn(writer, Skb3.ValueTag.String);
				textFn(writer, value);
				break;
			case "object": {
				if (value === null) {
					byteFn(writer, Skb3.ValueTag.Null);
					break;
				}
				if (ancestors.has(value)) {
					writer.invalid = true;
					return;
				}
				const container = membersFn(value);
				if (container === undefined) {
					writer.invalid = true;
					return;
				}
				byteFn(writer, container.array ? Skb3.ValueTag.Array : Skb3.ValueTag.Object);
				varintFn(writer, container.members.length);
				if (container.members.length !== 0) {
					ancestors.add(value);
					frames.push({
						source: value,
						members: container.members,
						at: 0,
					});
				}
				break;
			}
			default:
				writer.invalid = true;
				return;
		}
		let next: Member | undefined;
		while (frames.length !== 0) {
			const top = frames[frames.length - 1];
			if (top.at < top.members.length) {
				next = top.members[top.at++];
				break;
			}
			ancestors.delete(top.source);
			frames.pop();
		}
		if (next === undefined) return;
		if (next.key !== undefined) textFn(writer, next.key);
		value = next.value;
	}
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Linear positional command encoder mirrors all 25 ops in docs/skb3.md without dynamic dispatch or allocations.
const encodeCommandPayloadFn = (writer: Writer, op: number, rawPayload: unknown): void => {
	const payload = requirePlainFn(writer, rawPayload);
	if (payload === undefined) return;
	switch (op) {
		case Skb3.Command["session.preferences"]:
			if (!checkKeysFn(writer, payload, ["simpleMode", "cheats"])) return;
			boolFn(writer, propFn(writer, payload, "simpleMode"));
			boolFn(writer, propFn(writer, payload, "cheats"));
			return;
		case Skb3.Command["game.acknowledgeEntry"]:
		case Skb3.Command["game.start"]:
			checkKeysFn(writer, payload, []);
			return;
		case Skb3.Command["cheat.setSpeedUp"]:
			if (!checkKeysFn(writer, payload, ["enabled"])) return;
			boolFn(writer, propFn(writer, payload, "enabled"));
			return;
		case Skb3.Command["cheat.setWorldTime"]:
			if (!checkKeysFn(writer, payload, ["time"])) return;
			f64Fn(writer, propFn(writer, payload, "time"));
			return;
		case Skb3.Command["cheat.spawnItem"]: {
			if (!checkKeysFn(writer, payload, ["itemUid", "origin"])) return;
			uidFn(writer, propFn(writer, payload, "itemUid"));
			const origin = propFn(writer, payload, "origin");
			if (origin === undefined || origin === null) {
				byteFn(writer, 0);
			} else {
				byteFn(writer, 1);
				locFn(writer, origin);
			}
			return;
		}
		case Skb3.Command["interaction.hold"]:
			if (!checkKeysFn(writer, payload, ["itemId", "itemUid", "location"])) return;
			safeIntFn(writer, propFn(writer, payload, "itemId"), true);
			uidFn(writer, propFn(writer, payload, "itemUid"));
			locFn(writer, propFn(writer, payload, "location"));
			return;
		case Skb3.Command["interaction.release"]:
			if (!checkKeysFn(writer, payload, ["itemId", "holdId"])) return;
			safeIntFn(writer, propFn(writer, payload, "itemId"), true);
			safeIntFn(writer, propFn(writer, payload, "holdId"), true);
			return;
		case Skb3.Command["cheat.removeItem"]:
		case Skb3.Command["item.activate"]:
		case Skb3.Command["ui.item.activate"]:
		case Skb3.Command["ui.cheat.removeItem"]:
			if (!checkKeysFn(writer, payload, ["origin", "item"])) return;
			originFn(writer, propFn(writer, payload, "origin"));
			itemRefFn(writer, propFn(writer, payload, "item"));
			return;
		case Skb3.Command["studio.showSpace"]:
			if (!checkKeysFn(writer, payload, ["space"])) return;
			safeIntFn(writer, propFn(writer, payload, "space"), true);
			return;
		case Skb3.Command["studio.relocateItem"]:
			if (!checkKeysFn(writer, payload, ["itemId", "location"])) return;
			safeIntFn(writer, propFn(writer, payload, "itemId"), true);
			locFn(writer, propFn(writer, payload, "location"));
			return;
		case Skb3.Command["studio.resetSpace"]:
			if (!checkKeysFn(writer, payload, ["space", "spaceUid"])) return;
			safeIntFn(writer, propFn(writer, payload, "space"), true);
			uidFn(writer, propFn(writer, payload, "spaceUid"));
			return;
		case Skb3.Command["production.start"]:
			if (!checkKeysFn(writer, payload, ["origin", "ownerItemId", "productionUid"])) return;
			originFn(writer, propFn(writer, payload, "origin"));
			safeIntFn(writer, propFn(writer, payload, "ownerItemId"), true);
			uidFn(writer, propFn(writer, payload, "productionUid"));
			return;
		case Skb3.Command["production.cancelJob"]:
			if (!checkKeysFn(writer, payload, ["origin", "ownerItemId", "jobId"])) return;
			originFn(writer, propFn(writer, payload, "origin"));
			safeIntFn(writer, propFn(writer, payload, "ownerItemId"), true);
			safeIntFn(writer, propFn(writer, payload, "jobId"), true);
			return;
		case Skb3.Command["simulation.advance"]:
			if (!checkKeysFn(writer, payload, ["steps"])) return;
			safeIntFn(writer, propFn(writer, payload, "steps"), false);
			return;
		case Skb3.Command["interaction.drop"]: {
			if (!checkKeysFn(writer, payload, ["kind", "itemHoldId", "source", "target"])) return;
			const kind = propFn(writer, payload, "kind");
			const hold = propFn(writer, payload, "itemHoldId");
			if (kind === "semantic") {
				byteFn(writer, 0);
				if (hold === undefined) byteFn(writer, 0);
				else {
					byteFn(writer, 1);
					safeIntFn(writer, hold, true);
				}
				semanticSourceFn(writer, propFn(writer, payload, "source"));
				slotTargetFn(writer, propFn(writer, payload, "target"));
			} else if (kind === "exact") {
				byteFn(writer, 1);
				if (hold === undefined) byteFn(writer, 0);
				else {
					byteFn(writer, 1);
					safeIntFn(writer, hold, true);
				}
				exactSourceFn(writer, propFn(writer, payload, "source"));
				exactSlotTargetFn(writer, propFn(writer, payload, "target"));
			} else {
				writer.invalid = true;
			}
			return;
		}
		case Skb3.Command["internal.applyReceive"]:
			if (
				!checkKeysFn(writer, payload, [
					"sourceItemId",
					"sourceRevision",
					"targetItemId",
					"targetRevision",
				])
			)
				return;
			safeIntFn(writer, propFn(writer, payload, "sourceItemId"), true);
			safeIntFn(writer, propFn(writer, payload, "sourceRevision"), true);
			safeIntFn(writer, propFn(writer, payload, "targetItemId"), true);
			safeIntFn(writer, propFn(writer, payload, "targetRevision"), true);
			return;
		case Skb3.Command["ui.production.start"]: {
			if (
				!checkKeysFn(writer, payload, [
					"origin",
					"ownerItemId",
					"ownerIdentity",
					"productionUid",
				])
			)
				return;
			originFn(writer, propFn(writer, payload, "origin"));
			safeIntFn(writer, propFn(writer, payload, "ownerItemId"), true);
			const ident = requirePlainFn(writer, propFn(writer, payload, "ownerIdentity"));
			if (ident === undefined || !checkKeysFn(writer, ident, ["itemUid", "location"])) return;
			uidFn(writer, propFn(writer, ident, "itemUid"));
			locFn(writer, propFn(writer, ident, "location"));
			uidFn(writer, propFn(writer, payload, "productionUid"));
			return;
		}
		case Skb3.Command["ui.production.cancelJob"]: {
			if (!checkKeysFn(writer, payload, ["origin", "ownerItemId", "ownerIdentity", "jobId"]))
				return;
			originFn(writer, propFn(writer, payload, "origin"));
			safeIntFn(writer, propFn(writer, payload, "ownerItemId"), true);
			const ident = requirePlainFn(writer, propFn(writer, payload, "ownerIdentity"));
			if (ident === undefined || !checkKeysFn(writer, ident, ["itemUid", "location"])) return;
			uidFn(writer, propFn(writer, ident, "itemUid"));
			locFn(writer, propFn(writer, ident, "location"));
			safeIntFn(writer, propFn(writer, payload, "jobId"), true);
			return;
		}
		case Skb3.Command["ui.interaction.start"]:
			if (!checkKeysFn(writer, payload, ["interactionId", "origin", "source"])) return;
			safeIntFn(writer, propFn(writer, payload, "interactionId"), false);
			originFn(writer, propFn(writer, payload, "origin"));
			itemRefFn(writer, propFn(writer, payload, "source"));
			return;
		case Skb3.Command["ui.interaction.cancel"]:
			if (!checkKeysFn(writer, payload, ["interactionId"])) return;
			safeIntFn(writer, propFn(writer, payload, "interactionId"), false);
			return;
		case Skb3.Command["ui.interaction.execute"]: {
			const kind = propFn(writer, payload, "kind");
			if (kind === "active") {
				if (!checkKeysFn(writer, payload, ["kind", "interactionId", "target"])) return;
				byteFn(writer, 0);
				safeIntFn(writer, propFn(writer, payload, "interactionId"), false);
				slotTargetFn(writer, propFn(writer, payload, "target"));
			} else if (kind === "semantic") {
				if (!checkKeysFn(writer, payload, ["kind", "origin", "source", "target"])) return;
				byteFn(writer, 1);
				originFn(writer, propFn(writer, payload, "origin"));
				semanticSourceFn(writer, propFn(writer, payload, "source"));
				slotTargetFn(writer, propFn(writer, payload, "target"));
			} else if (kind === "exact") {
				if (!checkKeysFn(writer, payload, ["kind", "itemHoldId", "source", "target"]))
					return;
				byteFn(writer, 2);
				const hold = propFn(writer, payload, "itemHoldId");
				if (hold === undefined) byteFn(writer, 0);
				else {
					byteFn(writer, 1);
					safeIntFn(writer, hold, true);
				}
				exactSourceFn(writer, propFn(writer, payload, "source"));
				exactSlotTargetFn(writer, propFn(writer, payload, "target"));
			} else {
				writer.invalid = true;
			}
			return;
		}
		default:
			writer.invalid = true;
	}
};

const encodeQueryPayloadFn = (writer: Writer, op: number, rawPayload: unknown): void => {
	const payload = requirePlainFn(writer, rawPayload);
	if (payload === undefined) return;
	switch (op) {
		case Skb3.Query["checkpoint.save"]:
		case Skb3.Query["publication.context"]:
			checkKeysFn(writer, payload, []);
			return;
		case Skb3.Query["publication.read"]: {
			if (!checkKeysFn(writer, payload, ["previousBoard"])) return;
			const prev = propFn(writer, payload, "previousBoard");
			if (prev === null) {
				byteFn(writer, 0);
				return;
			}
			const prevObj = requirePlainFn(writer, prev);
			if (prevObj === undefined || !checkKeysFn(writer, prevObj, ["boardEpoch", "space", "actors"]))
				return;
			byteFn(writer, 1);
			safeIntFn(writer, propFn(writer, prevObj, "boardEpoch"), false);
			safeIntFn(writer, propFn(writer, prevObj, "space"), true);
			encodeDenseArrayFn(writer, propFn(writer, prevObj, "actors"), (actor) => {
				if (
					!Array.isArray(actor) ||
					Object.getPrototypeOf(actor) !== Array.prototype ||
					actor.length !== 3
				) {
					writer.invalid = true;
					return;
				}
				safeIntFn(writer, actor[0], true);
				uidFn(writer, actor[1]);
				uidFn(writer, actor[2]);
			});
			return;
		}
		case Skb3.Query["board.read"]:
		case Skb3.Query["studio.boardText"]: {
			if (!checkKeysFn(writer, payload, ["space"])) return;
			const space = propFn(writer, payload, "space");
			if (space === undefined) {
				byteFn(writer, 0);
			} else {
				byteFn(writer, 1);
				safeIntFn(writer, space, true);
			}
			return;
		}
		case Skb3.Query["studio.instances"]: {
			if (!checkKeysFn(writer, payload, ["itemIds", "itemUid", "itemUids", "space"])) return;
			const itemIds = propFn(writer, payload, "itemIds");
			if (itemIds === undefined) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				encodeDenseArrayFn(writer, itemIds, (id) => safeIntFn(writer, id, true));
			}
			const itemUid = propFn(writer, payload, "itemUid");
			if (itemUid === undefined) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				uidFn(writer, itemUid);
			}
			const itemUids = propFn(writer, payload, "itemUids");
			if (itemUids === undefined) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				encodeDenseArrayFn(writer, itemUids, (uid) => uidFn(writer, uid));
			}
			const space = propFn(writer, payload, "space");
			if (space === undefined) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				safeIntFn(writer, space, true);
			}
			return;
		}
		case Skb3.Query["studio.productionStatus"]:
			if (!checkKeysFn(writer, payload, ["ownerItemId"])) return;
			safeIntFn(writer, propFn(writer, payload, "ownerItemId"), true);
			return;
		case Skb3.Query["studio.inspectState"]: {
			if (!checkKeysFn(writer, payload, ["focus"])) return;
			const focus = requirePlainFn(writer, propFn(writer, payload, "focus"));
			if (focus === undefined) return;
			const kind = propFn(writer, focus, "kind");
			if (kind === "world") {
				checkKeysFn(writer, focus, ["kind"]);
				byteFn(writer, 0);
			} else if (kind === "item") {
				if (!checkKeysFn(writer, focus, ["kind", "itemId"])) return;
				byteFn(writer, 1);
				safeIntFn(writer, propFn(writer, focus, "itemId"), true);
			} else {
				writer.invalid = true;
			}
			return;
		}
		case Skb3.Query["checkpoint.validate"]: {
			if (!checkKeysFn(writer, payload, ["checkpoint"])) return;
			const cp = propFn(writer, payload, "checkpoint");
			const tagAt = writer.offset;
			byteFn(writer, 0);
			if (!tryEncodeCheckpointFn(writer, cp)) {
				writer.offset = tagAt;
				byteFn(writer, 1);
				encodeTaggedValueFn(writer, cp);
			}
			return;
		}
		default:
			writer.invalid = true;
	}
};

const encodeControlPayloadFn = (writer: Writer, op: number, rawPayload: unknown): void => {
	const payload = requirePlainFn(writer, rawPayload);
	if (payload === undefined) return;
	switch (op) {
		case Skb3.Control["view.set"]: {
			if (
				!checkKeysFn(writer, payload, [
					"viewRevision",
					"boardObservationRevision",
					"detail",
				])
			)
				return;
			safeIntFn(writer, propFn(writer, payload, "viewRevision"), false);
			const obs = propFn(writer, payload, "boardObservationRevision");
			if (obs === null) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				safeIntFn(writer, obs, false);
			}
			const detail = propFn(writer, payload, "detail");
			if (detail === null) {
				byteFn(writer, 0);
			} else {
				const dObj = requirePlainFn(writer, detail);
				if (dObj === undefined || !checkKeysFn(writer, dObj, ["watchId", "target"])) return;
				byteFn(writer, 1);
				safeIntFn(writer, propFn(writer, dObj, "watchId"), false);
				const tgt = requirePlainFn(writer, propFn(writer, dObj, "target"));
				if (tgt === undefined || !checkKeysFn(writer, tgt, ["kind", "itemId"])) return;
				if (propFn(writer, tgt, "kind") !== "instance") {
					writer.invalid = true;
					return;
				}
				safeIntFn(writer, propFn(writer, tgt, "itemId"), true);
			}
			return;
		}
		case Skb3.Control["interaction.target"]: {
			if (!checkKeysFn(writer, payload, ["interactionId", "targetRevision", "target"])) return;
			safeIntFn(writer, propFn(writer, payload, "interactionId"), false);
			safeIntFn(writer, propFn(writer, payload, "targetRevision"), false);
			const tgt = propFn(writer, payload, "target");
			if (tgt === null) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				slotTargetFn(writer, tgt);
			}
			return;
		}
		case Skb3.Control["publication.consume"]: {
			if (
				!checkKeysFn(writer, payload, [
					"throughSequence",
					"viewRevision",
					"resetRevision",
					"navigationSequence",
				])
			)
				return;
			safeIntFn(writer, propFn(writer, payload, "throughSequence"), false);
			safeIntFn(writer, propFn(writer, payload, "viewRevision"), false);
			safeIntFn(writer, propFn(writer, payload, "resetRevision"), false);
			const nav = propFn(writer, payload, "navigationSequence");
			if (nav === null) byteFn(writer, 0);
			else {
				byteFn(writer, 1);
				safeIntFn(writer, nav, false);
			}
			return;
		}
		case Skb3.Control["publication.reset"]:
			checkKeysFn(writer, payload, []);
			return;
		default:
			writer.invalid = true;
	}
};

const encodeConstructFn = (writer: Writer, input: object): void => {
	writeHeaderFn(writer, Skb3.MessageKind.Construct);
	encodeTaggedValueFn(writer, propFn(writer, input, "config"));
	const prefs = requirePlainFn(writer, propFn(writer, input, "preferences"));
	if (prefs === undefined || !checkKeysFn(writer, prefs, ["simpleMode", "cheats"])) return;
	boolFn(writer, propFn(writer, prefs, "simpleMode"));
	boolFn(writer, propFn(writer, prefs, "cheats"));
	const initial = requirePlainFn(writer, propFn(writer, input, "initial"));
	if (initial === undefined) return;
	const kind = propFn(writer, initial, "kind");
	if (kind === "new") {
		if (!checkKeysFn(writer, initial, ["kind", "random"])) return;
		byteFn(writer, 0);
		const random = propFn(writer, initial, "random");
		if (
			!Array.isArray(random) ||
			Object.getPrototypeOf(random) !== Array.prototype ||
			random.length !== 4
		) {
			writer.invalid = true;
			return;
		}
		for (let i = 0; i < 4; i++) {
			const w = random[i];
			if (typeof w !== "number" || !Number.isSafeInteger(w) || w < 0 || w > MAX_U32) {
				writer.invalid = true;
				return;
			}
			varintFn(writer, w);
		}
	} else if (kind === "restore") {
		if (!checkKeysFn(writer, initial, ["kind", "checkpoint"])) return;
		const cp = propFn(writer, initial, "checkpoint");
		const tagAt = writer.offset;
		byteFn(writer, 1);
		if (!tryEncodeCheckpointFn(writer, cp)) {
			writer.offset = tagAt;
			byteFn(writer, 2);
			encodeTaggedValueFn(writer, cp);
		}
	} else {
		writer.invalid = true;
	}
};

const readEnvelopeOpFn = (
	input: object,
): { readonly op: number; readonly payload: unknown } | undefined => {
	const opDesc = Object.getOwnPropertyDescriptor(input, "op");
	if (opDesc === undefined || !opDesc.enumerable || !Object.hasOwn(opDesc, "value"))
		return undefined;
	const payloadDesc = Object.getOwnPropertyDescriptor(input, "payload");
	if (
		payloadDesc === undefined ||
		!payloadDesc.enumerable ||
		!Object.hasOwn(payloadDesc, "value")
	)
		return undefined;
	if (typeof opDesc.value !== "number" || !Number.isSafeInteger(opDesc.value)) return undefined;
	return { op: opDesc.value, payload: payloadDesc.value };
};

/** Encode one SKB3 engine request (construct, command, query, control) or host-local value. */
export const encodeEngineMessageFn = (input: unknown): encodeEngineMessageFn.Result => {
	const failure = {
		ok: false,
		diagnostic: "Invalid C++ binary message value.",
	} as const;
	try {
		const writer: Writer = {
			bytes: new Uint8Array(64),
			view: null,
			offset: 0,
			invalid: false,
		};
		if (isPlainObjectFn(input)) {
			const envelope = readEnvelopeOpFn(input);
			if (envelope !== undefined) {
				const { op, payload } = envelope;
				if (op >= 1 && op <= 25) {
					if (!checkKeysFn(writer, input, ["op", "payload", "measure"])) return failure;
					const measure = propFn(writer, input, "measure");
					if (measure !== undefined && typeof measure !== "boolean") return failure;
					writeHeaderFn(writer, Skb3.MessageKind.Command);
					byteFn(writer, measure === true ? 1 : 0);
					varintFn(writer, op);
					encodeCommandPayloadFn(writer, op, payload);
				} else if (op >= 64 && op <= 72) {
					if (!checkKeysFn(writer, input, ["op", "payload"])) return failure;
					writeHeaderFn(writer, Skb3.MessageKind.Query);
					varintFn(writer, op);
					encodeQueryPayloadFn(writer, op, payload);
				} else if (op >= 128 && op <= 131) {
					if (!checkKeysFn(writer, input, ["op", "payload"])) return failure;
					writeHeaderFn(writer, Skb3.MessageKind.Control);
					varintFn(writer, op);
					encodeControlPayloadFn(writer, op, payload);
				} else {
					writeHeaderFn(writer, Skb3.MessageKind.Value);
					encodeTaggedValueFn(writer, input);
				}
			} else if (
				Object.getOwnPropertyDescriptor(input, "config")?.enumerable === true &&
				Object.getOwnPropertyDescriptor(input, "preferences")?.enumerable === true &&
				Object.getOwnPropertyDescriptor(input, "initial")?.enumerable === true &&
				checkKeysFn(writer, input, ["config", "preferences", "initial"])
			) {
				encodeConstructFn(writer, input);
			} else {
				writer.invalid = false;
				writeHeaderFn(writer, Skb3.MessageKind.Value);
				encodeTaggedValueFn(writer, input);
			}
		} else {
			writeHeaderFn(writer, Skb3.MessageKind.Value);
			encodeTaggedValueFn(writer, input);
		}
		if (writer.invalid) return failure;
		return {
			ok: true,
			value: writer.bytes.subarray(0, writer.offset),
		};
	} catch {
		return failure;
	}
};

export namespace encodeEngineMessageFn {
	export type Result =
		| {
				readonly ok: true;
				readonly value: Uint8Array;
		  }
		| {
				readonly ok: false;
				readonly diagnostic: string;
		  };
}
