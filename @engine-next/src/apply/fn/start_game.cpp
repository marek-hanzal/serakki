#include "apply/fn/start_game.hpp"

#include "failure/constant/failure_code.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        std::expected<Identity, Failure> initialize_space(World &world, std::uint32_t definition, IdentityIssuer &issuer) {
            const auto &config = world.config();
            const auto &space = config.spaces()[definition];
            const auto id = issuer.issue();
            const auto row = world.append_space({id, 0, space.uid, space.uid});
            if (space.board_faulty)
                return std::unexpected{BareFailure{invalid_runtime}};
            for (const auto &spawn : space.board) {
                const auto item = issuer.issue();
                if (spawn.item == absent_slot) {
                    FailureFields fields;
                    fields.item_uid = spawn.item_uid;
                    return std::unexpected{ReferencedFailure{item_not_found, std::move(fields)}};
                }
                const auto revision = issuer.issue();
                if (spawn.x > 255 || spawn.y > 255 || config.items()[spawn.item].birth_faulty)
                    return std::unexpected{BareFailure{invalid_runtime}};
                world.birth(spawn.item, row, static_cast<std::uint8_t>(spawn.x), static_cast<std::uint8_t>(spawn.y),
                            item, revision);
            }
            return id;
        }
    } // namespace

    std::expected<std::monostate, Failure> start_game(World &world, IdentityIssuer &issuer, ReceiptLog &receipts) {
        const auto read = world.read();
        if (read.places().current != 0 || read.item_count() != 0 || read.space_count() != 0) {
            FailureFields fields;
            fields.item_count = read.item_count();
            return std::unexpected{ReferencedFailure{runtime_not_empty, std::move(fields)}};
        }
        const auto &config = world.config();
        // Spaces initialized while no Space is current owe world admission.
        world.request_admission();
        for (const auto definition : config.startup().initial_spaces) {
            const auto space = initialize_space(world, definition, issuer);
            if (!space)
                return std::unexpected{space.error()};
            receipts.append({SpaceReset{*space, config.spaces()[definition].uid}});
        }
        world.navigate(read.root_space(config.startup().current_space_uid));
        return {};
    }
} // namespace serakki::inline next
