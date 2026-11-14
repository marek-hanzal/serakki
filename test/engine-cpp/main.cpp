#include <exception>
#include <iostream>

void run_memory_tests();
void run_spatial_tests();
void run_numeric_random_tests();
void run_identity_tests();
void run_condition_tests();

int main() {
    try {
        std::cerr << "[C++] memory and receipt ownership\n";
        run_memory_tests();
        std::cerr << "[C++] movement and material allocation\n";
        run_spatial_tests();
        std::cerr << "[C++] numeric admission and random streams\n";
        run_numeric_random_tests();
        std::cerr << "[C++] identity retirement and replay\n";
        run_identity_tests();
        std::cerr << "[C++] prepared Conditions\n";
        run_condition_tests();
        std::cout
            << "C++ memory, spatial, numeric/random, identity and Condition scenarios passed\n";
        return 0;
    } catch (const std::exception &error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
