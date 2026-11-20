#include "tool/fn/cheat.hpp"

#include "apply/fn/retire.hpp"
#include "checkpoint/fn/world_image.hpp"

#include <cmath>
#include <tuple>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;
    } // namespace

    std::expected<StateItem, Failure> spawn_item(ApplyContext &context, Uid item, const std::optional<Location> &origin,
                                                 bool cheats) {
        auto &world = context.world;
        const auto read = world.read();
        const auto &config = read.config();
        const auto definition = config.item(item);
        if (definition == absent_slot) {
            FailureFields fields;
            fields.item_uid = item;
            return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
        }
        if (!cheats)
            return std::unexpected{Failure{BareFailure{cheat_mode_disabled}}};
        const auto space = origin ? origin->space : read.places().current;
        const auto room = space == 0 ? no_row : read.space_row(space);
        if (room == no_row)
            return std::unexpected{refusal::space(space, 0)};
        const auto &geometry = config.spaces()[config.space(read.space(room).active)];
        const Position anchor = origin ? origin->position : Position{geometry.width / 2u, geometry.height / 2u};
        std::optional<std::tuple<double, std::uint32_t, std::uint32_t>> best;
        for (std::uint32_t y = 0; y < geometry.height; ++y)
            for (std::uint32_t x = 0; x < geometry.width; ++x) {
                if (!geometry.enabled_cell(x, y) || read.occupant(room, x, y) != no_row)
                    continue;
                const std::tuple rank{std::abs(double(x) - double(anchor.x)) + std::abs(double(y) - double(anchor.y)), y, x};
                if (!best || rank < *best)
                    best = rank;
            }
        if (!best)
            return std::unexpected{refusal::full()};
        const auto id = context.issuer.issue();
        const auto revision = context.issuer.issue();
        if (config.items()[definition].birth_faulty)
            return std::unexpected{Failure{BareFailure{invalid_runtime}}};
        if (!config.items()[definition].defaults_valid)
            world.request_admission();
        const auto row = world.birth(definition, room, static_cast<std::uint8_t>(std::get<2>(*best)),
                                     static_cast<std::uint8_t>(std::get<1>(*best)), id, revision);
        return capture_item(world.read(), row, true);
    }

    std::expected<StateItem, Failure> remove_item(ApplyContext &context, const ItemReference &reference, bool cheats) {
        if (!cheats)
            return std::unexpected{Failure{BareFailure{cheat_mode_disabled}}};
        auto &world = context.world;
        const auto read = world.read();
        const auto resolved = resolve(read, reference);
        if (!resolved)
            return std::unexpected{resolved.error()};
        const auto row = *resolved;
        const auto core = read.item_core(row);
        if (read.item_hold(row) != 0)
            return std::unexpected{refusal::held(core.id)};
        const auto viewed = read.space_definition(read.places().current);
        const auto cell = read.item_cell(row);
        const Location location{read.space(core.space).id, {cell.x, cell.y}};
        context.receipts.append(
            {ItemDisappeared{location.space, core.id, read.config().items()[core.definition].uid, location}, 0, true}
        );
        Retired retired;
        retire_tree(world, row, retired);
        append_retired(context.receipts, retired, core.id, viewed);
        return retired.items.front();
    }
} // namespace serakki::inline next
