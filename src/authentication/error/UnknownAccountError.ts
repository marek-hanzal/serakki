import { Data } from "effect";

export class UnknownAccountError extends Data.TaggedError("UnknownAccountError") {}
