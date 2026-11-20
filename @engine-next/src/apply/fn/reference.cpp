#include "apply/fn/reference.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;
    } // namespace

    std::expected<std::uint32_t, Failure> resolve_exact(const WorldRead &read, Identity item, Identity revision) {
        const auto row = read.item_row(item);
        FailureFields fields;
        if (row == no_row) {
            fields.item_id = item;
            return std::unexpected{Failure{ReferencedFailure{item_not_found, std::move(fields)}}};
        }
        if (read.item_revision(row) != revision) {
            fields.entity_id = item;
            return std::unexpected{Failure{ReferencedFailure{revision_conflict, std::move(fields)}}};
        }
        return row;
    }

    bool seen_as(const WorldRead &read, std::uint32_t row, Uid uid, const Location &location) {
        const auto core = read.item_core(row);
        const auto cell = read.item_cell(row);
        return read.config().items()[core.definition].uid == uid && read.space(core.space).id == location.space &&
               cell.x == location.position.x && cell.y == location.position.y;
    }

    std::expected<std::uint32_t, Failure> resolve(const WorldRead &read, const ItemReference &reference) {
        return reference.revision ? resolve_exact(read, reference.item, *reference.revision)
                                  : resolve_seen(read, reference.item, reference.uid, reference.location);
    }

    std::expected<std::uint32_t, Failure> resolve_seen(const WorldRead &read, Identity item, Uid uid,
                                                        const Location &location) {
        const auto row = read.item_row(item);
        if (row == no_row || !seen_as(read, row, uid, location)) {
            FailureFields fields;
            fields.item_id = item;
            return std::unexpected{Failure{ReferencedFailure{board_item_reference_conflict, std::move(fields)}}};
        }
        return row;
    }
} // namespace serakki::inline next
