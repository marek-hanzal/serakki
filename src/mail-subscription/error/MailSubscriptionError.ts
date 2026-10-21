import { Data } from "effect";

export class MailSubscriptionError extends Data.TaggedError("MailSubscriptionError")<{}> {}
