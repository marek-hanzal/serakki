#include "engine_symbol/service/read_symbol.hpp"
#include "numeric_fixture.hpp"
#include "runtime_id/service/read_runtime_id.hpp"
#include <stdexcept>
namespace {
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}
} // namespace
void run_identity_tests() {
    using namespace serakki;
    RuntimeIdAllocator identity;
    require(identity.issue() == 1 && identity.issue() == 2 && identity.cursor() == 2,
            "Identity cursor must issue ++last");
    const auto consumed = identity.issue();
    require(consumed == 3 && identity.cursor() == 3,
            "Discarded work must retain its issued cursor");
    RuntimeIdAllocator tail(max_runtime_id - 1);
    require(tail.issue() == max_runtime_id, "Last safe runtime ID must be issuable");
    bool rejected = false;
    try {
        static_cast<void>(tail.issue());
    } catch (const std::overflow_error &) {
        rejected = true;
    }
    require(rejected && tail.cursor() == max_runtime_id, "Exhaustion must reject before increment");
    require(read_runtime_id(numeric_fixture::Json::parse("1e0")) == 1 &&
                read_runtime_id(numeric_fixture::Json::parse("-0.0"), true) == 0 &&
                read_author_uid(numeric_fixture::Json::parse("4294967295.0")).value == UINT32_MAX,
            "Numeric admission must use Number value semantics");
    rejected = false;
    try {
        static_cast<void>(read_runtime_id(numeric_fixture::Json::parse("9007199254740992")));
    } catch (const std::invalid_argument &) {
        rejected = true;
    }
    require(rejected, "Runtime ID must not round outside safe range");
    auto source = numeric_fixture::config();
    source["items"]["4294967295"] = source["items"]["2"];
    source["items"]["4294967295"]["uid"] = UINT32_MAX;
    auto memory = std::make_shared<RuntimeMemory>();
    GameConfig config(source, memory);
    require(config.item({UINT32_MAX}) != nullptr && config.item({2}) != nullptr,
            "Sparse AuthorUID must retain exact u32 identity without dense-size allocation");
    require(memory->requests().live_bytes < 1000000, "Sparse UID caused allocation by UID maximum");
}
