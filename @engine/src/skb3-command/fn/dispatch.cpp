// long-file: 407 lines; decodes SKB3 command payloads and routes them inside the Session transaction.
#include "skb3-command/fn/dispatch.hpp"
#include "board-location/fn/read.hpp"
#include "board-location/schema/location.hpp"
#include "clock/fn/admit.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "command-result/schema/advance.hpp"
#include "command-result/schema/result.hpp"
#include "drop/fn/execute.hpp"
#include "drop/fn/read.hpp"
#include "drop/schema/command.hpp"
#include "drop/schema/exact_command.hpp"
#include "drop/schema/semantic_command.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "interaction-view/fn/read.hpp"
#include "interaction-view/schema/target.hpp"
#include "interaction/fn/cancel.hpp"
#include "interaction/fn/drop.hpp"
#include "interaction/fn/start.hpp"
#include "item-activate/fn/board.hpp"
#include "item-activate/fn/ui.hpp"
#include "item-hold/fn/acquire.hpp"
#include "item-hold/fn/release.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/fn/read.hpp"
#include "item-reference/schema/board.hpp"
#include "item-reference/schema/reference.hpp"
#include "item-relocate/fn/execute.hpp"
#include "item-relocate/schema/result.hpp"
#include "item-remove/fn/execute.hpp"
#include "item-remove/schema/result.hpp"
#include "item-spawn/fn/execute.hpp"
#include "item-spawn/schema/result.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/cancel.hpp"
#include "job/fn/start.hpp"
#include "production-control/fn/cancel.hpp"
#include "production-control/fn/start.hpp"
#include "receive/fn/execute.hpp"
#include "receive/fn/read.hpp"
#include "receive/schema/command.hpp"
#include "receive/schema/result.hpp"
#include "session/schema/draft.hpp"
#include "session/schema/session.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/fn/advance.hpp"
#include "skb3-command/fn/read_origin.hpp"
#include "skb3-command/fn/require_complete.hpp"
#include "skb3-command/schema/operation.hpp"
#include "skb3-command/schema/origin.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "space-navigation/fn/select.hpp"
#include "space-reset/fn/execute.hpp"
#include "start/fn/execute.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <variant>

namespace serakki::skb3::command {

    namespace wire = serakki::skb3;

    using serakki::command::result::CommandResult;
    using serakki::error::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::item::reference::Reference;
    using serakki::session::Draft;
    using serakki::session::Session;
    using serakki::simulation::kStepMs;
    using serakki::uid::Uid;
    using BoardLocation = serakki::board::location::Location;

    namespace {

        [[noreturn]] void invalid_message(const char *reason) {
            throw error::make(WireErrorCode::invalid_message, reason);
        }

        void check_non_ui_origin(Origin k) {
            if (k != Origin::tool && k != Origin::board_bare) {
                invalid_message("Invalid origin kind.");
            }
        }

        void check_ui_origin(Origin k) {
            if (k == Origin::board_bare) {
                invalid_message("Invalid UI origin kind.");
            }
        }

        void check_production_control_origin(Origin origin) {
            check_ui_origin(origin);
            if (origin == Origin::tool) {
                invalid_message("UI production command requires UI origin.");
            }
        }

        serakki::item::reference::Board read_production_owner(Reader &reader) noexcept {
            return {
                .id = wire::reader::safe_int(reader, true),
                .def_uid = wire::reader::uid(reader),
                .location = serakki::board::location::skb3::read(reader),
            };
        }

        CommandResult dispatch_ui(Session &session, Operation operation, Reader &input, Draft &draft) {
            switch (operation) {
            case Operation::ui_item_activate: {
                const Origin origin = serakki::skb3::command::read_origin(input);
                const Reference item_reference = serakki::item::reference::skb3::read(input);
                require_complete(input);
                check_ui_origin(origin);
                if (item_reference.exact) {
                    invalid_message("UI activation requires semantic identity.");
                }
                return serakki::item::activate::ui(
                    session,
                    session.records,
                    item_reference,
                    session.condition_scratch,
                    session.input_scratch
                );
            }
            case Operation::ui_production_start: {
                const Origin origin = serakki::skb3::command::read_origin(input);
                const auto owner = read_production_owner(input);
                const Uid recipe_uid = wire::reader::uid(input);
                require_complete(input);
                check_production_control_origin(origin);
                return serakki::production::control::start(
                    session,
                    session.records,
                    owner,
                    recipe_uid,
                    session.condition_scratch,
                    session.input_scratch
                );
            }
            case Operation::ui_production_cancel_job: {
                const Origin origin = serakki::skb3::command::read_origin(input);
                const auto owner = read_production_owner(input);
                const Identity job_id = wire::reader::safe_int(input, true);
                require_complete(input);
                check_production_control_origin(origin);
                return serakki::production::control::cancel(
                    session,
                    session.records,
                    owner,
                    job_id,
                    session.condition_scratch
                );
            }
            case Operation::ui_interaction_start: {
                const std::uint64_t interaction_id = wire::reader::safe_int(input, false);
                const Origin origin = serakki::skb3::command::read_origin(input);
                const Reference ref = serakki::item::reference::skb3::read(input);
                require_complete(input);
                check_ui_origin(origin);
                if (ref.exact) {
                    invalid_message("Interaction start requires semantic identity.");
                }
                return serakki::interaction::start(
                    session,
                    session.interaction,
                    draft.interaction,
                    interaction_id,
                    {ref.item, ref.definition, ref.location}
                );
            }
            case Operation::ui_interaction_cancel: {
                const std::uint64_t interaction_id = wire::reader::safe_int(input, false);
                require_complete(input);
                serakki::interaction::cancel(session, session.interaction, draft.interaction, interaction_id);
                return std::monostate{};
            }
            case Operation::ui_interaction_execute: {
                const std::uint8_t kind = wire::reader::u8(input);
                serakki::drop::Command command;
                if (kind == 0U) {
                    const std::uint64_t interaction_id = wire::reader::safe_int(input, false);
                    const auto target = serakki::interaction::view::skb3::read(input);
                    require_complete(input);
                    command =
                        serakki::interaction::drop(session.interaction, draft.interaction, interaction_id, target);
                } else if (kind == 1U) {
                    const Origin origin = serakki::skb3::command::read_origin(input);
                    command = serakki::drop::skb3::read_semantic(input, 0);
                    require_complete(input);
                    check_ui_origin(origin);
                } else if (kind == 2U) {
                    command = serakki::drop::skb3::read_exact(input);
                    require_complete(input);
                } else {
                    wire::reader::fail(input);
                    require_complete(input);
                }
                return serakki::drop::execute(
                    session,
                    session.records,
                    command,
                    draft.random,
                    session.outcome_scratch,
                    session.input_scratch
                );
            }
            default:
                throw error::make(WireErrorCode::unsupported_operation, "Unknown UI command.");
            }
        }

    } // namespace

    CommandResult dispatch(Session &session, Operation operation, Reader &input, Draft &draft) {
        switch (operation) {
        case Operation::ui_item_activate:
        case Operation::ui_production_start:
        case Operation::ui_production_cancel_job:
        case Operation::ui_interaction_start:
        case Operation::ui_interaction_cancel:
        case Operation::ui_interaction_execute:
            return dispatch_ui(session, operation, input, draft);

        case Operation::session_preferences: {
            const bool simple_mode = wire::reader::boolean(input);
            require_complete(input);
            draft.simple_mode = simple_mode;
            return std::monostate{};
        }
        case Operation::world_set_time: {
            const auto time_of_day_ms = wire::reader::safe_int(input, false);
            require_complete(input);
            const auto time = serakki::clock::admit(time_of_day_ms);
            if (!time) {
                throw error::make(WireErrorCode::invalid_runtime, "World time out of range.");
            }
            serakki::clock::set(session, *time);
            return std::monostate{};
        }
        case Operation::game_start: {
            require_complete(input);
            serakki::start::execute(session, session.records);
            return std::monostate{};
        }
        case Operation::item_spawn: {
            const Uid item_uid = wire::reader::uid(input);
            std::optional<BoardLocation> origin;
            if (wire::reader::boolean(input)) {
                origin = serakki::board::location::skb3::read(input);
            }
            require_complete(input);
            return serakki::item::spawn::execute(
                session,
                session.records,
                item_uid,
                origin,
                draft.random,
                session.placement_scratch
            );
        }
        case Operation::interaction_hold: {
            const serakki::item::reference::Board item_reference{
                .id = wire::reader::safe_int(input, true),
                .def_uid = wire::reader::uid(input),
                .location = serakki::board::location::skb3::read(input),
            };
            require_complete(input);
            return serakki::item::hold::acquire(session, item_reference);
        }
        case Operation::interaction_release: {
            const serakki::item::hold::Hold hold{
                .item_id = wire::reader::safe_int(input, true),
                .hold_id = wire::reader::safe_int(input, true),
            };
            require_complete(input);
            (void)serakki::item::hold::release(session, hold);
            return std::monostate{};
        }
        case Operation::item_remove: {
            const Origin origin = serakki::skb3::command::read_origin(input);
            const Reference ref = serakki::item::reference::skb3::read(input);
            require_complete(input);
            if ((origin != Origin::tool && origin != Origin::board_ui) || (origin == Origin::tool) != ref.exact) {
                invalid_message("Removal reference does not match origin.");
            }
            return serakki::item::remove::execute(session, session.records, ref);
        }
        case Operation::space_select: {
            const Identity space = wire::reader::safe_int(input, true);
            require_complete(input);
            serakki::space::navigation::select(session, space);
            return std::monostate{};
        }
        case Operation::item_relocate: {
            const Identity item = wire::reader::safe_int(input, true);
            const BoardLocation destination = serakki::board::location::skb3::read(input);
            require_complete(input);
            return serakki::item::relocate::execute(session, session.records, item, destination);
        }
        case Operation::space_reset: {
            const Identity space = wire::reader::safe_int(input, true);
            const Uid definition_uid = wire::reader::uid(input);
            require_complete(input);
            serakki::space::reset::execute(session, session.records, space, definition_uid);
            return std::monostate{};
        }
        case Operation::production_start: {
            const Origin origin = serakki::skb3::command::read_origin(input);
            const Identity owner_id = wire::reader::safe_int(input, true);
            const Uid recipe_uid = wire::reader::uid(input);
            require_complete(input);
            check_non_ui_origin(origin);
            return serakki::job::start(
                session,
                session.records,
                owner_id,
                recipe_uid,
                session.condition_scratch,
                session.input_scratch
            );
        }
        case Operation::item_activate: {
            const Origin origin = serakki::skb3::command::read_origin(input);
            const Reference item_reference = serakki::item::reference::skb3::read(input);
            require_complete(input);
            check_non_ui_origin(origin);
            if (item_reference.exact) {
                invalid_message("Activation requires Board reference.");
            }
            return serakki::item::activate::board(
                session,
                session.records,
                item_reference,
                session.condition_scratch,
                session.input_scratch
            );
        }
        case Operation::production_cancel_job: {
            const Origin origin = serakki::skb3::command::read_origin(input);
            const Identity owner_id = wire::reader::safe_int(input, true);
            const Identity job_id = wire::reader::safe_int(input, true);
            require_complete(input);
            check_non_ui_origin(origin);
            return serakki::job::cancel(session, session.records, owner_id, job_id);
        }
        case Operation::simulation_advance: {
            const std::uint64_t steps = wire::reader::safe_int(input, false);
            require_complete(input);
            if (steps > 6000) {
                invalid_message("Simulation advancement exceeds 6000 steps.");
            }
            serakki::simulation::advance(
                session,
                session.records,
                draft.random,
                steps,
                session.simulation_scratch,
                session.outcome_scratch,
                session.input_scratch
            );
            return serakki::command::result::AdvanceResult{steps, steps * kStepMs};
        }
        case Operation::interaction_drop: {
            const std::uint8_t kind = wire::reader::u8(input);
            serakki::drop::Command command;
            if (kind == 0U) {
                const Identity hold = wire::reader::boolean(input) ? wire::reader::safe_int(input, true) : 0;
                command = serakki::drop::skb3::read_semantic(input, hold);
            } else if (kind == 1U) {
                command = serakki::drop::skb3::read_exact(input);
            } else {
                wire::reader::fail(input);
            }
            require_complete(input);
            return serakki::drop::execute(
                session,
                session.records,
                command,
                draft.random,
                session.outcome_scratch,
                session.input_scratch
            );
        }
        case Operation::internal_apply_receive: {
            const auto command = serakki::receive::skb3::read(input);
            require_complete(input);
            return serakki::receive::execute(
                session,
                session.records,
                command,
                draft.random,
                session.outcome_scratch,
                session.input_scratch
            );
        }
        }
        require_complete(input);
        throw error::make(WireErrorCode::unsupported_operation, "Unknown command operation.");
    }

} // namespace serakki::skb3::command
