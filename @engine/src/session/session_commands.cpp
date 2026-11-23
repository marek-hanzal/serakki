// long-file: 331 lines; decodes commands and routes them inside the Session transaction.
#include "interaction/fn/cancel.hpp"
#include "interaction/fn/drop.hpp"
#include "interaction/fn/start.hpp"
#include "skb3-command/schema/operation.hpp"
#include "session/schema/draft.hpp"
#include "session/session.hpp"
#include "drop/fn/execute.hpp"
#include "drop/schema/command.hpp"
#include "drop/schema/exact_command.hpp"
#include "drop/schema/semantic_command.hpp"
#include "error/failure.hpp"
#include "game-start/fn/execute.hpp"
#include "item-activate/fn/board.hpp"
#include "item-activate/fn/ui.hpp"
#include "item-hold/fn/acquire.hpp"
#include "item-hold/fn/release.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-relocate/fn/execute.hpp"
#include "item-relocate/schema/result.hpp"
#include "item-remove/fn/execute.hpp"
#include "item-remove/schema/result.hpp"
#include "item-spawn/fn/execute.hpp"
#include "item-spawn/schema/result.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/cancel.hpp"
#include "job/fn/start.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "production-control/fn/cancel.hpp"
#include "production-control/fn/start.hpp"
#include "receive/fn/execute.hpp"
#include "receive/schema/command.hpp"
#include "receive/schema/result.hpp"
#include "item-reference/schema/reference.hpp"
#include "item-reference/schema/board.hpp"
#include "drop/fn/read.hpp"
#include "item-reference/fn/read.hpp"
#include "skb3-command/fn/read_origin.hpp"
#include "receive/fn/read.hpp"
#include "simulation/fn/advance.hpp"
#include "space-navigation/fn/select.hpp"
#include "space-reset/fn/execute.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/result.hpp"
#include "interaction-view/fn/read.hpp"
#include "interaction-view/schema/target.hpp"
#include "skb3-command/schema/origin.hpp"
#include "board-location/fn/read.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <variant>

namespace serakki {
namespace skb3 {
struct Reader;
}  // namespace skb3
}  // namespace serakki

namespace neon {

namespace wire = serakki::skb3;

using serakki::skb3::Reader;
using serakki::skb3::command::Operation;
using serakki::item::reference::Reference;
using serakki::skb3::command::Origin;
using serakki::command::result::CommandResult;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::uid::Uid;
using serakki::session::Draft;

namespace {

[[noreturn]] void bad_msg(const char *msg) {
    throw Failure(WireErrorCode::invalid_message, msg);
}

void check_non_ui_origin(Origin k) {
    if (k != Origin::tool && k != Origin::board_bare) bad_msg("Invalid origin kind.");
}

void check_ui_origin(Origin k) {
    if (k == Origin::board_bare) bad_msg("Invalid UI origin kind.");
}

void check_production_control_origin(Origin origin) {
    check_ui_origin(origin);
    if (origin == Origin::tool) bad_msg("UI production command requires UI origin.");
}

serakki::item::reference::Board read_production_owner(Reader &reader) noexcept {
    return {
        .id = wire::reader::safe_int(reader, true),
        .def_uid = wire::reader::uid(reader),
        .location = serakki::board::location::skb3::read(reader),
    };
}

} // namespace

CommandResult Session::dispatch_command(Operation op, Reader &r, Draft &draft) {
    switch (op) {
    case Operation::ui_item_activate:
    case Operation::ui_production_start:
    case Operation::ui_production_cancel_job:
    case Operation::ui_interaction_start:
    case Operation::ui_interaction_cancel:
    case Operation::ui_interaction_execute:
        return dispatch_ui_command(op, r, draft);

    case Operation::session_preferences: {
        const bool simple_mode = wire::reader::boolean(r);
        require_wire_complete(r);
        draft.simple_mode = simple_mode;
        return std::monostate{};
    }
    case Operation::world_set_time: {
        const auto time_of_day_ms = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        const auto time = serakki::clock::admit(time_of_day_ms);
        if (!time) throw Failure(WireErrorCode::invalid_runtime, "World time out of range.");
        runtime_.set_time(*time);
        return std::monostate{};
    }
    case Operation::game_start: {
        require_wire_complete(r);
        serakki::game::start::execute(runtime_, records_);
        return std::monostate{};
    }
    case Operation::item_spawn: {
        const Uid item_uid = wire::reader::uid(r);
        std::optional<BoardLocation> origin;
        if (wire::reader::boolean(r)) origin = serakki::board::location::skb3::read(r);
        require_wire_complete(r);
        return serakki::item::spawn::execute(
            runtime_, records_, item_uid, origin, draft.random, placement_scratch_
        );
    }
    case Operation::interaction_hold: {
        const serakki::item::reference::Board item_reference{
            .id = wire::reader::safe_int(r, true),
            .def_uid = wire::reader::uid(r),
            .location = serakki::board::location::skb3::read(r),
        };
        require_wire_complete(r);
        return serakki::item::hold::acquire(runtime_, item_reference);
    }
    case Operation::interaction_release: {
        const serakki::item::hold::Hold hold{
            .item_id = wire::reader::safe_int(r, true),
            .hold_id = wire::reader::safe_int(r, true),
        };
        require_wire_complete(r);
        (void)serakki::item::hold::release(runtime_, hold);
        return std::monostate{};
    }
    case Operation::item_remove: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Reference ref = serakki::item::reference::skb3::read(r);
        require_wire_complete(r);
        if ((origin != Origin::tool && origin != Origin::board_ui) || (origin == Origin::tool) != ref.exact)
            bad_msg("Removal reference does not match origin.");
        return serakki::item::remove::execute(runtime_, records_, ref);
    }
    case Operation::space_select: {
        const Identity space = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        serakki::space::navigation::select(runtime_, space);
        return std::monostate{};
    }
    case Operation::item_relocate: {
        const Identity item = wire::reader::safe_int(r, true);
        const BoardLocation destination = serakki::board::location::skb3::read(r);
        require_wire_complete(r);
        return serakki::item::relocate::execute(runtime_, records_, item, destination);
    }
    case Operation::space_reset: {
        const Identity space = wire::reader::safe_int(r, true);
        const Uid definition_uid = wire::reader::uid(r);
        require_wire_complete(r);
        serakki::space::reset::execute(runtime_, records_, space, definition_uid);
        return std::monostate{};
    }
    case Operation::production_start: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Identity owner_id = wire::reader::safe_int(r, true);
        const Uid recipe_uid = wire::reader::uid(r);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        return serakki::job::start(runtime_, records_, owner_id, recipe_uid, condition_scratch_, input_scratch_);
    }
    case Operation::item_activate: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Reference item_reference = serakki::item::reference::skb3::read(r);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        if (item_reference.exact) bad_msg("Activation requires Board reference.");
        return serakki::item::activate::board(runtime_, records_, item_reference, condition_scratch_, input_scratch_);
    }
    case Operation::production_cancel_job: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Identity owner_id = wire::reader::safe_int(r, true);
        const Identity job_id = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        check_non_ui_origin(origin);
        return serakki::job::cancel(runtime_, records_, owner_id, job_id);
    }
    case Operation::simulation_advance: {
        const std::uint64_t steps = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        if (steps > 6000) bad_msg("Simulation advancement exceeds 6000 steps.");
        serakki::simulation::advance(
            runtime_, records_, draft.random, steps, simulation_scratch_, outcome_scratch_, input_scratch_
        );
        return serakki::command::result::AdvanceResult{steps, steps * kStepMs};
    }
    case Operation::interaction_drop: {
        const std::uint8_t kind = wire::reader::u8(r);
        serakki::drop::Command command;
        if (kind == 0U) {
            const Identity hold = wire::reader::boolean(r) ? wire::reader::safe_int(r, true) : 0;
            command = serakki::drop::skb3::read_semantic(r, hold);
        } else if (kind == 1U) {
            command = serakki::drop::skb3::read_exact(r);
        } else {
            wire::reader::fail(r);
        }
        require_wire_complete(r);
        return serakki::drop::execute(
            runtime_, records_, command, draft.random, outcome_scratch_, input_scratch_
        );
    }
    case Operation::internal_apply_receive: {
        const auto command = serakki::receive::skb3::read(r);
        require_wire_complete(r);
        return serakki::receive::execute(
            runtime_, records_, command, draft.random, outcome_scratch_, input_scratch_
        );
    }
    }
    require_wire_complete(r);
    throw Failure(WireErrorCode::unsupported_operation, "Unknown command operation.");
}

CommandResult Session::dispatch_ui_command(Operation op, Reader &r, Draft &draft) {
    switch (op) {
    case Operation::ui_item_activate: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Reference item_reference = serakki::item::reference::skb3::read(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (item_reference.exact) bad_msg("UI activation requires semantic identity.");
        return serakki::item::activate::ui(runtime_, records_, item_reference, condition_scratch_, input_scratch_);
    }
    case Operation::ui_production_start: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const auto owner = read_production_owner(r);
        const Uid recipe_uid = wire::reader::uid(r);
        require_wire_complete(r);
        check_production_control_origin(origin);
        return serakki::production::control::start(
            runtime_, records_, owner, recipe_uid, condition_scratch_, input_scratch_
        );
    }
    case Operation::ui_production_cancel_job: {
        const Origin origin = serakki::skb3::command::read_origin(r);
        const auto owner = read_production_owner(r);
        const Identity job_id = wire::reader::safe_int(r, true);
        require_wire_complete(r);
        check_production_control_origin(origin);
        return serakki::production::control::cancel(runtime_, records_, owner, job_id, condition_scratch_);
    }
    case Operation::ui_interaction_start: {
        const std::uint64_t interaction_id = wire::reader::safe_int(r, false);
        const Origin origin = serakki::skb3::command::read_origin(r);
        const Reference ref = serakki::item::reference::skb3::read(r);
        require_wire_complete(r);
        check_ui_origin(origin);
        if (ref.exact) bad_msg("Interaction start requires semantic identity.");
        return serakki::interaction::start(
            runtime_, interaction_, draft.interaction, interaction_id, {ref.item, ref.definition, ref.location}
        );
    }
    case Operation::ui_interaction_cancel: {
        const std::uint64_t interaction_id = wire::reader::safe_int(r, false);
        require_wire_complete(r);
        serakki::interaction::cancel(runtime_, interaction_, draft.interaction, interaction_id);
        return std::monostate{};
    }
    case Operation::ui_interaction_execute: {
        const std::uint8_t kind = wire::reader::u8(r);
        serakki::drop::Command command;
        if (kind == 0U) {
            const std::uint64_t interaction_id = wire::reader::safe_int(r, false);
            const auto target = serakki::interaction::view::skb3::read(r);
            require_wire_complete(r);
            command = serakki::interaction::drop(interaction_, draft.interaction, interaction_id, target);
        } else if (kind == 1U) {
            const Origin origin = serakki::skb3::command::read_origin(r);
            command = serakki::drop::skb3::read_semantic(r, 0);
            require_wire_complete(r);
            check_ui_origin(origin);
        } else if (kind == 2U) {
            command = serakki::drop::skb3::read_exact(r);
            require_wire_complete(r);
        } else {
            wire::reader::fail(r);
            require_wire_complete(r);
        }
        return serakki::drop::execute(
            runtime_, records_, command, draft.random, outcome_scratch_, input_scratch_
        );
    }
    default:
        throw Failure(WireErrorCode::unsupported_operation, "Unknown UI command.");
    }
}

} // namespace neon
