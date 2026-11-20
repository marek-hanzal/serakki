#include "tool/fn/studio.hpp"

#include "apply/fn/space.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;
    } // namespace

    std::expected<std::monostate, Failure> show_space(ApplyContext &context, Identity space) {
        if (context.world.read().space_row(space) == no_row)
            return std::unexpected{refusal::space(space, 0)};
        context.world.navigate(space);
        return {};
    }

    std::expected<Relocation, Failure> relocate_item(ApplyContext &context, Identity item, const Location &location) {
        auto &world = context.world;
        const auto read = world.read();
        const auto &config = read.config();
        const auto row = read.item_row(item);
        if (row == no_row) {
            FailureFields fields;
            fields.item_id = item;
            return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
        }
        if (read.item_hold(row) != 0)
            return std::unexpected{refusal::held(item)};
        for (auto room = read.space_row(location.space); room != no_row;) {
            const auto owner = read.space(room).owner;
            if (owner == 0)
                break;
            if (owner == item)
                return std::unexpected{refusal::reasoned(placement_unavailable, "inventory:self")};
            const auto owner_row = read.item_row(owner);
            if (owner_row == no_row)
                break;
            room = read.item_core(owner_row).space;
        }
        const auto room = read.space_row(location.space);
        if (room == no_row)
            return std::unexpected{refusal::space(location.space, 0)};
        const auto &geometry = config.spaces()[config.space(read.space(room).active)];
        const auto &cell = location.position;
        const auto occupant = geometry.enabled_cell(cell.x, cell.y) ? read.occupant(room, cell.x, cell.y) : no_row;
        if (!geometry.enabled_cell(cell.x, cell.y) || (occupant != no_row && occupant != row))
            return std::unexpected{refusal::full()};
        const auto core = read.item_core(row);
        const auto current = read.item_cell(row);
        const Location previous{read.space(core.space).id, {current.x, current.y}};
        const auto revision = context.issuer.issue();
        if (previous == location)
            world.revise_item(row, revision);
        else
            world.relocate_item(row, room, static_cast<std::uint8_t>(cell.x), static_cast<std::uint8_t>(cell.y), revision);
        const auto uid = config.items()[core.definition].uid;
        context.receipts.append({ItemPlaced{item, uid, previous, location, item}});
        return Relocation{item, uid, previous, location};
    }

    std::expected<std::monostate, Failure> reset_space(ApplyContext &context, Identity space, Uid definition) {
        const auto read = context.world.read();
        const auto slot = read.config().space(definition);
        if (slot == absent_slot)
            return std::unexpected{refusal::space(0, definition)};
        const auto room = read.space_row(space);
        if (room == no_row)
            return std::unexpected{refusal::space(space, 0)};
        auto reset = next::reset_space(context, room, slot);
        if (!reset)
            return std::unexpected{reset.error()};
        append_retired(context.receipts, reset->retired, 0, reset->evacuated_definition);
        context.receipts.append({SpaceReset{space, definition}});
        return {};
    }
} // namespace serakki::inline next
