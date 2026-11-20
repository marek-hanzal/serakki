#include "journal/service/journal.hpp"
#include "support/check.hpp"

#include <array>
#include <memory>
#include <tuple>
#include <vector>

using namespace serakki::next;
using serakki::next::test::random_stream;
using serakki::next::test::require;

namespace {
    struct Wide {
        std::uint64_t first = 0;
        std::uint32_t second = 0;
        std::uint8_t third = 0;
        friend bool operator==(const Wide &, const Wide &) = default;
    };

    // The reference: whole copies of every column at each savepoint and command start.
    struct Model {
        std::vector<std::uint8_t> narrow;
        std::vector<Wide> wide;
        friend bool operator==(const Model &, const Model &) = default;
    };

    // Random scripts of writes, nested savepoints, rollbacks, commits, aborts and growth
    // leave the journaled columns equal to the reference model after every step, every
    // open savepoint's snapshot reads the model as that savepoint opened it, and the
    // command snapshot reads it as the command started.
    void reference_model() {
        auto &stream = random_stream();
        for (int script = 0; script < 300; ++script) {
            Journal journal;
            Column<std::uint8_t> narrow(journal);
            Column<Wide> wide(journal);
            Model live, committed;
            std::vector<std::tuple<Journal::Mark, Model, std::unique_ptr<Snapshot>>> savepoints;
            // The running command's snapshot reads the model as the command found it.
            auto found = std::make_unique<Snapshot>(journal);
            const auto equal = [&] {
                for (std::uint32_t row = 0; row < live.narrow.size(); ++row)
                    if (narrow[row] != live.narrow[row])
                        return false;
                for (std::uint32_t row = 0; row < live.wide.size(); ++row)
                    if (!(wide[row] == live.wide[row]))
                        return false;
                return true;
            };
            const auto grow = [&](std::uint32_t rows) {
                narrow.reserve(rows);
                wide.reserve(rows);
                for (auto *model : {&live, &committed}) {
                    model->narrow.resize(std::max<std::size_t>(model->narrow.size(), narrow.capacity()));
                    model->wide.resize(std::max<std::size_t>(model->wide.size(), wide.capacity()));
                }
                for (auto &[mark, model, snapshot] : savepoints) {
                    model.narrow.resize(live.narrow.size());
                    model.wide.resize(live.wide.size());
                }
            };
            grow(64);
            for (int step = 0; step < 400; ++step) {
                switch (stream() % 9) {
                case 0:
                case 1:
                case 2: {
                    const auto row = static_cast<std::uint32_t>(stream() % live.narrow.size());
                    const auto value = static_cast<std::uint8_t>(stream());
                    journal.set(narrow, row, value);
                    live.narrow[row] = value;
                    break;
                }
                case 3:
                case 4: {
                    const auto row = static_cast<std::uint32_t>(stream() % live.wide.size());
                    const Wide value{stream(), static_cast<std::uint32_t>(stream()), static_cast<std::uint8_t>(stream())};
                    journal.set(wide, row, value);
                    live.wide[row] = value;
                    break;
                }
                case 5: {
                    const auto mark = journal.open();
                    savepoints.emplace_back(mark, live, std::make_unique<Snapshot>(journal, mark));
                    break;
                }
                case 6:
                    if (!savepoints.empty()) {
                        if (stream() % 2 == 0) {
                            journal.rollback(std::get<0>(savepoints.back()));
                            live = std::get<1>(savepoints.back());
                        } else
                            journal.close(std::get<0>(savepoints.back()));
                        savepoints.pop_back();
                    }
                    break;
                case 7:
                    if (savepoints.empty()) {
                        if (stream() % 2 == 0) {
                            journal.commit();
                            committed = live;
                        } else {
                            journal.abort();
                            live = committed;
                        }
                        require(journal.idle(), "A settled command left journal records behind");
                        found = std::make_unique<Snapshot>(journal);
                    }
                    break;
                default:
                    if (stream() % 8 == 0)
                        grow(static_cast<std::uint32_t>(live.narrow.size() + 1 + stream() % 100));
                    break;
                }
                require(equal(), "Journaled columns diverged from the reference model");
                for (const auto &[mark, model, snapshot] : savepoints)
                    for (int probe = 0; probe < 16; ++probe) {
                        const auto row = static_cast<std::uint32_t>(stream() % live.narrow.size());
                        require(snapshot->read(narrow, row) == model.narrow[row] &&
                                    snapshot->read(wide, row % static_cast<std::uint32_t>(live.wide.size())) ==
                                        model.wide[row % live.wide.size()],
                                "A snapshot read differed from the model at its savepoint");
                    }
                for (int probe = 0; probe < 16; ++probe) {
                    const auto row = static_cast<std::uint32_t>(stream() % live.narrow.size());
                    require(found->read(narrow, row) == committed.narrow[row] &&
                                found->read(wide, row % static_cast<std::uint32_t>(live.wide.size())) ==
                                    committed.wide[row % live.wide.size()],
                            "A command snapshot read differed from the model at command start");
                }
            }
        }
    }

    // A write a savepoint rolled back does not count as a change of the command.
    void net_writes() {
        Journal journal;
        Column<std::uint8_t> cells(journal);
        cells.reserve(4);
        require(!journal.touched(), "A fresh journal reported a change");
        const auto mark = journal.open();
        journal.set(cells, 1, std::uint8_t{7});
        require(journal.touched(), "A kept write must count as a change");
        journal.rollback(mark);
        require(!journal.touched(), "A rolled-back write must not count as a change");
        journal.set(cells, 2, std::uint8_t{9});
        journal.commit();
        require(!journal.touched(), "A committed command starts the next one unchanged");
    }
} // namespace

void run_journal_tests() {
    reference_model();
    net_writes();
}
