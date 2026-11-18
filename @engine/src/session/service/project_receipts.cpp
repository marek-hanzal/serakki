#include "session/service/engine.hpp"
#include <algorithm>
#include <stdexcept>
#include <type_traits>

namespace serakki {
    void Engine::project_receipts(Identity original_current) {
        published_.clear();
        const auto count = receipts_.size();
        if (receipts_.has_work_starts()) {
            for (const auto word : settled_job_words_)
                settled_jobs_[word] = 0;
            settled_job_words_.clear();
            for (std::size_t i = 0; i < count; ++i) {
                const auto *work = std::get_if<WorkRecord>(&receipts_.at(i));
                if (!work || work->event == WorkEvent::admitted ||
                    work->job <= command_base_cursor_)
                    continue;
                const auto offset = work->job - command_base_cursor_ - 1;
                const auto word = static_cast<std::size_t>(offset / 64);
                if (word >= settled_jobs_.size())
                    settled_jobs_.resize(word + 1, 0);
                if (!settled_jobs_[word])
                    settled_job_words_.push_back(word);
                settled_jobs_[word] |= std::uint64_t{1} << (offset % 64);
            }
        }
        const auto final = world_.read();
        // A retained exact-live producer can name an old ID only if that Item was
        // present initially: this closed core cannot import, resurrect or rewrite IDs.
        const auto before_member = [&](Identity id) {
            return id && id <= command_base_cursor_;
        };
        const auto final_member = [&](Identity id) {
            return final.find_item(id).has_value();
        };
        const auto retained_start = [&](Identity id) {
            if (final.find_job(id))
                return true;
            if (id <= command_base_cursor_)
                return false;
            const auto offset = id - command_base_cursor_ - 1;
            const auto word = static_cast<std::size_t>(offset / 64);
            return word < settled_jobs_.size() &&
                   (settled_jobs_[word] & (std::uint64_t{1} << (offset % 64))) != 0;
        };
        DefinitionId destroyed = 0;
        for (std::size_t i = 0; i < count; ++i) {
            const auto &receipt = receipts_.at(i);
            const bool keep = std::visit(
                [&](const auto &value) -> bool {
                    using T = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<T, std::monostate>) {
                        throw std::logic_error("An unfilled command receipt cannot commit.");
                    } else if constexpr (std::is_same_v<T, CounterRecord>) {
                        return before_member(value.item) || final_member(value.item);
                    } else if constexpr (std::is_same_v<T, RemovalRecord>) {
                        // Only exact live retirement produces a removal, once per identity.
                        return before_member(receipts_.capture(value.capture).id);
                    } else if constexpr (std::is_same_v<T, RetirementRecord>) {
                        return before_member(value.item) && value.visible &&
                               !final_member(value.item) &&
                               (!value.successor || !final_member(value.successor));
                    } else if constexpr (std::is_same_v<T, PlacementRecord> ||
                                         std::is_same_v<T, CreationRecord>) {
                        const auto item = final.find_item(value.item);
                        return item && final.item_definition(*item) == value.definition &&
                               final.location(*item) == value.location;
                    } else if constexpr (std::is_same_v<T, WorkRecord>) {
                        return value.event != WorkEvent::admitted || retained_start(value.job);
                    } else if constexpr (std::is_same_v<T, NavigationRecord>) {
                        if (!destroyed && value.previous == original_current)
                            destroyed = value.destroyed_definition;
                        return false;
                    } else {
                        return true;
                    }
                },
                receipt
            );
            if (keep)
                published_.push_back(static_cast<std::uint32_t>(i));
        }
        if (original_current != final.current_space()) {
            if (final.find_room(original_current))
                destroyed = 0;
            published_.push_back(receipts_.append<NavigationRecord>(
                NavigationRecord{original_current, final.current_space(), destroyed}
            ));
        }
    }
} // namespace serakki
