#include "skb3-control/fn/handle.hpp"

#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "interaction-view/fn/read.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction/fn/target.hpp"
#include "presentation/fn/consume.hpp"
#include "presentation/fn/observe.hpp"
#include "presentation/schema/state.hpp"
#include "skb3-control/schema/operation.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"

#include <stdexcept>
#include <string>
#include <utility>

namespace serakki::skb3::control {

    using serakki::error::Failure;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;

    namespace {

        [[noreturn]] void invalid(const char *message) {
            throw error::make(WireErrorCode::invalid_message, message);
        }

    } // namespace

    void handle(
        std::string_view bytes,
        Writer &output,
        serakki::presentation::State &presentation,
        std::optional<serakki::interaction::view::View> &active,
        std::uint64_t sequence,
        Identity identity_cursor
    ) try {
        auto request = reader::open(bytes);
        reader::header(request, message::Kind::control);
        const std::uint64_t raw_operation = reader::varint(request);
        if (request.failed) {
            reader::require_complete(request);
        }

        if (raw_operation < 128 || raw_operation > 130) {
            reader::require_complete(request);
            if (raw_operation > 255) {
                invalid("Invalid op code.");
            }
            throw error::make(WireErrorCode::unsupported_operation, "Unknown control operation.");
        }
        const auto operation = static_cast<Operation>(raw_operation);

        switch (operation) {
        case Operation::view_set: {
            const std::uint64_t view_revision = reader::safe_int(request, false);
            std::optional<std::uint64_t> observation_revision;
            if (reader::boolean(request)) {
                observation_revision = reader::safe_int(request, false);
            }
            std::optional<std::uint64_t> watch_id;
            Identity target_item = 0;
            if (reader::boolean(request)) {
                watch_id = reader::safe_int(request, false);
                target_item = reader::safe_int(request, true);
            }
            reader::require_complete(request);
            if (observation_revision && *observation_revision > view_revision) {
                invalid("boardObservationRevision exceeds viewRevision.");
            }
            serakki::presentation::observe(
                presentation,
                view_revision,
                observation_revision,
                watch_id,
                target_item,
                sequence
            );
            reply::begin(output, message::Kind::control, raw_operation, sequence, identity_cursor);
            writer::varint(output, presentation.revision);
            return;
        }
        case Operation::interaction_target: {
            const std::uint64_t interaction_id = reader::safe_int(request, false);
            const std::uint64_t target_revision = reader::safe_int(request, false);
            std::optional<serakki::interaction::view::Target> destination;
            if (reader::boolean(request)) {
                destination = serakki::interaction::view::skb3::read(request);
            }
            reader::require_complete(request);
            serakki::interaction::target(active, interaction_id, target_revision, std::move(destination));
            reply::begin(output, message::Kind::control, raw_operation, sequence, identity_cursor);
            return;
        }
        case Operation::publication_consume: {
            const std::uint64_t through_sequence = reader::safe_int(request, false);
            const std::uint64_t view_revision = reader::safe_int(request, false);
            const std::uint64_t reset_revision = reader::safe_int(request, false);
            std::optional<std::uint64_t> navigation_sequence;
            if (reader::boolean(request)) {
                navigation_sequence = reader::safe_int(request, false);
            }
            reader::require_complete(request);
            if (through_sequence > sequence || view_revision > presentation.revision ||
                reset_revision > presentation.reset_revision) {
                invalid("Publication consume exceeds engine state.");
            }
            if (navigation_sequence && *navigation_sequence > through_sequence) {
                invalid("navigationSequence exceeds throughSequence.");
            }
            const bool pending = serakki::presentation::consume(
                presentation,
                through_sequence,
                view_revision,
                reset_revision,
                navigation_sequence
            );
            reply::begin(output, message::Kind::control, raw_operation, sequence, identity_cursor);
            writer::boolean(output, pending);
            return;
        }
        }
    } catch (const Failure &) {
        throw;
    } catch (const std::invalid_argument &) {
        invalid("Invalid control value.");
    }

} // namespace serakki::skb3::control
