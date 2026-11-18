import { Skb2 } from "~/engine-worker/constant/Skb2";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";

const kindByCode = new Map<number, (typeof DropItemResultKind)[keyof typeof DropItemResultKind]>(
	Object.values(DropItemResultKind).map((kind) => [
		Skb2.DropKind[kind],
		kind,
	]),
);

/** Native previews and results use the same DropKind assignment. */
export const readNativeDropKindFn = (code: unknown) =>
	typeof code === "number" ? kindByCode.get(code) : undefined;
