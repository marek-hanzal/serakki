import { Data } from "effect";

/** A Production start requires an owner without active work. */
export class JobOwnerBusyError extends Data.TaggedError("JobOwnerBusyError") {}
