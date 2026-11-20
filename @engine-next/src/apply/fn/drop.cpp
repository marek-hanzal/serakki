#include "apply/fn/drop.hpp"

#include "apply/fn/interact.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        Location location_of(const WorldRead &read, std::uint32_t row) {
            const auto cell = read.item_cell(row);
            return {read.space(read.item_core(row).space).id, {cell.x, cell.y}};
        }

        Nullable<InteractedCurrent> current(const WorldRead &read, Identity item) {
            const auto row = read.item_row(item);
            if (row == no_row)
                return {};
            return {InteractedCurrent{item, read.config().items()[read.item_core(row).definition].uid,
                                      read.item_revision(row), location_of(read, row)}};
        }
    } // namespace

    std::expected<DropResult, Failure> drop(ApplyContext &context, const DropRequest &request) {
        auto &world = context.world;
        const auto &config = world.config();
        const auto &source = request.source;
        const bool exact = source.revision.has_value();
        const auto occupant_id = request.occupant ? std::optional{request.occupant->item} : std::nullopt;
        const auto reject = [&](RejectReason reason) -> DropResult {
            return DropRejected{reason, source.item, occupant_id};
        };
        const auto population_mark = context.journal.open();
        const Snapshot population_snapshot(context.journal, population_mark);
        const auto finish = [&](std::expected<DropResult, Failure> result) {
            context.journal.close(population_mark);
            return result;
        };
        if (request.hold != 0) {
            const auto row = world.read().item_row(source.item);
            if (row == no_row || world.read().item_hold(row) != request.hold)
                return finish(reject(RejectReason::stale_source));
            world.hold_item(row, 0);
        }
        const auto read = world.read();
        const bool same = source.location == request.target;
        if (exact && same)
            return finish(DropIgnored{IgnoredReason::same_location, source.item, source.location});
        const auto row = read.item_row(source.item);
        if (row == no_row)
            return finish(reject(RejectReason::stale_source));
        const auto core = read.item_core(row);
        if (exact ? read.item_revision(row) != *source.revision
                  : config.items()[core.definition].uid != source.uid)
            return finish(reject(RejectReason::stale_source));
        if (read.item_hold(row) != 0)
            return finish(reject(RejectReason::blocked));
        const auto previous = location_of(read, row);
        if (previous != source.location)
            return finish(reject(RejectReason::stale_source));
        if (same)
            return finish(DropIgnored{IgnoredReason::same_location, source.item, source.location});
        const auto &target = request.target;
        if (!request.occupant) {
            if (previous.space != target.space)
                return finish(reject(RejectReason::invalid_target));
            const auto room = core.space;
            const auto &geometry = config.spaces()[config.space(read.space(room).active)];
            const bool enabled = geometry.enabled_cell(target.position.x, target.position.y);
            if (enabled && read.occupant(room, target.position.x, target.position.y) != no_row)
                return finish(reject(RejectReason::occupied));
            if (!enabled)
                return finish(reject(RejectReason::invalid_target));
            const auto revision = context.issuer.issue();
            world.relocate_item(row, room, static_cast<std::uint8_t>(target.position.x),
                                static_cast<std::uint8_t>(target.position.y), revision);
            const auto uid = config.items()[core.definition].uid;
            context.receipts.append({ItemPlaced{source.item, uid, previous, target, source.item}});
            return finish(DropMoved{source.item, revision, previous, target});
        }
        const auto &occupant = *request.occupant;
        const auto other = read.item_row(occupant.item);
        if (other == no_row)
            return finish(reject(RejectReason::stale_target));
        const auto other_core = read.item_core(other);
        if (exact ? read.item_revision(other) != *occupant.revision
                  : config.items()[other_core.definition].uid != occupant.uid)
            return finish(reject(RejectReason::stale_target));
        if (read.item_hold(other) != 0)
            return finish(reject(RejectReason::blocked));
        if (location_of(read, other) != target)
            return finish(reject(RejectReason::stale_target));
        if (previous.space != target.space)
            return finish(reject(RejectReason::invalid_target));
        const auto rule = select_rule(config, core.definition, other_core.definition);
        if (!rule)
            return finish(std::unexpected{rule.error()});
        if (!*rule) {
            const auto first = context.issuer.issue();
            const auto second = context.issuer.issue();
            world.swap_items(row, other, first, second);
            context.receipts.append({ItemSwapped{source.item, config.items()[core.definition].uid, occupant.item,
                                                 config.items()[other_core.definition].uid, previous, target}});
            return finish(DropSwapped{{source.item, first, previous, target}, {occupant.item, second, target, previous}});
        }
        const auto subjects_mark = context.journal.open();
        const Snapshot subjects_snapshot(context.journal, subjects_mark);
        const auto subjects = world.read(subjects_snapshot);
        const auto source_revision = subjects.item_revision(row), target_revision = subjects.item_revision(other);
        const auto target_uid = config.items()[other_core.definition].uid;
        const auto receipts = context.receipts.mark();
        const auto slot = context.receipts.append({});
        auto applied = interact(context, world.read(population_snapshot), subjects, source.item, occupant.item, **rule);
        context.journal.close(subjects_mark);
        if (!applied || *applied) {
            context.receipts.truncate(receipts);
            if (!applied) {
                const auto &failure = applied.error();
                const auto *referenced = std::get_if<ReferencedFailure>(&failure);
                if (!referenced || referenced->code != item_not_found)
                    return finish(std::unexpected{failure});
                return finish(reject(referenced->fields.item_id == occupant.item ? RejectReason::stale_target
                                                                                 : RejectReason::stale_source));
            }
            return finish(reject(RejectReason::blocked));
        }
        const auto &interaction = *(*rule)->interaction;
        context.receipts[slot] = {ItemInteracted{previous.space, source.item, config.items()[core.definition].uid,
                                                 occupant.item, target_uid, interaction.uid, interaction.on, {}, {}}};
        const auto after = world.read();
        return finish(DropInteracted{
            interaction.uid, interaction.on, {source.item, source_revision, previous, current(after, source.item)},
            {occupant.item, target_revision, target, current(after, occupant.item), target_uid}
        });
    }
} // namespace serakki::inline next
