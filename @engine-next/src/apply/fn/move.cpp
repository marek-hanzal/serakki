#include "apply/fn/effects.hpp"
#include "apply/fn/interact.hpp"
#include "route/fn/route_step.hpp"

#include <algorithm>

namespace serakki::inline next {
    Applied apply_move(ApplyContext &context, const SelectedMove &move, const OutcomeFrame &frame,
                       std::uint32_t &budget) {
        auto &world = context.world;
        const auto &config = world.config();
        {
            const auto live = world.read();
            const auto row = live.item_row(move.item);
            if (row == no_row || live.item_core(row).definition != move.definition)
                return done();
            if (live.item_hold(row) != 0)
                return refused(refusal::held(move.item));
            if (budget == 0)
                return done();
            --budget;
        }
        const auto subjects_mark = context.journal.open();
        const Snapshot subjects_snapshot(context.journal, subjects_mark);
        const auto subjects = world.read(subjects_snapshot);
        const auto finish = [&](Applied result) {
            context.journal.close(subjects_mark);
            return result;
        };
        const auto mover = subjects.item_row(move.item);
        const auto room = subjects.item_core(mover).space;
        const auto &geometry = config.spaces()[config.space(subjects.space(room).active)];
        const auto origin_cell = subjects.item_cell(mover);
        const Location origin{subjects.space(room).id, {origin_cell.x, origin_cell.y}};
        if (!geometry.enabled_cell(origin_cell.x, origin_cell.y))
            return finish(refused(refusal::reasoned(failure_code::move_blocked, "no-route")));
        RouteBoard board;
        board.origin = origin.position;
        board.enabled = geometry.enabled;
        for (std::uint32_t line = 0; line < 64; ++line)
            board.occupied[line] = subjects.occupied_line(room, line);
        board.occupied[origin_cell.y] &= ~(std::uint64_t{1} << origin_cell.x);
        // Endpoints: unheld occupants the Move selects, or, wandering, neighbours a contact rule binds.
        const auto endpoint = [&](std::uint32_t row) -> std::expected<bool, Failure> {
            if (row == mover || subjects.item_hold(row) != 0)
                return false;
            const auto definition = subjects.item_core(row).definition;
            if (move.target)
                return config.matches(*move.target, definition);
            const auto rule = select_rule(config, move.definition, definition);
            if (!rule)
                return std::unexpected{rule.error()};
            return rule->has_value();
        };
        std::vector<std::uint32_t> members;
        if (move.target)
            subjects.board(room, members);
        else {
            for (std::int32_t dy = -1; dy <= 1; ++dy)
                for (std::int32_t dx = -1; dx <= 1; ++dx) {
                    const auto x = std::int32_t(origin_cell.x) + dx, y = std::int32_t(origin_cell.y) + dy;
                    if ((dx == 0 && dy == 0) || x < 0 || y < 0 || x >= geometry.width || y >= geometry.height)
                        continue;
                    if (const auto row = subjects.occupant(room, std::uint32_t(x), std::uint32_t(y)); row != no_row)
                        members.push_back(row);
                }
            std::ranges::sort(members, {}, [&](std::uint32_t row) { return subjects.item_order_key(row); });
        }
        for (const auto row : members) {
            const auto selected = endpoint(row);
            if (!selected)
                return finish(std::unexpected{selected.error()});
            const auto cell = subjects.item_cell(row);
            if (*selected && geometry.enabled_cell(cell.x, cell.y) && row != mover)
                board.endpoint[cell.y * 64u + cell.x] = row;
        }
        const auto step = move.target ? route_toward(board) : route_wander(board, context.random);
        if (!step)
            return finish(refused(refusal::reasoned(failure_code::move_blocked, "no-route")));
        const auto uid = config.items()[move.definition].uid;
        if (step->contact == RouteBoard::none) {
            const Location next{origin.space, step->cell};
            world.relocate_item(world.read().item_row(move.item), room, static_cast<std::uint8_t>(next.position.x),
                                static_cast<std::uint8_t>(next.position.y), context.issuer.issue());
            context.receipts.append({ItemMoved{move.item, uid, origin, next}});
            context.receipts.append({ItemPlaced{move.item, uid, origin, next, move.item}});
            return finish(done());
        }
        const auto target = subjects.item_core(step->contact);
        const auto rule = select_rule(config, move.definition, target.definition);
        if (!rule)
            return finish(std::unexpected{rule.error()});
        if (!*rule)
            return finish(refused(refusal::reasoned(failure_code::move_blocked, "no-interaction")));
        const auto receipts = context.receipts.mark();
        const auto moved = context.receipts.append({});
        const auto interacted = context.receipts.append({});
        auto applied = interact(context, frame.population, subjects, move.item, target.id, **rule);
        if (!applied || *applied) {
            context.receipts.truncate(receipts);
            return finish(std::move(applied));
        }
        const auto target_cell = subjects.item_cell(step->contact);
        const Location target_location{origin.space, {target_cell.x, target_cell.y}};
        const auto &interaction = *(*rule)->interaction;
        context.receipts[moved] = {ItemMoved{move.item, uid, origin, target_location}};
        context.receipts[interacted] = {ItemInteracted{origin.space, move.item, uid, target.id,
                                                       config.items()[target.definition].uid, interaction.uid,
                                                       interaction.on, InteractionVia::move, target_location}};
        return finish(done());
    }
} // namespace serakki::inline next
