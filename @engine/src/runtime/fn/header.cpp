#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "runtime/schema/header.hpp"
#include "uid/schema/uid.hpp"
#include "space/fn/find.hpp"

namespace serakki::runtime {

using neon::kNoSlot;
using serakki::clock::Clock;
using serakki::identity::Identity;

Clock Runtime::time() const noexcept {
    return header_.time;
}

serakki::identity::Identity Runtime::current_space() const noexcept {
    return header_.current_space;
}

serakki::identity::Identity Runtime::previous_space() const noexcept {
    return header_.previous_space;
}

serakki::uid::Uid Runtime::playlist_uid() const noexcept {
    return header_.playlist_uid;
}

bool Runtime::has_atmosphere_map() const noexcept {
    return header_.has_atmosphere_map;
}

void Runtime::set_time(Clock time) {
    if (header_.time == time) return;
    log_header();
    header_.time = time;
    dirty_ = true;
}

void Runtime::set_current_space(Identity space) {
    if (header_.current_space == space) return;
    log_header();
    header_.current_space = space;
    dirty_ = true;
}

void Runtime::set_previous_space(Identity space) {
    if (header_.previous_space == space) return;
    log_header();
    header_.previous_space = space;
    dirty_ = true;
}

void Runtime::set_playlist(serakki::uid::Uid uid) {
    if (header_.playlist_uid == uid) return;
    log_header();
    header_.playlist_uid = uid;
    dirty_ = true;
}

void Runtime::set_has_atmosphere_map(bool present) {
    if (header_.has_atmosphere_map == present) return;
    log_header();
    header_.has_atmosphere_map = present;
}

void Runtime::settle_history(Identity original_current) {
    if (original_current != 0 && original_current != header_.current_space &&
        serakki::space::find(spaces_, original_current) != kNoSlot) {
        set_previous_space(original_current);
    }
}

}
