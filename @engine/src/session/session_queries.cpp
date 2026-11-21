// long-file: 376 lines; cohesive SKB2 query, control, and world integrity inspection router.
#include "session/session.hpp"
#include "error/failure.hpp"
#include "protocol/world_writer.hpp"
#include "admission/admission.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "kernel/clock.hpp"
#include "kernel/random.hpp"
#include "kernel/types.hpp"
#include "movement/movement.hpp"
#include "projection/projection.hpp"
#include "protocol/skb2.hpp"
#include "protocol/skb2_reader.hpp"
#include "protocol/skb2_writer.hpp"
#include "session/presentation.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <algorithm>
#include <cmath>
#include <initializer_list> // IWYU pragma: keep
#include <stdexcept>
#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace neon {

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void check_keys(Skb2Val v, std::initializer_list<std::string_view> allowed) {
    if (!v.is_object()) bad_msg("Expected object.");
    for (const auto f : v) {
        if (std::ranges::find(allowed, f.key()) == allowed.end()) bad_msg("Unknown field.");
    }
}

Identity read_int(Skb2Val v, bool positive = false) {
    if (!v.is_number()) bad_msg("Expected integer.");
    const double d = v.as_number();
    if (!std::isfinite(d) || d < (positive ? 1.0 : 0.0) || d > static_cast<double>(kMaxSafeInt) ||
        std::floor(d) != d)
        bad_msg("Integer out of range.");
    return static_cast<Identity>(d);
}

DefUid read_uid(Skb2Val v) {
    const auto n = read_int(v, true);
    if (n > UINT32_MAX) bad_msg("UID out of u32 range.");
    return static_cast<DefUid>(n);
}

BoardLoc read_loc(Skb2Val v) {
    check_keys(v, {"space", "position"});
    const Skb2Val pos = v.at("position");
    check_keys(pos, {"x", "y"});
    return {read_int(v.at("space"), true), read_int(pos.at("x")), read_int(pos.at("y"))};
}

InteractionTargetView read_target(Skb2Val v) {
    check_keys(v, {"kind", "location", "occupant"});
    if (v.at("kind").as_string() != "slot") bad_msg("Interaction target requires slot.");
    InteractionTargetView res{read_loc(v.at("location")), {}};
    const Skb2Val occ = v.at("occupant");
    if (!occ.is_null()) {
        check_keys(occ, {"itemId", "itemUid"});
        res.occupant = SemanticDropOccupant{read_int(occ.at("itemId"), true), read_uid(occ.at("itemUid"))};
    }
    return res;
}

template <typename Enum>
Enum read_op(Skb2Val req) {
    const double d = req.at("op").as_number();
    if (!(d >= 0.0 && d <= 255.0) || std::trunc(d) != d) bad_msg("Invalid op code.");
    return static_cast<Enum>(static_cast<std::uint8_t>(d));
}

} // namespace

void Session::write_snapshot(Skb2Writer &w, bool include_hold) const {
    w.begin_value();
    w.object(4);
    w.field("sequence", seq_);
    w.field("identityCursor", world_.identity_cursor());
    w.key("random");
    w.array(4);
    for (std::uint32_t word : rng_.words()) w.int_val(word);
    w.key("state");
    write_world_state(w, world_, include_hold);
}

void Session::write_session_view(Skb2Writer &w) const {
    DefUid def_uid = 0;
    if (const Slot sp = world_.find_space(world_.current_space()); sp != kNoSlot) {
        def_uid = cfg_->space(world_.space(sp).active_def).uid;
    }
    w.object(6);
    w.field("worldTime", world_.time().minutes());
    w.field("currentSpace", world_.current_space());
    w.field("currentSpaceUid", def_uid);
    if (world_.playlist_uid())
        w.field("currentPlaylistUid", world_.playlist_uid());
    else
        w.field("currentPlaylistUid", nullptr);
    w.field("entrySeen", world_.entry_seen());
    w.key("cheats");
    w.object(3);
    w.field("enabled", cheats_);
    w.field("everEnabled", world_.cheats_ever_enabled());
    w.field("speedUpGameplay", world_.speed_up());
}

void Session::write_context(Skb2Writer &w) const {
    w.begin_value();
    w.object(7);
    w.field("readSequence", seq_);
    w.field("identityCursor", world_.identity_cursor());
    w.field("hasBoardFacts", pres_.has_board_facts());
    w.key("session");
    write_session_view(w);
    w.field("boardEpoch", pres_.epoch());
    w.key("detail");
    pres_.write_detail_context(w);
    w.key("population");
    w.object(3);
    w.field("items", static_cast<std::uint64_t>(world_.item_count()));
    w.field("jobs", static_cast<std::uint64_t>(world_.job_count()));
    w.field("initializedSpaces", static_cast<std::uint64_t>(world_.space_count()));
}

void Session::begin_read_reply(Skb2Writer &w) const {
    w.begin_value();
    w.object(3);
    w.field("readSequence", seq_);
    w.field("identityCursor", world_.identity_cursor());
    w.key("value");
}

void Session::handle_query(Skb2Val request, Skb2Writer &w) try {
    check_keys(request, {"op", "payload"});
    const auto op = read_op<skb2::QueryOp>(request);
    const Skb2Val payload = request.at("payload");

    if (op == skb2::QueryOp::checkpoint_save) {
        check_keys(payload, {});
        write_snapshot(w, false); // Durable save omits ephemeral holds!
        return;
    }
    if (op == skb2::QueryOp::publication_context) {
        check_keys(payload, {});
        write_context(w);
        return;
    }
    if (op == skb2::QueryOp::publication_read) {
        check_keys(payload, {"previousBoard"});
        const Skb2Val pv = payload.at("previousBoard");
        std::optional<Presentation::ObservedBoard> prev;
        if (!pv.is_null()) {
            prev.emplace(Presentation::ObservedBoard{
                read_int(pv.at("boardEpoch")),
                read_int(pv.at("space"), true),
                {},
            });
            const Skb2Val actors = pv.at("actors");
            if (!actors.is_array()) bad_msg("previousBoard.actors must be array.");
            prev->actors.reserve(actors.size());
            for (const auto a : actors) {
                if (!a.is_array() || a.size() != 3) bad_msg("previousBoard actor tuple invalid.");
                prev->actors.push_back({read_int(a.elem(0), true), read_uid(a.elem(1)), read_uid(a.elem(2))});
            }
        }
        w.begin_value();
        w.object(7);
        w.field("readSequence", seq_);
        w.field("viewRevision", pres_.revision());
        w.field("simulationStep", pres_.steps());
        w.field("reset", pres_.reset_pending());
        w.field("resetRevision", pres_.reset_revision());
        w.key("liveCurrentSpaceChanged");
        if (const auto nav = pres_.navigation()) {
            w.object(nav->initialized ? 2 : 1);
            w.field("sequence", nav->sequence);
            if (nav->initialized) w.field("initialized", true);
        } else {
            w.null_val();
        }
        w.key("view");
        pres_.write_projection(w, proj_, world_, prev ? &*prev : nullptr, simple_mode_);
        return;
    }

    begin_read_reply(w);
    switch (op) {
    case skb2::QueryOp::board_read: {
        check_keys(payload, {"space"});
        const Identity sp_id = payload.contains("space") ? read_int(payload.at("space"), true)
                                                         : world_.current_space();
        const bool found = world_.find_space(sp_id) != kNoSlot;
        w.object(found ? 2U : 1U);
        w.field("kind", found ? "ready" : "not-found");
        if (found) {
            w.key("board");
            ProjectionService::write_board(w, proj_.build_board(world_, sp_id), pres_.epoch(), {});
        }
        break;
    }
    case skb2::QueryOp::studio_instances: {
        check_keys(payload, {"itemIds", "itemUid", "itemUids", "space"});
        InstanceFilter filter{};
        if (const auto ids = payload.find("itemIds")) {
            if (!ids->is_array() || ids->size() == 0 || ids->size() > 200)
                bad_msg("itemIds requires 1..200 entries.");
            filter.items.reserve(ids->size());
            for (const auto e : *ids) filter.items.push_back(read_int(e, true));
        }
        if (const auto uids = payload.find("itemUids")) {
            if (!uids->is_array() || uids->size() == 0 || uids->size() > 200)
                bad_msg("itemUids requires 1..200 entries.");
            filter.definitions.reserve(uids->size());
            for (const auto e : *uids) filter.definitions.push_back(read_uid(e));
        }
        if (const auto d = payload.find("itemUid")) filter.definition = read_uid(*d);
        if (const auto s = payload.find("space")) filter.space = read_int(*s, true);
        proj_.write_instances(w, world_, filter);
        break;
    }
    case skb2::QueryOp::studio_production_status: {
        check_keys(payload, {"ownerItemId"});
        proj_.write_production_status(w, world_, read_int(payload.at("ownerItemId"), true));
        break;
    }
    case skb2::QueryOp::studio_board_text: {
        check_keys(payload, {"space"});
        const Identity sp_id = payload.contains("space") ? read_int(payload.at("space"), true)
                                                         : world_.current_space();
        proj_.write_board_text(w, world_, sp_id);
        break;
    }
    case skb2::QueryOp::studio_inspect_state: {
        check_keys(payload, {"focus"});
        const Skb2Val focus = payload.at("focus");
        const auto kind = focus.at("kind").as_string();
        if (kind == "world") {
            check_keys(focus, {"kind"});
            w.object(2);
            w.field("kind", "world");
            w.key("value");
            write_world_state(w, world_, true);
        } else if (kind == "item") {
            check_keys(focus, {"kind", "itemId"});
            proj_.write_inspect_item(w, world_, read_int(focus.at("itemId"), true));
        } else {
            bad_msg("Unknown diagnostic focus.");
        }
        break;
    }
    case skb2::QueryOp::checkpoint_validate: {
        check_keys(payload, {"checkpoint"});
        (void)admit_checkpoint(payload.at("checkpoint"), *cfg_);
        w.object(0);
        break;
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown query operation.");
    }
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid query value.");
}

void Session::handle_control(Skb2Val request, Skb2Writer &w) try {
    check_keys(request, {"op", "payload"});
    const auto op = read_op<skb2::ControlOp>(request);
    const Skb2Val payload = request.at("payload");

    std::variant<std::monostate, std::uint64_t, bool> reply;
    switch (op) {
    case skb2::ControlOp::view_set: {
        check_keys(payload, {"viewRevision", "boardObservationRevision", "detail"});
        const std::uint64_t rev = read_int(payload.at("viewRevision"));
        std::optional<std::uint64_t> obs;
        std::optional<std::uint64_t> watch;
        Identity target = 0;
        const Skb2Val board = payload.at("boardObservationRevision");
        if (!board.is_null()) {
            obs = read_int(board);
            if (*obs > rev) bad_msg("boardObservationRevision exceeds viewRevision.");
        }
        const Skb2Val detail = payload.at("detail");
        if (!detail.is_null()) {
            check_keys(detail, {"watchId", "target"});
            watch = read_int(detail.at("watchId"));
            const Skb2Val tgt = detail.at("target");
            check_keys(tgt, {"kind", "itemId"});
            if (tgt.at("kind").as_string() != "instance") bad_msg("Unknown detail target kind.");
            target = read_int(tgt.at("itemId"), true);
        }
        pres_.set_selection(rev, obs, watch, target, seq_);
        reply = pres_.revision();
        break;
    }
    case skb2::ControlOp::interaction_target: {
        check_keys(payload, {"interactionId", "targetRevision", "target"});
        const std::uint64_t id = read_int(payload.at("interactionId"));
        const std::uint64_t rev = read_int(payload.at("targetRevision"));
        const Skb2Val tgt = payload.at("target");
        pres_.set_target(id, rev, tgt.is_null() ? std::nullopt : std::optional{read_target(tgt)});
        break;
    }
    case skb2::ControlOp::publication_consume: {
        check_keys(payload, {"throughSequence", "viewRevision", "resetRevision", "navigationSequence"});
        const std::uint64_t through = read_int(payload.at("throughSequence"));
        const std::uint64_t rev = read_int(payload.at("viewRevision"));
        const std::uint64_t reset_rev = read_int(payload.at("resetRevision"));
        if (through > seq_ || rev > pres_.revision() || reset_rev > pres_.reset_revision())
            bad_msg("Publication consume exceeds engine state.");
        const Skb2Val nav = payload.at("navigationSequence");
        std::optional<std::uint64_t> nav_seq;
        if (!nav.is_null()) {
            nav_seq = read_int(nav);
            if (*nav_seq > through) bad_msg("navigationSequence exceeds throughSequence.");
        }
        pres_.consume(through, rev, reset_rev, nav_seq);
        reply = pres_.pending();
        break;
    }
    case skb2::ControlOp::publication_reset: {
        check_keys(payload, {});
        pres_.reset();
        break;
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown control operation.");
    }

    begin_read_reply(w);
    w.object(std::holds_alternative<std::monostate>(reply) ? 0U : 1U);
    if (const auto *rev = std::get_if<std::uint64_t>(&reply))
        w.field("viewRevision", *rev);
    else if (const auto *pend = std::get_if<bool>(&reply))
        w.field("pending", *pend);
} catch (const Failure &) {
    throw;
} catch (const std::invalid_argument &) {
    bad_msg("Invalid control value.");
}

void Session::write_world_inspection(Skb2Writer &w) const {
    std::optional<Failure> err;
    try {
        inspect_world_invariants(world_);
    } catch (const Failure &f) {
        err = f;
    }
    w.begin_value();
    w.object(err ? 3U : 2U);
    w.field("engine", "engine-neon");
    w.field("worldIntegrity", !err);
    if (err) {
        w.key("worldIntegrityError");
        w.val_failure(*err);
    }
}

} // namespace neon
