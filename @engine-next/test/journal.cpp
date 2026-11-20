#include "journal/service/journal.hpp"
#include "support/check.hpp"

#include <array>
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
    // leave the journaled columns equal to the reference model after every step.
    void reference_model() {
        auto &stream = random_stream();
        for (int script = 0; script < 300; ++script) {
            Journal journal;
            Column<std::uint8_t> narrow(journal);
            Column<Wide> wide(journal);
            Model live, committed;
            std::vector<std::pair<Journal::Mark, Model>> savepoints;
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
                for (auto &[mark, model] : savepoints) {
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
                case 5:
                    savepoints.emplace_back(journal.open(), live);
                    break;
                case 6:
                    if (!savepoints.empty()) {
                        if (stream() % 2 == 0) {
                            journal.rollback(savepoints.back().first);
                            live = savepoints.back().second;
                        } else
                            journal.close(savepoints.back().first);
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
                    }
                    break;
                default:
                    if (stream() % 8 == 0)
                        grow(static_cast<std::uint32_t>(live.narrow.size() + 1 + stream() % 100));
                    break;
                }
                require(equal(), "Journaled columns diverged from the reference model");
            }
        }
    }
} // namespace

void run_journal_tests() {
    reference_model();
}
