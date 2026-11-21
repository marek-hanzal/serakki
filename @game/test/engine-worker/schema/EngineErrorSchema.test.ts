import { describe, expect, it } from "@effect/vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";

const bytesFn = (...parts: readonly (number | Uint8Array)[]) => {
	const out = new Uint8Array(
		parts.reduce<number>((sum, p) => sum + (typeof p === "number" ? 1 : p.byteLength), 0),
	);
	let at = 0;
	for (const part of parts) {
		if (typeof part === "number") out[at++] = part;
		else {
			out.set(part, at);
			at += part.byteLength;
		}
	}
	return out;
};
const varintFn = (value: number) => {
	const out: number[] = [];
	let v = value;
	while (v >= 0x80) {
		out.push((v % 128) | 0x80);
		v = Math.floor(v / 128);
	}
	out.push(v);
	return Uint8Array.from(out);
};
const textFn = (value: string) => {
	const raw = new TextEncoder().encode(value);
	return bytesFn(varintFn(raw.byteLength), raw);
};
const genericBytesFn = (value: unknown) => {
	const encoded = encodeEngineMessageFn(value);
	if (!encoded.ok) throw new Error(encoded.diagnostic);
	return encoded.value;
};
const readMessageFn = (bytes: Uint8Array) => {
	const decoded = decodeEngineMessageFn(bytes);
	if (!decoded.ok) throw new Error(decoded.diagnostic);
	return decoded.value;
};
const magic = Uint8Array.from([0x53, 0x4b, 0x42, 0x33]);

describe("C++ SKB3 numeric wire errors", () => {
	it("preserves distinct numeric identities and deciding references in both failure and command reply envelopes", () => {
		const codes = Object.values(EngineErrorCode);
		expect(new Set(codes).size).toBe(codes.length);
		expect(
			codes.every((code) => Number.isInteger(code) && code > 0 && code <= 0xffffffff),
		).toBe(true);
		const failureBody = bytesFn(
			1, // kind = deciding refs
			varintFn(0x00050005),
			varintFn(5),
			Skb3.FailureField.itemId,
			varintFn(Number.MAX_SAFE_INTEGER),
			Skb3.FailureField.conditionUid,
			varintFn(0xffffffff),
			Skb3.FailureField.ruleSetUid,
			varintFn(30),
			Skb3.FailureField.ruleIndex,
			varintFn(0),
			Skb3.FailureField.reason,
			textFn("missing-condition"),
		);
		const expectedError = [
			0x00050005,
			[Skb3.FailureField.itemId, Number.MAX_SAFE_INTEGER],
			[Skb3.FailureField.conditionUid, 0xffffffff],
			[Skb3.FailureField.ruleSetUid, 30],
			[Skb3.FailureField.ruleIndex, 0],
			[Skb3.FailureField.reason, "missing-condition"],
		];
		expect(
			EngineErrorSchema.parse(
				readMessageFn(bytesFn(magic, Skb3.MessageKind.Failure, failureBody)),
			),
		).toEqual(expectedError);
		const cmdErrorBytes = bytesFn(
			magic,
			Skb3.MessageKind.Command,
			0, // flags
			varintFn(Skb3.Command["game.start"]),
			varintFn(7),
			varintFn(Number.MAX_SAFE_INTEGER),
			varintFn(0), // 0 events
			1, // outcome = error
			failureBody,
		);
		const reply = NativeCommandReplySchema.parse(readMessageFn(cmdErrorBytes));
		expect(reply).toEqual({
			sequence: 7,
			identityCursor: Number.MAX_SAFE_INTEGER,
			events: [],
			outcome: {
				kind: "error",
				error: expectedError,
			},
		});
	});

	it("rejects unknown IDs and malformed C++ error payloads", () => {
		expect(EngineErrorSchema.safeParse({ code: 0x00050005 + 0.5 }).success).toBe(false);
		for (const error of [
			{ code: 0x00050014 },
			{ code: 0x100010001 },
			{ code: -1 },
			{ code: "ConditionEvaluationError" },
			{ code: "admission-rejected" },
			{ code: String(EngineErrorCode.ConditionEvaluationError) },
			{ code: EngineErrorCode.InvalidMessage, message: "" },
			{ code: EngineErrorCode.ConditionEvaluationError, domainTag: "ConditionEvaluationError" },
			{ code: EngineErrorCode.ConditionEvaluationError, domainData: { itemId: 3 } },
			[EngineErrorCode.ConditionEvaluationError, [256, 3]],
			[EngineErrorCode.ConditionEvaluationError, ["itemId", 3]],
			[EngineErrorCode.ConditionEvaluationError, [Skb3.FailureField.itemId, "3"]],
		]) {
			const value = readMessageFn(genericBytesFn(error));
			expect(EngineErrorSchema.safeParse(value).success).toBe(false);
		}
	});
});
