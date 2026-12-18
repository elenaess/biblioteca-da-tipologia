cmake_minimum_required(VERSION 3.22.1)
project(serafina_phonemas LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(serafina_phonemas SHARED
    bridge.cpp
    phonemas/src/phonemas_ptbr.cpp
    phonemas/src/phoneme_rules.cpp
    phonemas/src/syllabifier.cpp
)

target_include_directories(serafina_phonemas PRIVATE
    phonemas/include
    phonemas/src
)
