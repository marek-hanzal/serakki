// long-file: 330 lines; Session owns routing and SKB3 replies for queries, controls and explicit inspection.
#include "session/session.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "checkpoint/fn/read_checkpoint.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "projection/projection.hpp"
#include "protocol/skb3.hpp"
#include "protocol/skb3_reader.hpp"
#include "protocol/skb3_writer.hpp"
#include "skb3-failure/fn/write.hpp"
#include "skb3-state/fn/write.hpp"
#include "session/presentation.hpp"
#include "runtime-index/fn/validate.hpp"
#include "runtime-state/fn/capture.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>
#include <utility>

namespace neon {

using serakki::identity::Identity;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

InteractionTargetView read_target(Skb3Reader &r) noexcept {
    InteractionTargetView res{r.read_loc(), {}};
    if (r.read_bool()) {
        res.occupant = SemanticDropOccupant{r.safe_int(true), r.uid()};
    }
    return res;
}

} // namespace

/** Durable checkpoint: ephemeral interaction holds never enter a save. */
void Session::write_checkpoint_body(Skb3Writer &w) const {
    w.varint(seq_);
    w.varint(runtime_.identity_cursor());
    for (std::uint32_t word : rng_.words()) w.varint(word);
    serakki::skb3::state::write(w, runtime_, false);
}

void Session::write_context(Skb3Writer &w) const {
    serakki::uid::Uid def_uid = 0;
    if (const serakki::slot::Slot sp = runtime_.spaces().find(runtime_.current_space()); sp != kNoSlot) {
        def_uid = cfg_->space(runtime_.spaces()[sp].active_def).uid;
    }
    w.varint(seq_);
    w.varint(runtime_.identity_cursor());
    w.u8(pres_.has_board_facts() ? 1U : 0U);
    w.varint(runtime_.time().milliseconds);
    w.varint(runtime_.current_space());
    w.varint(def_uid);
    w.opt_varint(runtime_.playlist_uid() ? std::optional<std::uint64_t>{runtime_.playlist_uid()} : std::nullopt);
    w.varint(pres_.epoch());
    pres_.write_detail_context(w);
    w.varint(static_cast<std::uint64_t>(runtime_.items().count()));
    w.varint(static_cast<std::uint64_t>(runtime_.jobs().count()));
    w.varint(static_cast<std::uint64_t>(runtime_.spaces().count()));
}

void Session::begin_read_reply(Skb3Writer &w, skb3::QueryOp op) const {
    w.begin(skb3::MessageKind::query);
    w.varint(static_cast<std::uint64_t>(op));
    w.varint(seq_);
    w.varint(runtime_.identity_cursor());
}

void Session::handle_query(std::string_view bytes, Skb3Writer &w) try {
    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::query);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();

    if (raw_op < 64 || raw_op > 72) {
        r.require_complete();
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown query operation.");
    }
    const auto op = static_cast<skb3::QueryOp>(raw_op);

    switch (op) {
    case skb3::QueryOp::checkpoint_save: {
        r.require_complete();
        w.begin(skb3::MessageKind::query);
        w.varint(static_cast<std::uint64_t>(op));
        write_checkpoint_body(w);
        return;
    }
    case skb3::QueryOp::publication_context: {
        r.require_complete();
        w.begin(skb3::MessageKind::query);
        w.varint(static_cast<std::uint64_t>(op));
        write_context(w);
        return;
    }
    case skb3::QueryOp::publication_read: {
        std::optional<Presentation::ObservedBoard> prev;
        if (r.read_bool()) {
            const std::uint64_t epoch = r.safe_int(false);
            const Identity space = r.safe_int(true);
            const std::size_t n = r.count(3);
            if (r.failed()) r.require_complete();
            prev.emplace(Presentation::ObservedBoard{epoch, space, {}});
            prev->actors.reserve(n);
            for (std::size_t i = 0; i < n; ++i) {
                prev->actors.push_back({r.safe_int(true), r.uid(), r.uid()});
            }
        }
        r.require_complete();

        w.begin(skb3::MessageKind::query);
        w.varint(static_cast<std::uint64_t>(op));
        w.varint(seq_);
        w.varint(pres_.revision());
        w.varint(pres_.steps());
        w.bool_val(pres_.reset_pending());
        w.varint(pres_.reset_revision());
        if (const auto nav = pres_.navigation()) {
            w.bool_val(true);
            w.varint(nav->sequence);
            w.bool_val(nav->initialized);
        } else {
            w.bool_val(false);
        }
        pres_.write_projection(w, proj_, runtime_, prev ? &*prev : nullptr, simple_mode_);
        return;
    }
    case skb3::QueryOp::board_read: {
        const Identity sp_id = r.read_bool() ? r.safe_int(true) : runtime_.current_space();
        r.require_complete();
        begin_read_reply(w, op);
        const bool found = runtime_.spaces().find(sp_id) != kNoSlot;
        w.bool_val(found);
        if (found) ProjectionService::write_board(w, proj_.build_board(runtime_, sp_id), pres_.epoch(), {});
        return;
    }
    case skb3::QueryOp::studio_instances: {
        InstanceFilter filter{};
        bool invalid_count = false;
        if (r.read_bool()) {
            const std::size_t n = r.count(1);
            if (r.failed()) r.require_complete();
            if (n == 0 || n > 200) invalid_count = true;
            filter.items.reserve(n);
            for (std::size_t i = 0; i < n; ++i) filter.items.push_back(r.safe_int(true));
        }
        if (r.read_bool()) filter.definition = r.uid();
        if (r.read_bool()) {
            const std::size_t n = r.count(1);
            if (r.failed()) r.require_complete();
            if (n == 0 || n > 200) invalid_count = true;
            filter.definitions.reserve(n);
            for (std::size_t i = 0; i < n; ++i) filter.definitions.push_back(r.uid());
        }
        if (r.read_bool()) filter.space = r.safe_int(true);
        r.require_complete();
        if (invalid_count) bad_msg("Filter array requires 1..200 entries.");
        begin_read_reply(w, op);
        proj_.write_instances(w, runtime_, filter);
        return;
    }
    case skb3::QueryOp::studio_production_status: {
        const Identity owner = r.safe_int(true);
        r.require_complete();
        begin_read_reply(w, op);
        proj_.write_production_status(w, runtime_, owner);
        return;
    }
    case skb3::QueryOp::studio_board_text: {
        const Identity sp_id = r.read_bool() ? r.safe_int(true) : runtime_.current_space();
        r.require_complete();
        begin_read_reply(w, op);
        proj_.write_board_text(w, runtime_, sp_id);
        return;
    }
    case skb3::QueryOp::studio_inspect_state: {
        const std::uint8_t focus_kind = r.u8();
        if (focus_kind == 0U) {
            r.require_complete();
            begin_read_reply(w, op);
            w.u8(0);
            serakki::skb3::state::write(w, runtime_, true);
        } else if (focus_kind == 1U) {
            const Identity item_id = r.safe_int(true);
            r.require_complete();
            begin_read_reply(w, op);
            proj_.write_inspect_item(w, runtime_, item_id);
        } else {
            r.fail();
            r.require_complete();
        }
        return;
    }
    case skb3::QueryOp::checkpoint_validate: {
        (void)serakki::checkpoint::read_checkpoint(r, *cfg_);
        begin_read_reply(w, op);
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid query value.");
}

void Session::handle_control(std::string_view bytes, Skb3Writer &w) try {
    Skb3Reader r(bytes);
    r.read_header(skb3::MessageKind::control);
    const std::uint64_t raw_op = r.varint();
    if (r.failed()) r.require_complete();

    if (raw_op < 128 || raw_op > 131) {
        r.require_complete();
        if (raw_op > 255) bad_msg("Invalid op code.");
        throw Failure(WireErrorCode::unsupported_operation, "Unknown control operation.");
    }
    const auto op = static_cast<skb3::ControlOp>(raw_op);

    switch (op) {
    case skb3::ControlOp::view_set: {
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
        w.begin(skb3::MessageKind::control);
        w.varint(static_cast<std::uint64_t>(op));
        w.varint(seq_);
        w.varint(runtime_.identity_cursor());
        w.varint(pres_.revision());
        return;
    }
    case skb3::ControlOp::interaction_target: {
        const std::uint64_t id = r.safe_int(false);
        const std::uint64_t rev = r.safe_int(false);
        std::optional<InteractionTargetView> tgt;
        if (r.read_bool()) tgt = read_target(r);
        r.require_complete();
        pres_.set_target(id, rev, std::move(tgt));
        w.begin(skb3::MessageKind::control);
        w.varint(static_cast<std::uint64_t>(op));
        w.varint(seq_);
        w.varint(runtime_.identity_cursor());
        return;
    }
    case skb3::ControlOp::publication_consume: {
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
        w.begin(skb3::MessageKind::control);
        w.varint(static_cast<std::uint64_t>(op));
        w.varint(seq_);
        w.varint(runtime_.identity_cursor());
        w.bool_val(pres_.pending());
        return;
    }
    case skb3::ControlOp::publication_reset: {
        r.require_complete();
        pres_.reset();
        w.begin(skb3::MessageKind::control);
        w.varint(static_cast<std::uint64_t>(op));
        w.varint(seq_);
        w.varint(runtime_.identity_cursor());
        return;
    }
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid control value.");
}

void Session::inspect(Skb3Writer &writer) const {
    std::optional<Failure> failure;
    try {
        serakki::runtime::state::validate(serakki::runtime::state::capture(runtime_), runtime_.config());
        serakki::runtime::index::validate(runtime_);
    } catch (const Failure &error) {
        failure = error;
    }
    writer.begin(skb3::MessageKind::inspection);
    writer.text("engine");
    writer.bool_val(!failure);
    writer.bool_val(failure.has_value());
    if (failure) serakki::skb3::failure::write(writer, *failure);
}

} // namespace neon
