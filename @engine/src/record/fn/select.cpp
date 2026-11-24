#include "record/fn/select.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "job/fn/find.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "record/schema/scratch.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <stdexcept>
#include <type_traits>
#include <variant>

namespace serakki::record {

    using serakki::counter::record::CounterChangeRecord;
    using serakki::identity::Identity;
    using serakki::item::record::DisappearRecord;
    using serakki::item::record::PlaceRecord;
    using serakki::item::record::RemoveRecord;
    using serakki::item::record::SpawnRecord;
    using serakki::job::record::JobRecord;
    using serakki::session::Session;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::space::record::NavigationRecord;
    using serakki::uid::Uid;

    void select(
        const Session &session,
        Records &records,
        Identity before_space,
        Identity base_cursor,
        std::vector<std::uint32_t> &published,
        Scratch &scratch
    ) {
        const auto &items = session.items;
        published.clear();
        const std::size_t count = records.entries.size();

        if (records.has_job_starts) {
            for (std::size_t word : scratch.touched_words) {
                scratch.terminal_job_bits[word] = 0;
            }
            scratch.touched_words.clear();
            for (std::size_t index = 0; index < count; ++index) {
                const auto *job_record = std::get_if<JobRecord>(&records.entries[index]);
                if (!job_record || job_record->kind == JobRecord::Kind::started || job_record->job <= base_cursor) {
                    continue;
                }
                const std::uint64_t offset = job_record->job - base_cursor - 1;
                const auto word = static_cast<std::size_t>(offset / 64);
                if (word >= scratch.terminal_job_bits.size()) {
                    scratch.terminal_job_bits.resize(word + 1, 0);
                }
                if (scratch.terminal_job_bits[word] == 0) {
                    scratch.touched_words.push_back(word);
                }
                scratch.terminal_job_bits[word] |= (std::uint64_t{1} << (offset % 64));
            }
        }

        auto before_member = [&](Identity id) noexcept {
            return id != 0 && id <= base_cursor;
        };
        auto final_member = [&](Identity id) noexcept {
            return serakki::item::find(items, id) != kNoSlot;
        };
        auto retained_start = [&](Identity id) noexcept {
            if (serakki::job::find(session.jobs, id) != kNoSlot) {
                return true;
            }
            if (id <= base_cursor) {
                return false;
            }
            const std::uint64_t offset = id - base_cursor - 1;
            const auto word = static_cast<std::size_t>(offset / 64);
            return word < scratch.terminal_job_bits.size() &&
                   (scratch.terminal_job_bits[word] & (std::uint64_t{1} << (offset % 64))) != 0;
        };

        Uid destroyed_def = 0;
        for (std::size_t index = 0; index < count; ++index) {
            const bool keep = std::visit(
                [&](const auto &entry) -> bool {
                    using Entry = std::decay_t<decltype(entry)>;
                    if constexpr (std::is_same_v<Entry, std::monostate>) {
                        throw std::logic_error("Unfilled record on commit.");
                    } else if constexpr (std::is_same_v<Entry, CounterChangeRecord>) {
                        return before_member(entry.item) || final_member(entry.item);
                    } else if constexpr (std::is_same_v<Entry, RemoveRecord>) {
                        return before_member(records.captures[entry.capture].id);
                    } else if constexpr (std::is_same_v<Entry, DisappearRecord>) {
                        return before_member(entry.item) && entry.visible && !final_member(entry.item) &&
                               (!entry.successor || !final_member(entry.successor));
                    } else if constexpr (std::is_same_v<Entry, PlaceRecord> || std::is_same_v<Entry, SpawnRecord>) {
                        const Slot slot = serakki::item::find(items, entry.item);
                        return slot != kNoSlot &&
                               serakki::item::definition_uid(session.items, session.config->items, slot) ==
                                   entry.item_uid &&
                               items.locations[slot] == entry.location;
                    } else if constexpr (std::is_same_v<Entry, JobRecord>) {
                        return entry.kind != JobRecord::Kind::started || retained_start(entry.job);
                    } else if constexpr (std::is_same_v<Entry, NavigationRecord>) {
                        if (destroyed_def == 0 && entry.previous == before_space) {
                            destroyed_def = entry.destroyed_def;
                        }
                        return false;
                    } else {
                        return true;
                    }
                },
                records.entries[index]
            );
            if (keep) {
                published.push_back(static_cast<std::uint32_t>(index));
            }
        }

        const Identity final_space = session.header.current_space;
        if (before_space != final_space) {
            if (serakki::space::find(session.spaces, before_space) != kNoSlot) {
                destroyed_def = 0;
            }
            published.push_back(append(records, NavigationRecord{before_space, final_space, destroyed_def}));
        }
    }

} // namespace serakki::record
