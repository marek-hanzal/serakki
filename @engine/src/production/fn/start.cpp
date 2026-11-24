#include "production/fn/start.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/find.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/schema/jobs.hpp"
#include "production-input/fn/allocate.hpp"
#include "production-input/schema/claim.hpp"
#include "production/schema/start_block.hpp"
#include "production/schema/start_refusal.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "record/fn/append.hpp"
#include "record/fn/append_retirement.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/reserve.hpp"
#include "record/schema/records.hpp"
#include "retirement/fn/retire.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "start/schema/definition.hpp"

#include <expected>
#include <memory>
#include <span>
#include <stdexcept>
#include <string>
#include <vector>

namespace serakki::production {

    std::expected<serakki::slot::Slot, StartRefusal> start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_index,
        const serakki::condition::Context &gate_context,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const auto owner_id = owner_slot != slot::kNoSlot ? items.ids[owner_slot] : 0;
        if (owner_id == 0) {
            throw error::make(
                serakki::error::WireErrorCode::item_not_found,
                {{serakki::error::FailureField::item_id, gate_context.subject_id}},
                "Production owner is missing."
            );
        }
        const auto definition_index = items.definitions[owner_slot];
        const auto &config = *session.config;
        const auto &recipe = config.recipes.entries[recipe_index];
        if (recipe.owner_item != definition_index) {
            throw error::make(
                serakki::error::WireErrorCode::production_line_not_found,
                {{serakki::error::FailureField::item_id, owner_id},
                 {serakki::error::FailureField::production_uid, recipe.uid}},
                "Production recipe is missing."
            );
        }

        const auto owner_uid = config.items.entries[definition_index].uid;
        auto gates = gate_context;
        gates.author = {owner_uid, definition_index};
        const bool available = recipe.available_idx == definition::kNoIndex ||
                               serakki::condition::evaluate(recipe.available_idx, gates, condition_scratch).active;
        const bool run_while = recipe.run_while_idx == definition::kNoIndex ||
                               serakki::condition::evaluate(recipe.run_while_idx, gates, condition_scratch).active;

        if (items.holds[owner_slot] != 0) {
            return std::unexpected(StartRefusal{StartBlock::held, owner_id, recipe.uid});
        }
        if (const auto blocking_slot = items.job_slots[owner_slot]; blocking_slot != slot::kNoSlot) {
            return std::unexpected(
                StartRefusal{StartBlock::busy, owner_id, recipe.uid, session.jobs.rows[blocking_slot].id}
            );
        }
        if (!available) {
            return std::unexpected(StartRefusal{StartBlock::available, owner_id, recipe.uid});
        }
        if (!run_while) {
            return std::unexpected(StartRefusal{StartBlock::run_while, owner_id, recipe.uid});
        }
        const auto payment = serakki::production::input::allocate(session, owner_slot, recipe, inputs);
        if (!payment) {
            return std::unexpected(StartRefusal{StartBlock::shortage, owner_id, recipe.uid, 0, payment.error()});
        }

        const auto origin = items.locations[owner_slot];
        const auto start_record = serakki::record::reserve(records);
        const auto job_slot = serakki::job::create(session, owner_slot, recipe_index);
        const auto job_id = session.jobs.rows[job_slot].id;
        const auto home_uid = config.start.current_space.uid;
        for (const auto &claim : *payment) {
            if (items.ids[claim.item_slot] != claim.item_id || items.holds[claim.item_slot] != 0) {
                throw std::logic_error("Admitted material cohort became stale.");
            }
            const auto location = items.locations[claim.item_slot];
            const auto item_uid = serakki::item::definition_uid(session.items, session.config->items, claim.item_slot);
            serakki::record::append_retirement(
                records,
                serakki::retirement::retire(session, claim.item_slot, home_uid)
            );
            serakki::record::append(
                records,
                serakki::item::record::ConsumeRecord{location.space, claim.item_id, owner_id, item_uid, location}
            );
        }
        if (serakki::job::find(session.jobs, job_id) == slot::kNoSlot) {
            throw std::logic_error("Material cleanup destroyed its consumer.");
        }
        using serakki::job::record::JobRecord;
        serakki::record::fill(
            records,
            start_record,
            JobRecord{JobRecord::Kind::started, origin.space, job_id, owner_id, owner_uid, recipe.uid}
        );
        return job_slot;
    }

} // namespace serakki::production
