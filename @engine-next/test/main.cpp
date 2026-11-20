#include <cstdio>

void run_wire_tests();
void run_core_config_tests();
void run_journal_tests();
void run_identity_index_tests();
void run_session_tests();
void run_random_tests();
void run_config_tests();
void run_material_tests();
void run_gameplay_tests();
void run_world_index_tests();

int main() {
    run_wire_tests();
    run_core_config_tests();
    run_journal_tests();
    run_identity_index_tests();
    run_session_tests();
    run_random_tests();
    run_config_tests();
    run_material_tests();
    run_gameplay_tests();
    run_world_index_tests();
    std::puts("engine-next kernel tests passed");
    return 0;
}
