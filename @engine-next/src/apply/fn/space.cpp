#include "apply/fn/space.hpp"

#include <algorithm>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        // Births a definition's initial Board into a Space row, issuing each Item and then its revision.
        std::optional<Failure> populate(ApplyContext &context, std::uint32_t row, const SpaceDefinition &space) {
            const auto &config = context.world.config();
            for (const auto &spawn : space.board) {
                const auto item = context.issuer.issue();
                if (spawn.item == absent_slot) {
                    FailureFields fields;
                    fields.item_uid = spawn.item_uid;
                    return ReferencedFailure{item_not_found, std::move(fields)};
                }
                const auto revision = context.issuer.issue();
                if (spawn.x > 255 || spawn.y > 255 || config.items()[spawn.item].birth_faulty)
                    return BareFailure{invalid_runtime};
                if (!config.items()[spawn.item].defaults_valid)
                    context.world.request_admission();
                context.world.birth(spawn.item, row, static_cast<std::uint8_t>(spawn.x),
                                    static_cast<std::uint8_t>(spawn.y), item, revision);
            }
            return std::nullopt;
        }
    } // namespace

    std::expected<Initialized, Failure> initialize_space(ApplyContext &context, Uid definition, Identity owner) {
        auto &world = context.world;
        const auto read = world.read();
        const auto &config = read.config();
        const auto slot = config.space(definition);
        if (slot == absent_slot)
            return Initialized{0, false, refusal::space(0, definition)};
        std::uint32_t owner_row = no_row;
        if (owner != 0) {
            owner_row = read.item_row(owner);
            if (owner_row == no_row)
                return Initialized{};
            for (const auto room : read.owned_spaces(owner_row))
                if (read.space(room).creating == definition)
                    return Initialized{read.space(room).id};
            if (read.item_hold(owner_row) != 0)
                return Initialized{0, false, refusal::held(owner)};
        } else if (const auto root = read.root_space(definition); root != 0)
            return Initialized{root};
        const auto &space = config.spaces()[slot];
        const auto id = context.issuer.issue();
        const auto row = world.append_space({id, owner, definition, definition});
        if (read.places().current == 0 || !space.initial_board_valid)
            world.request_admission();
        if (space.board_faulty)
            return std::unexpected{BareFailure{invalid_runtime}};
        if (auto failure = populate(context, row, space))
            return std::unexpected{std::move(*failure)};
        if (!space.initial_board_valid && !space.board.empty())
            world.unsettle(row);
        if (owner_row != no_row)
            world.revise_item(owner_row, context.issuer.issue());
        return Initialized{id, true};
    }

    std::expected<Reset, Failure> reset_space(ApplyContext &context, std::uint32_t space, std::uint32_t definition) {
        auto &world = context.world;
        const auto &config = world.config();
        const auto &target = config.spaces()[definition];
        if (target.board_faulty)
            return std::unexpected{BareFailure{invalid_runtime}};
        if (!target.initial_board_valid)
            world.request_admission();
        Reset reset;
        const auto original = world.read().places().current;
        if (original != 0)
            reset.evacuated_definition = world.read().space_definition(original);
        std::vector<std::uint32_t> roots;
        world.read().board(space, roots);
        Descendants descendants;
        for (const auto root : roots)
            retire_tree(world, root, reset.retired, &descendants);
        std::ranges::sort(descendants, {}, &Descendants::value_type::first);
        for (auto &[key, item] : descendants)
            reset.retired.items.push_back(std::move(item));
        if (auto failure = populate(context, space, target))
            return std::unexpected{std::move(*failure)};
        if (!target.initial_board_valid && !target.board.empty())
            world.unsettle(space);
        world.activate_space(space, target.uid);
        world.set_atmosphere(space, {});
        if (world.read().places().current == original)
            reset.evacuated_definition = 0;
        return reset;
    }
} // namespace serakki::inline next
