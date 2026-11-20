import type { EngineBinding } from "~/engine-worker/type/EngineBinding";

/** The byte surface an adapter drives: the SKB2 product binding or the SKB3 candidate with its generated codec. */
export type ParityBinding = Pick<EngineBinding, "createFn" | "encodeFn" | "decodeFn">;
