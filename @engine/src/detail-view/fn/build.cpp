#include "detail-view/fn/build.hpp"
#include "artwork/schema/definition.hpp"
#include "condition/schema/result.hpp"
#include "condition/schema/witness.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "detail-subject/schema/subject.hpp"
#include "detail-view/schema/line.hpp"
#include "detail-view/schema/view.hpp"
#include "detail-view/schema/work.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "item/schema/ui.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "production-input/fn/inspect.hpp"
#include "production-input/schema/availability.hpp"
#include "production/fn/gate.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/input.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace serakki::detail::view {

    using serakki::identity::Identity;
    using serakki::session::Session;
    using serakki::slot::Slot;

    namespace {

        /*
         * Resolves one line's gates, material readiness and active work for Detail.
         * Paid work stays enabled when only Available closes. Available takes
         * precedence in the blocking hint for unpaid work.
         */
        Line build_line(
            Session &session,
            const serakki::item::Definition &item,
            definition::Index recipe_index,
            Slot owner_slot,
            std::optional<Slot> active_job,
            serakki::condition::Scratch &conditions,
            serakki::production::input::Scratch &inputs
        ) {
            const auto &recipe = session.config->recipes.entries[recipe_index];
            const bool paid = active_job && session.jobs.rows[*active_job].recipe_idx == recipe_index;
            serakki::condition::Result visible{true, 0, {}, false};
            serakki::condition::Result available{false, 0, {}, false};
            serakki::condition::Result run_while{false, 0, {}, false};
            std::optional<std::vector<serakki::production::input::Availability>> readiness;

            if (owner_slot != slot::kNoSlot) {
                visible = serakki::production::gate(session, owner_slot, recipe.visible_idx, conditions);
                available = serakki::production::gate(session, owner_slot, recipe.available_idx, conditions, true);
                run_while = serakki::production::gate(session, owner_slot, recipe.run_while_idx, conditions, true);
                if (visible.active || item.ui != serakki::item::Ui::production) {
                    readiness = serakki::production::input::inspect(session, owner_slot, recipe, inputs);
                }
            }

            const auto &items = session.items;
            const bool enabled = owner_slot != slot::kNoSlot && (paid || available.active) && run_while.active;
            const bool controllable =
                owner_slot != slot::kNoSlot && items.holds[owner_slot] == 0 && visible.active && enabled;
            const bool materials_ready =
                readiness && std::ranges::all_of(*readiness, &serakki::production::input::Availability::ready);
            const bool play_ready = owner_slot != slot::kNoSlot && items.holds[owner_slot] == 0 && visible.active &&
                                    available.active && run_while.active && materials_ready && !active_job;
            const bool can_cancel = controllable && item.ui == serakki::item::Ui::production && paid;
            const auto &blocking = !paid && !available.active ? available : run_while;

            std::optional<Work> work;
            if (visible.active && paid) {
                const auto &job = session.jobs.rows[*active_job];
                work = Work{job.id,
                            serakki::job::remaining(session.jobs, session.header.job_timeline_ms, *active_job),
                            job.duration_ms};
            }

            return {
                recipe.uid,
                recipe.runtime_ms,
                recipe.materials.size(),
                visible.active,
                enabled,
                controllable,
                paid,
                materials_ready,
                play_ready,
                can_cancel,
                work,
                std::move(readiness),
                visible.active && !blocking.active && blocking.has_hint ? std::optional{blocking} : std::nullopt,
            };
        }

    } // namespace

    std::optional<View> build(
        Session &session,
        const serakki::detail::subject::Subject &subject,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const Slot live_slot = subject.removed ? slot::kNoSlot : serakki::item::find(items, subject.item_id);
        if (live_slot == slot::kNoSlot && !subject.removed) {
            return std::nullopt;
        }

        const auto &config = *session.config;
        const auto *retired = subject.removed ? &*subject.removed : nullptr;
        const Identity id = live_slot != slot::kNoSlot ? items.ids[live_slot] : retired->id;
        const serakki::uid::Uid definition_uid =
            live_slot != slot::kNoSlot ? serakki::item::definition_uid(session.items, session.config->items, live_slot)
                                       : retired->def_uid;
        const auto definition_index = serakki::item::find(config.items, definition_uid);
        if (definition_index == definition::kNoIndex) {
            throw error::make(
                serakki::error::WireErrorCode::item_not_found,
                {{serakki::error::FailureField::item_uid, definition_uid}},
                "Detail Item is missing."
            );
        }
        const auto &item = config.items.entries[definition_index];
        const bool is_action = item.ui == serakki::item::Ui::action;

        std::optional<Slot> active_job;
        if (live_slot != slot::kNoSlot) {
            if (const Slot job_slot = items.job_slots[live_slot]; job_slot != slot::kNoSlot) {
                active_job = job_slot;
            }
        }

        std::vector<Line> lines;
        if (item.ui == serakki::item::Ui::production || is_action) {
            lines.reserve(item.recipes.size());
            for (const auto recipe_index : item.recipes) {
                lines.push_back(build_line(session, item, recipe_index, live_slot, active_job, conditions, inputs));
            }
        }
        const bool displayed = std::ranges::any_of(lines, &Line::visible);
        if (!is_action) {
            std::erase_if(lines, [](const Line &line) {
                return !line.visible;
            });
            std::ranges::stable_sort(lines, [](const Line &left, const Line &right) {
                return left.enabled && !right.enabled;
            });
        }
        const bool can_make = std::ranges::any_of(lines, [](const Line &line) {
            return line.visible && line.play_ready;
        });

        return View{
            live_slot,
            id,
            definition_uid,
            item.artwork.material_uid,
            active_job,
            is_action,
            displayed,
            can_make,
            std::move(lines),
        };
    }

} // namespace serakki::detail::view
