#include "apply/fn/effects.hpp"
#include "apply/fn/interact.hpp"
#include "route/fn/route_step.hpp"

#include <algorithm>
#include <array>
#include <span>
#include <bit>
#include <ranges>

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
        // Lines past the geometry hold no enabled cell, so a route never reads them.
        for (std::uint32_t line = 0; line < geometry.height; ++line)
            board.occupied[line] = subjects.occupied_line(room, line);
        board.occupied[origin_cell.y] &= ~(std::uint64_t{1} << origin_cell.x);
        // Endpoints: unheld occupants the Move selects, or, wandering, neighbours a
        // contact rule binds. A settled Board's grid names the one member of each
        // cell; elsewhere rows by cell in Board order resolve a contact, the last
        // one standing on a stacked cell.
        const bool settled = subjects.settled(room);
        std::vector<std::pair<std::uint32_t, std::uint32_t>> contacts;
        const auto mark = [&](std::uint32_t row) {
            const auto cell = subjects.item_cell(row);
            if (geometry.enabled_cell(cell.x, cell.y)) {
                board.endpoints[cell.y] |= std::uint64_t{1} << cell.x;
                if (!settled)
                    contacts.emplace_back(cell.y * 64u + cell.x, row);
            }
        };
        if (move.target) {
            // A selector's verdict depends on the definition alone: decide each one once.
            std::vector<std::uint8_t> verdicts(config.items().size());
            const auto selected = [&](std::uint32_t row) {
                const auto definition = subjects.item_core(row).definition;
                auto &verdict = verdicts[definition];
                if (verdict == 0)
                    verdict = config.matches(*move.target, definition) ? 1 : 2;
                return verdict == 1 && subjects.item_hold(row) == 0;
            };
            if (settled) {
                // A settled Board keeps a row of cells per definition: the selector's
                // rows, without held Items and the mover.
                const auto &target = *move.target;
                std::array<std::uint32_t, 1> named{};
                std::span<const std::uint32_t> definitions;
                if (const auto *item = std::get_if<config::ItemSelector>(&target)) {
                    named[0] = config.item(item->item_uid);
                    if (named[0] != absent_slot)
                        definitions = named;
                } else if (const auto *group = std::get_if<config::GroupSelector>(&target))
                    definitions = config.authored_members(group->group_uid);
                const bool any = std::holds_alternative<config::AnySelector>(target);
                for (std::uint32_t line = 0; line < geometry.height; ++line) {
                    std::uint64_t bits = any ? board.occupied[line] : 0;
                    for (const auto definition : definitions)
                        bits |= subjects.definition_line(room, definition, line);
                    board.endpoints[line] = bits & geometry.enabled[line] & ~subjects.held_line(room, line);
                }
                board.endpoints[origin_cell.y] &= ~(std::uint64_t{1} << origin_cell.x);
                SK_ASSERT((board.endpoints == [&] {
                    std::array<std::uint64_t, 64> scanned{};
                    for (std::uint32_t line = 0; line < geometry.height; ++line)
                        for (auto bits = board.occupied[line] & geometry.enabled[line]; bits != 0; bits &= bits - 1) {
                            const auto x = static_cast<std::uint32_t>(std::countr_zero(bits));
                            if (selected(subjects.occupant(room, x, line)))
                                scanned[line] |= std::uint64_t{1} << x;
                        }
                    return scanned;
                }()));
            } else
                for (const auto row : subjects.members(room))
                    if (row != mover && selected(row))
                        mark(row);
        } else {
            std::array<std::uint32_t, 8> neighbours;
            std::size_t count = 0;
            for (std::int32_t dy = -1; dy <= 1; ++dy)
                for (std::int32_t dx = -1; dx <= 1; ++dx) {
                    const auto x = std::int32_t(origin_cell.x) + dx, y = std::int32_t(origin_cell.y) + dy;
                    if ((dx == 0 && dy == 0) || x < 0 || y < 0 || x >= geometry.width || y >= geometry.height)
                        continue;
                    if (const auto row = subjects.occupant(room, std::uint32_t(x), std::uint32_t(y)); row != no_row)
                        neighbours[count++] = row;
                }
            const auto found = std::span(neighbours).first(count);
            std::ranges::sort(found, {}, [&](std::uint32_t row) { return subjects.item_order_key(row); });
            for (const auto row : found) {
                if (subjects.item_hold(row) != 0)
                    continue;
                const auto rule = select_rule(config, move.definition, subjects.item_core(row).definition);
                if (!rule)
                    return finish(std::unexpected{rule.error()});
                if (*rule)
                    mark(row);
            }
        }
        const auto step = move.target ? route_toward(board) : route_wander(board, context.random);
        if (!step)
            return finish(refused(refusal::reasoned(failure_code::move_blocked, "no-route")));
        const auto uid = config.items()[move.definition].uid;
        if (!step->contact) {
            const Location next{origin.space, step->cell};
            world.relocate_item(world.read().item_row(move.item), room, static_cast<std::uint8_t>(next.position.x),
                                static_cast<std::uint8_t>(next.position.y), context.issuer.issue());
            context.receipts.append({ItemMoved{move.item, uid, origin, next}});
            context.receipts.append({ItemPlaced{move.item, uid, origin, next, move.item}});
            return finish(done());
        }
        const auto contacted =
            settled ? subjects.occupant(room, step->cell.x, step->cell.y)
                    : std::ranges::find(contacts | std::views::reverse, step->cell.y * 64u + step->cell.x,
                                        &std::pair<std::uint32_t, std::uint32_t>::first)->second;
        const auto target = subjects.item_core(contacted);
        const auto target_cell = subjects.item_cell(contacted);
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
        const Location target_location{origin.space, {target_cell.x, target_cell.y}};
        const auto &interaction = *(*rule)->interaction;
        context.receipts[moved] = {ItemMoved{move.item, uid, origin, target_location}};
        context.receipts[interacted] = {ItemInteracted{origin.space, move.item, uid, target.id,
                                                       config.items()[target.definition].uid, interaction.uid,
                                                       interaction.on, InteractionVia::move, target_location}};
        return finish(done());
    }
} // namespace serakki::inline next
