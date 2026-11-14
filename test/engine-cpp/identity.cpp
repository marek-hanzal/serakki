#include "runtime_identity/schema/identity_text.hpp"
#include "runtime_identity/service/runtime_identity.hpp"
#include "runtime_memory/service/paged_array.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <memory_resource>
#include <new>
#include <stdexcept>
#include <string>
#include <string_view>

namespace {

using namespace serakki;

void require(bool condition, std::string_view message) {
    if (!condition)
        throw std::runtime_error(std::string{message});
}

IdentityText issue(RuntimeIdentity &identities) {
    auto result = identities.issue();
    if (!result)
        throw std::runtime_error("Identity fixture requires an available entropy token");
    return std::move(*result);
}

// An identity can outlive its session, including when its payload holds the final
// allocator lease. Empty text remains a real identity; it is never omission.
void text_order_and_last_lease() {
    CountingMemoryResource upstream;
    IdentityText survivor;
    std::weak_ptr<RuntimeMemory> lease;
    {
        auto memory = std::make_shared<RuntimeMemory>(&upstream);
        lease = memory;
        const IdentityText omitted;
        const auto before = memory->requests().allocations;
        const IdentityText empty{"", memory};
        require(memory->requests().allocations == before + 1,
                "explicit identity text must use one pooled allocation");
        require(!omitted.present() && empty.present() && empty.text().empty() && omitted != empty &&
                    omitted.compare(empty) == std::strong_ordering::less,
                "omitted identity must stay distinct from a present empty token");
        const IdentityText astral{"a🌕", memory};
        const IdentityText high_bmp{"a\uE000", memory};
        const IdentityText ascii{"aZ", memory};
        require(astral < high_bmp && ascii < astral && ascii < high_bmp,
                "identity ordering must use UTF-16 units rather than UTF-8 byte order");
        const IdentityText equivalent{"a🌕", memory};
        require(equivalent == astral && equivalent.compare(astral) == std::strong_ordering::equal,
                "separately allocated equal identities must retain exact equality");
        require(IdentityText{"é", memory} != IdentityText{"e\u0301", memory},
                "identity equality must not normalize Unicode");
        const IdentityText nul{std::string_view{"a\0b", 3}, memory};
        require(nul.text().size() == 3 && nul != IdentityText{"a", memory},
                "identity text must preserve embedded zero bytes");
        const auto prefixed = IdentityText::prefixed("revision:", astral, memory);
        require(prefixed.text() == "revision:a🌕",
                "derived identity must retain exact Unicode text");
        survivor = astral;
    }
    require(!lease.expired() && survivor.text() == "a🌕",
            "retained identity must pin its allocator");
    survivor = {};
    require(lease.expired() && upstream.counters().live_bytes == 0,
            "last payload release must deallocate before destroying the allocator");
}

// Retired dynamic IDs must be reclaimable even while a predecessor page remains pinned.
void retained_page_and_unique_churn() {
    CountingMemoryResource upstream;
    {
        auto memory = std::make_shared<RuntimeMemory>(&upstream);
        PagedArray<IdentityText, 8> current{memory};
        current.push_back(IdentityText{"before", memory});
        const auto single_item_bytes = memory->requests().live_bytes;
        current.push_back(IdentityText{"retired-tail", memory});
        {
            const auto partial_predecessor = current;
            current.pop_back();
            require(current.size() == 1 && current.at(0).text() == "before" &&
                        partial_predecessor.size() == 2 &&
                        partial_predecessor.at(1).text() == "retired-tail",
                    "partial pop must detach the shared page and preserve both predecessor values");
        }
        require(memory->requests().live_bytes == single_item_bytes,
                "retired partial-page text must release after its final predecessor");
        const auto predecessor = current;
        current.set(0, IdentityText{"after", memory});
        require(predecessor.at(0).text() == "before" && current.at(0).text() == "after",
                "page copy-on-write must preserve exact historical text");
        auto replace = [&](std::uint64_t ordinal) {
            std::array<char, 32> text;
            std::copy_n("revision:", 9, text.begin());
            const auto result = std::to_chars(text.data() + 9, text.data() + text.size(),
                                              1'000'000'000'000'000ULL + ordinal);
            if (result.ec != std::errc{})
                throw std::runtime_error("Churn fixture label overflow");
            current.set(
                0, IdentityText{{text.data(), static_cast<std::size_t>(result.ptr - text.data())},
                                memory});
        };
        for (std::uint64_t ordinal = 0; ordinal < 100; ++ordinal)
            replace(ordinal);
        const auto warmed = memory->upstream().allocations;
        const auto live = memory->requests().live_bytes;
        for (std::uint64_t ordinal = 100; ordinal < 10'100; ++ordinal)
            replace(ordinal);
        require(memory->upstream().allocations == warmed && memory->requests().live_bytes == live,
                "unique retired identities must recycle rather than retain history");
        require(predecessor.at(0).text() == "before",
                "churn must not overwrite pinned identity text");
        current.pop_back();
        require(current.size() == 0, "retired page must release its active identity");
    }
    require(upstream.counters().live_bytes == 0, "identity pages and pools must fully retire");
}

void identity_replay_receipts() {
    auto memory = std::make_shared<RuntimeMemory>();
    RuntimeIdentity identities{"quest", memory};
    require(issue(identities).text() == "quest:1", "native namespace must start at ordinal one");
    const std::array tape{IdentityText{"", memory}, IdentityText{"duplicate", memory},
                          IdentityText{"duplicate", memory}};
    identities.begin_replay(tape);
    const auto empty = issue(identities);
    require(empty.present() && empty.text().empty(),
            "replay must admit an explicit empty raw token");
    require(issue(identities).text() == "duplicate" && issue(identities).text() == "duplicate",
            "replay must consume duplicate tokens in their exact supplied order");
    require(identities.finish_replay() ==
                IdentityReplayReceipt{IdentityReplayStatus::matched, 3, 3},
            "complete tape must produce the exact matched receipt");
    require(!identities.replay_active(), "finished replay must release its active ownership");

    identities.begin_replay(tape);
    static_cast<void>(issue(identities));
    require(identities.finish_replay() == IdentityReplayReceipt{IdentityReplayStatus::unused, 1, 3},
            "remaining raw entropy must produce an unused receipt");
    identities.begin_replay({});
    const auto exhausted = identities.issue();
    require(!exhausted && exhausted.error() == IdentityIssue::replay_exhausted &&
                identities.finish_replay() ==
                    IdentityReplayReceipt{IdentityReplayStatus::exhausted, 0, 0},
            "exhausted replay must retain consumed/provided counts");
    require(issue(identities).text() == "quest:2",
            "replay must not advance native namespace entropy");
    static_cast<void>(issue(identities));
    require(issue(identities).text() == "quest:4",
            "discarding an issued token must never recycle it");
}

class FailingResource final : public std::pmr::memory_resource {
  public:
    explicit FailingResource(std::pmr::memory_resource *upstream) : upstream_(upstream) {}
    bool fail = false;

  private:
    void *do_allocate(std::size_t bytes, std::size_t alignment) override {
        if (fail)
            throw std::bad_alloc{};
        return upstream_->allocate(bytes, alignment);
    }
    void do_deallocate(void *pointer, std::size_t bytes, std::size_t alignment) override {
        upstream_->deallocate(pointer, bytes, alignment);
    }
    bool do_is_equal(const std::pmr::memory_resource &other) const noexcept override {
        return this == &other;
    }
    std::pmr::memory_resource *upstream_;
};

void allocation_failure_retains_predecessor() {
    CountingMemoryResource counted;
    FailingResource upstream{&counted};
    {
        auto memory = std::make_shared<RuntimeMemory>(&upstream);
        const IdentityText retained{"retained", memory};
        const auto live = memory->requests().live_bytes;
        const std::string large(131'072, 'x');
        upstream.fail = true;
        bool failed = false;
        try {
            const IdentityText rejected{large, memory};
        } catch (const std::bad_alloc &) {
            failed = true;
        }
        upstream.fail = false;
        require(failed && memory->requests().live_bytes == live && retained.text() == "retained",
                "allocation failure must retain previous text and leak no payload");
    }
    require(counted.counters().live_bytes == 0,
            "failed identity allocation must leave no retained pool");
}

} // namespace

void run_identity_tests() {
    text_order_and_last_lease();
    retained_page_and_unique_churn();
    identity_replay_receipts();
    allocation_failure_retains_predecessor();
}
