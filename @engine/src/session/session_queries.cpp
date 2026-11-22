// long-file: 260 lines; routes read-only queries, presentation controls and explicit inspection for one Session.
#include "interaction-view/schema/target.hpp"
#include "skb3/service/reader.hpp"
#include "skb3/service/writer.hpp"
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
#include "projection/projection.hpp"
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
#include "session/presentation.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "board-view/schema/notice.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>

namespace neon {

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
    Reader r(bytes);
    r.read_header(serakki::skb3::message::Kind::query);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();

    if (raw_op < 64 || raw_op > 72) {
        r.require_complete();
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown query operation.");
    }
    const auto op = static_cast<QueryOperation>(raw_op);

    switch (op) {
    case QueryOperation::checkpoint_save: {
        r.require_complete();
        w.begin(serakki::skb3::message::Kind::query);
        w.varint(static_cast<std::uint64_t>(op));
        serakki::skb3::checkpoint::write(w, runtime_, seq_, rng_.words());
        return;
    }
    case QueryOperation::publication_context: {
        r.require_complete();
        w.begin(serakki::skb3::message::Kind::query);
        w.varint(static_cast<std::uint64_t>(op));
        serakki::skb3::publication::context::write(w, runtime_, pres_, seq_);
        return;
    }
    case QueryOperation::publication_read: {
        const auto prev = serakki::skb3::board::observation::read(r);
        serakki::skb3::publication::write(w, {pres_, proj_, move_, runtime_, prev ? &*prev : nullptr, seq_, simple_mode_});
        return;
    }
    case QueryOperation::board_read: {
        const Identity sp_id = r.read_bool() ? r.safe_int(true) : runtime_.current_space();
        r.require_complete();
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        const bool found = runtime_.spaces().find(sp_id) != kNoSlot;
        w.bool_val(found);
        if (found) serakki::skb3::board::write(w, proj_.build_board(runtime_, sp_id), pres_.epoch(), {});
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
        const Identity owner = r.safe_int(true);
        r.require_complete();
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        serakki::skb3::production::status::write(w, runtime_, owner, proj_, alloc_);
        return;
    }
    case QueryOperation::studio_board_text: {
        const Identity sp_id = r.read_bool() ? r.safe_int(true) : runtime_.current_space();
        r.require_complete();
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        serakki::skb3::board::text::write(w, runtime_, sp_id);
        return;
    }
    case QueryOperation::studio_inspect_state: {
        const std::uint8_t focus_kind = r.u8();
        if (focus_kind == 0U) {
            r.require_complete();
            serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
            w.u8(0);
            serakki::skb3::state::write(w, runtime_, true);
        } else if (focus_kind == 1U) {
            const Identity item_id = r.safe_int(true);
            r.require_complete();
            serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::query, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
            serakki::skb3::item::inspection::write(w, runtime_, item_id);
        } else {
            r.fail();
            r.require_complete();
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
    Reader r(bytes);
    r.read_header(serakki::skb3::message::Kind::control);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();

    if (raw_op < 128 || raw_op > 131) {
        r.require_complete();
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown control operation.");
    }
    const auto op = static_cast<ControlOperation>(raw_op);

    switch (op) {
    case ControlOperation::view_set: {
        const std::uint64_t rev = r.safe_int(false);
        std::optional<std::uint64_t> obs;
        if (r.read_bool()) obs = r.safe_int(false);
        std::optional<std::uint64_t> watch;
        Identity target = 0;
        if (r.read_bool()) {
            watch = r.safe_int(false);
            target = r.safe_int(true);
        }
        r.require_complete();
        if (obs && *obs > rev) bad_msg("boardObservationRevision exceeds viewRevision.");
        pres_.set_selection(rev, obs, watch, target, seq_);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        w.varint(pres_.revision());
        return;
    }
    case ControlOperation::interaction_target: {
        const std::uint64_t id = r.safe_int(false);
        const std::uint64_t rev = r.safe_int(false);
        std::optional<serakki::interaction::view::Target> tgt;
        if (r.read_bool()) tgt = serakki::skb3::drop::read_target(r);
        r.require_complete();
        pres_.set_target(id, rev, std::move(tgt));
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        return;
    }
    case ControlOperation::publication_consume: {
        const std::uint64_t through = r.safe_int(false);
        const std::uint64_t rev = r.safe_int(false);
        const std::uint64_t reset_rev = r.safe_int(false);
        std::optional<std::uint64_t> nav_seq;
        if (r.read_bool()) nav_seq = r.safe_int(false);
        r.require_complete();
        if (through > seq_ || rev > pres_.revision() || reset_rev > pres_.reset_revision())
            bad_msg("Publication consume exceeds engine state.");
        if (nav_seq && *nav_seq > through) bad_msg("navigationSequence exceeds throughSequence.");
        pres_.consume(through, rev, reset_rev, nav_seq);
        serakki::skb3::reply::begin(
            w, serakki::skb3::message::Kind::control, static_cast<std::uint64_t>(op), seq_, runtime_.identity_cursor()
        );
        w.bool_val(pres_.pending());
        return;
    }
    case ControlOperation::publication_reset: {
        r.require_complete();
        pres_.reset();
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
