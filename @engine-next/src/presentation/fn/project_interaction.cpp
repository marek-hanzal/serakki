#include "presentation/fn/project_interaction.hpp"

#include "apply/fn/drop.hpp"

namespace serakki::inline next {
    std::expected<Nullable<InteractionView>, Failure> project_interaction(const WorldRead &read, const Lease &lease,
                                                                          bool simple) {
        if (lease.invalidated != Lease::Invalidated::none)
            return Nullable<InteractionView>{InvalidatedInteraction{
                lease.id, lease.invalidated == Lease::Invalidated::moved ? InvalidationReason::source_moved
                                                                         : InvalidationReason::source_unavailable
            }};
        const auto &config = read.config();
        const auto source = read.item_row(lease.source.item);
        if (source == no_row)
            return Nullable<InteractionView>{};
        const auto definition = read.item_core(source).definition;
        if (config.items()[definition].uid != lease.source.uid)
            return Nullable<InteractionView>{};
        ActiveInteraction view{lease.id, lease.source.item, lease.target_revision, {}, {simple}};
        if (lease.target) {
            // The preview classifies as the player sees the lease: by definitions, not revisions.
            DropRequest request{lease.hold, lease.source, *lease.target, lease.occupant};
            request.source.revision.reset();
            if (request.occupant)
                request.occupant->revision.reset();
            const auto classified = classify_drop(read, request, lease.hold);
            if (!classified)
                return std::unexpected{classified.error()};
            view.preview.value = static_cast<std::uint8_t>(classified->kind);
        }
        if (simple)
            if (const auto room = read.space_row(lease.source.location.space); room != no_row)
                for (const auto member : read.members(room)) {
                    if (member == source || read.item_hold(member) != 0)
                        continue;
                    const auto rule = select_rule(config, definition, read.item_core(member).definition);
                    if (!rule)
                        return std::unexpected{rule.error()};
                    if (*rule)
                        view.assistance.candidate_item_ids.push_back(read.item_core(member).id);
                }
        return Nullable<InteractionView>{std::move(view)};
    }
} // namespace serakki::inline next
