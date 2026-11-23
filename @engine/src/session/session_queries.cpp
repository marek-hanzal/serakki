// long-file: 286 lines; routes read-only queries, presentation controls and explicit inspection for one Session.
#include "interaction-view/schema/target.hpp"
#include "interaction-view/schema/view.hpp"
#include "interaction/fn/target.hpp"
#include "interaction/schema/state.hpp"
#include "skb3-message/schema/kind.hpp"
#include "skb3-query/schema/operation.hpp"
#include "skb3-control/schema/operation.hpp"
#include "session/session.hpp"
#include "skb3-checkpoint/fn/read.hpp"
#include "skb3-checkpoint/fn/write.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "error/failure.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "board-view/fn/build.hpp"
#include "skb3-board/fn/write.hpp"
#include "skb3-board-observation/fn/read.hpp"
#include "skb3-drop/fn/read.hpp"
#include "skb3-board-text/fn/write.hpp"
#include "skb3-instances/fn/read.hpp"
#include "skb3-instances/fn/write.hpp"
#include "skb3-item-inspection/fn/write.hpp"
#include "skb3-production-status/fn/write.hpp"
#include "skb3-publication/fn/write.hpp"
#include "skb3-publication/schema/reply.hpp"
#include "skb3-publication-context/fn/write.hpp"
#include "studio-instances/schema/filter.hpp"
#include "skb3-inspection/fn/write.hpp"
#include "skb3-reply/fn/begin.hpp"
#include "skb3-state/fn/write.hpp"
#include "presentation/fn/consume.hpp"
#include "presentation/fn/observe.hpp"
#include "presentation/fn/reset.hpp"
#include "presentation/schema/state.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "board-view/schema/notice.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3-writer/fn/write.hpp"
#include "skb3/schema/reader.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>

namespace serakki {
namespace skb3 {
struct Writer;
}  // namespace skb3
}  // namespace serakki

namespace neon {

namespace wire = serakki::skb3;

using serakki::skb3::Reader;
using serakki::skb3::Writer;
using QueryOperation = serakki::skb3::query::Operation;
using ControlOperation = serakki::skb3::control::Operation;

using serakki::identity::Identity;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

} // namespace

void Session::handle_query(std::string_view bytes, Writer &w) try {
    auto r = wire::reader::open(bytes);
    wire::reader::header(r, serakki::skb3::message::Kind::query);
    const std::uint64_t raw_op = wire::reader::varint(r);
    if (r.failed) wire::reader::require_complete(r);

    if (raw_op < 64 || raw_op > 72) {
        wire::reader::require_complete(r);
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown query operation.");
    }
    const auto op = static_cast<QueryOperation>(raw_op);

    switch (op) {
    case QueryOperation::checkpoint_save: {
        wire::reader::require_complete(r);
        wire::writer::begin(w, serakki::skb3::message::Kind::query);
        wire::writer::varint(w, static_cast<std::uint64_t>(op));
        serakki::skb3::checkpoint::write(w, runtime_, seq_, rng_.words());
        return;
    }
    case QueryOperation::publication_context: {
        wire::reader::require_complete(r);
        wire::writer::begin(w, serakki::skb3::message::Kind::query);
        wire::writer::varint(w, static_cast<std::uint64_t>(op));
        serakki::skb3::publication::context::write(w, runtime_, presentation_, seq_);
        return;
    }
    case QueryOperation::publication_read: {
        const auto previous = serakki::skb3::board::observation::read(r);
        const auto &gesture = interaction_.active;
        serakki::skb3::publication::write(
            w,
            {presentation_, runtime_, condition_scratch_, input_scratch_, previous ? &*previous : nullptr,
             gesture ? &*gesture : nullptr, seq_, simple_mode_}
        );
        return;
    }
    case QueryOperation::board_read: {
        const Identity sp_id = wire::reader::boolean(r) ? wire::reader::safe_int(r, true) : runtime_.current_space();
        wire::reader::require_complete(r);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        const bool found = runtime_.spaces().find(sp_id) != kNoSlot;
        wire::writer::boolean(w, found);
        if (found) {
            const auto board = serakki::board::view::build(runtime_, sp_id, condition_scratch_, input_scratch_);
            serakki::skb3::board::write(w, board, presentation_.epoch, {});
        }
        return;
    }
    case QueryOperation::studio_instances: {
        const auto filter = serakki::skb3::instances::read(r);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        serakki::skb3::instances::write(w, runtime_, filter);
        return;
    }
    case QueryOperation::studio_production_status: {
        const Identity owner = wire::reader::safe_int(r, true);
        wire::reader::require_complete(r);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        serakki::skb3::production::status::write(w, runtime_, owner, condition_scratch_, input_scratch_);
        return;
    }
    case QueryOperation::studio_board_text: {
        const Identity sp_id = wire::reader::boolean(r) ? wire::reader::safe_int(r, true) : runtime_.current_space();
        wire::reader::require_complete(r);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        serakki::skb3::board::text::write(w, runtime_, sp_id);
        return;
    }
    case QueryOperation::studio_inspect_state: {
        const std::uint8_t focus_kind = wire::reader::u8(r);
        if (focus_kind == 0U) {
            wire::reader::require_complete(r);
            serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
            wire::writer::u8(w, 0);
            serakki::skb3::state::write(w, runtime_, true);
        } else if (focus_kind == 1U) {
            const Identity item_id = wire::reader::safe_int(r, true);
            wire::reader::require_complete(r);
            serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
            serakki::skb3::item::inspection::write(w, runtime_, item_id);
        } else {
            wire::reader::fail(r);
            wire::reader::require_complete(r);
        }
        return;
    }
    case QueryOperation::checkpoint_validate: {
        (void)serakki::skb3::checkpoint::read(r, *cfg_);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid query value.");
}

void Session::handle_control(std::string_view bytes, Writer &w) try {
    auto r = wire::reader::open(bytes);
    wire::reader::header(r, serakki::skb3::message::Kind::control);
    const std::uint64_t raw_op = wire::reader::varint(r);
    if (r.failed) wire::reader::require_complete(r);

    if (raw_op < 128 || raw_op > 131) {
        wire::reader::require_complete(r);
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown control operation.");
    }
    const auto op = static_cast<ControlOperation>(raw_op);

    switch (op) {
    case ControlOperation::view_set: {
        const std::uint64_t revision = wire::reader::safe_int(r, false);
        std::optional<std::uint64_t> observation;
        if (wire::reader::boolean(r)) observation = wire::reader::safe_int(r, false);
        std::optional<std::uint64_t> watch;
        Identity target = 0;
        if (wire::reader::boolean(r)) {
            watch = wire::reader::safe_int(r, false);
            target = wire::reader::safe_int(r, true);
        }
        wire::reader::require_complete(r);
        if (observation && *observation > revision) bad_msg("boardObservationRevision exceeds viewRevision.");
        serakki::presentation::observe(presentation_, revision, observation, watch, target, seq_);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        wire::writer::varint(w, presentation_.revision);
        return;
    }
    case ControlOperation::interaction_target: {
        const std::uint64_t interaction_id = wire::reader::safe_int(r, false);
        const std::uint64_t revision = wire::reader::safe_int(r, false);
        std::optional<serakki::interaction::view::Target> destination;
        if (wire::reader::boolean(r)) destination = serakki::skb3::drop::read_target(r);
        wire::reader::require_complete(r);
        serakki::interaction::target(interaction_.active, interaction_id, revision, std::move(destination));
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        return;
    }
    case ControlOperation::publication_consume: {
        const std::uint64_t through = wire::reader::safe_int(r, false);
        const std::uint64_t revision = wire::reader::safe_int(r, false);
        const std::uint64_t reset_revision = wire::reader::safe_int(r, false);
        std::optional<std::uint64_t> navigation_sequence;
        if (wire::reader::boolean(r)) navigation_sequence = wire::reader::safe_int(r, false);
        wire::reader::require_complete(r);
        if (through > seq_ || revision > presentation_.revision || reset_revision > presentation_.reset_revision)
            bad_msg("Publication consume exceeds engine state.");
        if (navigation_sequence && *navigation_sequence > through) bad_msg("navigationSequence exceeds throughSequence.");
        const bool pending = serakki::presentation::consume(
            presentation_, through, revision, reset_revision, navigation_sequence
        );
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        wire::writer::boolean(w, pending);
        return;
    }
    case ControlOperation::publication_reset: {
        wire::reader::require_complete(r);
        serakki::presentation::reset(presentation_);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid control value.");
}

void Session::inspect(Writer &writer) const {
    std::optional<Failure> failure;
    try {
        serakki::runtime::state::validate(serakki::runtime::state::capture(runtime_), runtime_.config());
        serakki::runtime::index::validate(runtime_);
    } catch (const Failure &error) {
        failure = error;
    }
    serakki::skb3::inspection::write(writer, failure ? &*failure : nullptr);
}

} // namespace neon
