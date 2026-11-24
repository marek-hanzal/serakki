#include "contact/fn/apply.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "contact/schema/branch.hpp"
#include "contact/schema/direction.hpp"
#include "contact/schema/rule.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/fn/revise.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/refusal.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/mark.hpp"
#include "undo/schema/savepoint.hpp"

#include <array>
#include <cstddef>
#include <expected>
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::contact {

    using serakki::outcome::Status;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::identity::Identity;
    using serakki::record::Records;
    using serakki::session::Session;
    using serakki::slot::Slot;
    using serakki::undo::Mark;
    using serakki::undo::Savepoint;

    Status apply(
        Session &session,
        Records &records,
        Mark population_mark,
        Slot source_slot,
        Slot target_slot,
        const Rule &rule,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const Identity source_id = items.ids[source_slot];
        const Identity target_id = items.ids[target_slot];
        if (items.holds[source_slot] != 0) {
            return std::unexpected(serakki::outcome::held(source_id));
        }
        if (items.holds[target_slot] != 0) {
            return std::unexpected(serakki::outcome::held(target_id));
        }

        const auto &config = *session.config;
        const Mark context_mark = serakki::undo::mark(session.journal);
        const Slot rule_owner = rule.on == Direction::apply ? source_slot : target_slot;
        const definition::Index owner_def = items.definitions[rule_owner];
        const Identity owner_id = items.ids[rule_owner];
        const definition::Index source_def = items.definitions[source_slot];
        const definition::Index target_def = items.definitions[target_slot];
        const BoardLocation source_location = items.locations[source_slot];
        const BoardLocation target_location = items.locations[target_slot];

        std::array<Branch, 2> branches;
        std::size_t branch_count = 0;

        /*
         * Both sides see the same snapshot, with each side's actual Self as
         * subject. The rule owner supplies the authored programs and Conditions.
         */
        auto prepare_branch = [&](bool receiver) -> Status {
            const auto program_index = receiver ? rule.receiver : rule.dragged;
            if (!program_index) {
                return {};
            }
            const Slot subject_slot = receiver ? target_slot : source_slot;
            const Identity subject_id = receiver ? target_id : source_id;
            const definition::Index subject_def = receiver ? target_def : source_def;
            const BoardLocation origin = receiver ? target_location : source_location;

            serakki::condition::Context context{
                session,
                population_mark,
                context_mark,
                context_mark,
                subject_slot,
                subject_id,
                origin,
                {config.items.entries[owner_def].uid, owner_def},
            };
            const auto &program = config.outcomes.programs[*program_index];
            if (program.available_idx != definition::kNoIndex) {
                const auto gate = serakki::condition::evaluate(program.available_idx, context, scratch.condition, true);
                if (!gate.active) {
                    return std::unexpected(
                        outcome::Refusal{
                            Refusal{rule.uid, receiver, 0, gate},
                            "Selected interaction is unavailable.",
                        }
                    );
                }
            }
            const serakki::outcome::plan::Context plan_context{context, target_location, target_id};
            Branch &branch = branches[branch_count];
            serakki::outcome::plan::select(
                program,
                plan_context,
                random,
                scratch.condition,
                scratch.selection,
                branch.plan
            );
            branch.subject_id = subject_id;
            branch.subject_def = subject_def;
            branch.receiver = receiver;
            ++branch_count;
            return {};
        };

        const bool receiver_first = rule.on == Direction::receive;
        if (auto status = prepare_branch(receiver_first); !status) {
            return status;
        }
        if (auto status = prepare_branch(!receiver_first); !status) {
            return status;
        }

        const auto record_mark = serakki::record::mark(records);
        Savepoint savepoint(session);
        try {
            if (const Slot live_owner = serakki::item::find(items, owner_id); live_owner != kNoSlot) {
                (void)serakki::item::revise(session, live_owner);
            }
            for (std::size_t branch_index = 0; branch_index < branch_count; ++branch_index) {
                const Branch &branch = branches[branch_index];
                const Slot live_subject = serakki::item::find(items, branch.subject_id);
                if (live_subject == kNoSlot || items.definitions[live_subject] != branch.subject_def) {
                    serakki::record::truncate(records, record_mark);
                    return std::unexpected(
                        outcome::Refusal{
                            Refusal{rule.uid, branch.receiver, branch.subject_id, {}},
                            "Selected interaction is unavailable.",
                        }
                    );
                }
                if (auto status = serakki::outcome::apply(session, records, branch.plan, random, scratch, inputs);
                    !status) {
                    serakki::record::truncate(records, record_mark);
                    return status;
                }
            }
            serakki::undo::commit(savepoint);
        } catch (...) {
            serakki::record::truncate(records, record_mark);
            throw;
        }
        return {};
    }

} // namespace serakki::contact
