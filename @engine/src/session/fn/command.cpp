#include "session/fn/command.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/result.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "integer/constant/max_safe.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/fn/invalidation.hpp"
#include "interaction/fn/retire.hpp"
#include "interaction/schema/pending.hpp"
#include "interaction/schema/state.hpp"
#include "item-activate/schema/result.hpp"
#include "item-hold/fn/release.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"
#include "presentation/fn/apply.hpp"
#include "presentation/fn/prepare.hpp"
#include "presentation/schema/command.hpp"
#include "presentation/schema/delta.hpp"
#include "random/schema/state.hpp"
#include "record/fn/clear.hpp"
#include "record/fn/select.hpp"
#include "record/schema/records.hpp"
#include "session/schema/draft.hpp"
#include "session/schema/session.hpp"
#include "skb3-command/fn/dispatch.hpp"
#include "skb3-command/fn/require_complete.hpp"
#include "skb3-command/fn/write.hpp"
#include "skb3-command/schema/malformed.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-command/schema/reply.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"
#include "space-navigation/fn/history.hpp"
#include "space/fn/current.hpp"
#include "space/schema/current.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/savepoint.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::session {

    namespace wire = skb3;

    using serakki::error::Failure;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::integer::kMaxSafe;
    using serakki::interaction::view::Invalidation;
    using serakki::undo::Savepoint;
    using skb3::Writer;

    namespace {

        [[noreturn]] void invalid_message(const char *reason) {
            throw error::make(WireErrorCode::invalid_message, reason);
        }

        void cleanup_interaction(Session &session, Identity id) {
            const auto &gesture = session.interaction.active;
            if (gesture && gesture->id == id && gesture->hold) {
                Savepoint transaction(session);
                const auto before_space = serakki::space::current(session);
                if (serakki::item::hold::release(session, {gesture->source.id, gesture->hold})) {
                    serakki::space::navigation::settle(session, before_space.id);
                    if (session.sequence == kMaxSafe) {
                        throw error::make(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");
                    }
                    serakki::record::Records empty;
                    auto delta = serakki::presentation::prepare(
                        session.presentation,
                        session,
                        {
                            .records = empty,
                            .published = {},
                            .before_space = before_space,
                            .base_cursor = session.identity_cursor,
                            .sequence = session.sequence + 1,
                            .steps = 0,
                        },
                        session.presentation_scratch
                    );
                    serakki::undo::commit(transaction);
                    ++session.sequence;
                    serakki::presentation::apply(session.presentation, std::move(delta));
                } else {
                    serakki::undo::commit(transaction);
                }
            }
            serakki::interaction::retire(session.interaction, id);
        }

    } // namespace

    void command(Session &session, std::string_view bytes, Writer &writer) {
        serakki::record::clear(session.records);
        session.published_records.clear();
        const Identity base_cursor = session.identity_cursor;

        auto input = wire::reader::open(bytes);
        wire::reader::header(input, serakki::skb3::message::Kind::command);
        const std::uint64_t operation_code = wire::reader::varint(input);
        if (input.failed) {
            wire::reader::require_complete(input);
        }

        serakki::session::Draft draft{.random = session.random, .simple_mode = session.simple_mode, .interaction = {}};
        serakki::command::result::CommandResult result;
        std::optional<Failure> failure;
        try {
            if (operation_code == 0 ||
                operation_code >
                    static_cast<std::uint64_t>(serakki::skb3::command::Operation::ui_interaction_execute)) {
                wire::command::require_complete(input);
                if (operation_code > 255) {
                    invalid_message("Operation code must be an unsigned byte.");
                }
                throw error::make(WireErrorCode::unsupported_operation, "Unknown command operation.");
            }
            const auto operation = static_cast<serakki::skb3::command::Operation>(operation_code);

            const auto before_space = serakki::space::current(session);
            session.dirty = false;
            Savepoint transaction(session);

            result = wire::command::dispatch(session, operation, input, draft);
            const auto *advance = std::get_if<serakki::command::result::AdvanceResult>(&result);

            auto &gesture = session.interaction.active;
            if (gesture && gesture->hold &&
                serakki::interaction::invalidation(session, *gesture) != Invalidation::none) {
                (void)serakki::item::hold::release(session, {gesture->source.id, gesture->hold});
            }

            const auto *activation = std::get_if<serakki::item::activate::Result>(&result);
            const auto *accepted = std::get_if<bool>(&result);
            const bool ui_read_only =
                (operation == wire::command::Operation::ui_item_activate && activation &&
                 *activation != serakki::item::activate::Result::accepted) ||
                (operation == wire::command::Operation::ui_interaction_start && accepted && !*accepted);

            if (!ui_read_only) {
                if (!advance) {
                    serakki::space::navigation::settle(session, before_space.id);
                }
                serakki::record::select(
                    session,
                    session.records,
                    before_space.id,
                    base_cursor,
                    session.published_records,
                    session.record_scratch
                );
            }

            const bool changed =
                session.dirty || !session.published_records.empty() || draft.random.words != session.random.words;
            if (changed && session.sequence == kMaxSafe) {
                throw error::make(WireErrorCode::invalid_runtime, "Commit sequence exhausted.");
            }

            /* The published reason uses the settled source and hold. */
            const auto invalidation =
                gesture ? serakki::interaction::invalidation(session, *gesture) : Invalidation::none;
            auto delta = serakki::presentation::prepare(
                session.presentation,
                session,
                {
                    .records = session.records,
                    .published = session.published_records,
                    .before_space = before_space,
                    .base_cursor = base_cursor,
                    .sequence = session.sequence + (changed ? 1U : 0U),
                    .steps = advance ? advance->steps : 0,
                },
                session.presentation_scratch
            );

            serakki::undo::commit(transaction);
            if (changed) {
                ++session.sequence;
            }
            session.random = draft.random;
            session.simple_mode = draft.simple_mode;
            serakki::presentation::apply(session.presentation, std::move(delta));
            if (invalidation != Invalidation::none) {
                gesture->invalidated = invalidation;
                gesture->hold = 0;
            }
            if (draft.interaction.start) {
                gesture = *draft.interaction.start;
                draft.interaction.retire.reset();
            }
        } catch (const wire::command::Malformed &) {
            invalid_message("Malformed SKB3 command.");
        } catch (const Failure &error) {
            failure = error;
        } catch (const std::invalid_argument &) {
            failure = error::make(WireErrorCode::invalid_message, "Invalid numeric command value.");
        } catch (const std::overflow_error &) {
            failure = error::make(WireErrorCode::invalid_runtime, "Runtime identity cursor exhausted.");
        }

        if (failure) {
            session.published_records.clear();
            serakki::record::clear(session.records);
        }
        if (draft.interaction.retire) {
            cleanup_interaction(session, *draft.interaction.retire);
        }
        serakki::skb3::command::write(
            writer,
            {
                .operation = operation_code,
                .sequence = session.sequence,
                .session = session,
                .records = session.records,
                .published = session.published_records,
                .result = result,
                .failure = failure ? &*failure : nullptr,
            }
        );
    }

} // namespace serakki::session
