#include "view/fn/project_board.hpp"

#include "view/fn/item_view.hpp"

namespace serakki::inline next {
    namespace {
        // An action Item with one Line it could start now from the Board.
        std::expected<bool, Failure> shortcut(const WorldRead &read, std::uint32_t item) {
            const auto &source = *read.config().items()[read.item_core(item).definition].source;
            if (source.trigger == config::ItemTrigger::open || !source.production || source.production->lines.size() != 1)
                return false;
            const auto &line = source.production->lines.front();
            const auto available = item_gate(read, item, line.available, false);
            if (!available)
                return std::unexpected{available.error()};
            const auto runnable = item_gate(read, item, line.run_while, false);
            if (!runnable)
                return std::unexpected{runnable.error()};
            const auto materials = inspect_line(read, item, line);
            if (!materials)
                return std::unexpected{materials.error()};
            const auto visible = item_gate(read, item, line.visible, false);
            if (!visible)
                return std::unexpected{visible.error()};
            return visible->active && available->active && runnable->active && read.item_hold(item) == 0 &&
                   read.item_job(item) == 0 && !materials->shortage;
        }
    } // namespace

    std::expected<Board, Failure> project_board(const WorldRead &read, std::uint32_t space, std::uint64_t epoch,
                                                const Nullable<NavigationNotice> &notice) {
        const auto &config = read.config();
        const auto row = read.space(space);
        Board board{epoch, row.id, row.active, notice, {}, {}};
        for (const auto item : read.members(space)) {
            const auto core = read.item_core(item);
            const auto cell = read.item_cell(item);
            Actor actor{core.id, config.items()[core.definition].uid, cell.x, cell.y};
            if (const auto job = read.item_job(item); job != 0) {
                const auto job_row = read.job_row(job);
                const auto &line = *config.recipes()[config.recipe(read.job_core(job_row).production)].source;
                const auto runnable = item_gate(read, item, line.run_while, false);
                if (!runnable)
                    return std::unexpected{runnable.error()};
                const auto duration = read.job_clock(job_row).duration_ms;
                actor.running = runnable->active && duration > 0;
                if (duration > 0)
                    actor.progress = std::clamp(1.0 - double(read.job_remaining(job_row)) / double(duration), 0.0, 1.0);
            }
            const auto material = item_material(read, item);
            if (!material)
                return std::unexpected{material.error()};
            actor.material_uid = *material;
            const auto shown = shortcut(read, item);
            if (!shown)
                return std::unexpected{shown.error()};
            actor.shortcut = *shown;
            board.actors.push_back(actor);
        }
        const auto override = read.atmosphere(space);
        if (override.atmosphere != 0) {
            board.environment.atmosphere_uid.value = override.atmosphere;
            if (override.from != 0)
                board.environment.transition = TransitionView{override.elapsed / override.duration, override.from};
        } else if (const auto authored = config.spaces()[config.space(row.active)].atmosphere_uid; authored != 0)
            board.environment.atmosphere_uid.value = authored;
        return board;
    }
} // namespace serakki::inline next
