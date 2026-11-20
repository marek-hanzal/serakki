#include "support/check.hpp"
#include "world/service/identity_index.hpp"

#include <map>

using namespace serakki::next;
using serakki::next::test::random_stream;
using serakki::next::test::require;

namespace {
    // Inserts, erases, growth and command rollbacks keep the index equal to an ordered map.
    void reference_model() {
        auto &stream = random_stream();
        for (int script = 0; script < 200; ++script) {
            Journal journal;
            IdentityIndex index(journal);
            std::map<Identity, std::uint32_t> live, committed;
            Identity next = 1;
            for (int step = 0; step < 600; ++step) {
                const auto action = stream() % 10;
                if (action < 5) {
                    const auto id = next++ * (1 + stream() % 3);
                    if (!live.contains(id)) {
                        const auto row = static_cast<std::uint32_t>(stream() % 1000);
                        index.insert(id, {IdentityRole::item, row});
                        live[id] = row;
                    }
                } else if (action < 8 && !live.empty()) {
                    auto entry = live.begin();
                    std::advance(entry, static_cast<long>(stream() % live.size()));
                    index.erase(entry->first);
                    live.erase(entry);
                } else if (action == 8) {
                    journal.commit();
                    committed = live;
                } else {
                    journal.abort();
                    live = committed;
                }
                require(index.size() == live.size(), "Identity index size diverged from the model");
                for (const auto &[id, row] : live)
                    require(index.find(id).row == row && index.find(id).role == IdentityRole::item,
                            "Identity index lost an entry");
                for (int probe = 0; probe < 4; ++probe) {
                    const auto id = 1 + stream() % (next * 3 + 1);
                    require((index.find(id).role != IdentityRole::none) == live.contains(id),
                            "Identity index found an absent identity");
                }
            }
        }
    }

    // A snapshot finds what the index held when its savepoint opened, through
    // later inserts, erases and rehashes.
    void snapshot_model() {
        auto &stream = random_stream();
        for (int script = 0; script < 100; ++script) {
            Journal journal;
            IdentityIndex index(journal);
            std::map<Identity, std::uint32_t> live;
            Identity next = 1;
            const auto mutate = [&](int steps) {
                for (int step = 0; step < steps; ++step)
                    if (stream() % 3 != 0 || live.empty()) {
                        const auto id = next++;
                        const auto row = static_cast<std::uint32_t>(stream() % 1000);
                        index.insert(id, {IdentityRole::item, row});
                        live[id] = row;
                    } else {
                        auto entry = live.begin();
                        std::advance(entry, static_cast<long>(stream() % live.size()));
                        index.erase(entry->first);
                        live.erase(entry);
                    }
            };
            mutate(static_cast<int>(stream() % 80));
            journal.commit();
            const auto mark = journal.open();
            const Snapshot snapshot(journal, mark);
            const auto then = live;
            mutate(static_cast<int>(stream() % 200));
            for (Identity id = 1; id < next; ++id) {
                const auto found = index.find(id, &snapshot);
                const auto expected = then.find(id);
                require(expected == then.end() ? found.role == IdentityRole::none
                                               : found.role == IdentityRole::item && found.row == expected->second,
                        "A snapshot lookup differed from the index at its savepoint");
            }
            journal.rollback(mark);
            journal.commit();
        }
    }
} // namespace

void run_identity_index_tests() {
    reference_model();
    snapshot_model();
}
