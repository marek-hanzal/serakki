# Optional email subscriptions

[`MailCategorySchema`](schema/MailCategorySchema.ts) names game release milestones,
paid DLC and free DLC. `mail_subscription(user, category, at)` stores only active
choices: presence authorizes that category, absence does not. Existing and new
accounts start without rows. Registration, login, purchases and Terms settlement
never subscribe anyone. `at` records the DB-clock opt-in time; idempotent retries
preserve it. Withdrawal deletes the row; Auth account deletion cascades all rows.
This is current permission, not a historical consent or delivery log.

[`readMailSubscriptionsFx`](fx/readMailSubscriptionsFx.ts) reads current SQL and
fails closed on unavailable or invalid data. [`changeMailSubscriptionFx`](fx/changeMailSubscriptionFx.ts)
changes only the selected category, or explicitly all three in one transaction.
An account-scoped transaction advisory lock serializes overlapping changes even
before its first row exists. The same transaction returns the confirmed snapshot.
Accepted writes settle despite request cancellation; no browser snapshot replaces
the account's other choices. The protected Start functions admit live sessions,
document account identity and the existing user budget, without acquiring Game or
Studio. Browser input never chooses an account.

[`MailSubscriptions`](ui/MailSubscriptions.tsx) in Profile projects that snapshot,
with immediate save, exact-intent retry and reload after uncertain confirmation.
An account capability owns one visit's requests; retirement aborts reads and
discards late presentation without undoing an accepted server transaction.
No local storage, account-wide cache, registration default or extra global flag
exists. The all control derives from the three categories.

There is **no commercial sender or queue yet**. Account OTP and registration
welcome remain independent necessary messages under `authentication-mail`.
Future commercial delivery must read this owner both when selecting recipients
and immediately before each provider handoff, rejecting absent permission or a
failed read, including queued work and retries. Provider acceptance is the handoff;
withdrawal cannot recall an already handed-off message. Before enabling that path,
implement in-message unsubscribe and reconcile provider suppressions. This change
does not claim those still-absent delivery guarantees are implemented.
