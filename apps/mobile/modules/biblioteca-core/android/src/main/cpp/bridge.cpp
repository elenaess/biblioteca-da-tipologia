#include <jni.h>
#include <cstdint>
#include "phonemas_ptbr.h"

extern "C" JNIEXPORT jlongArray JNICALL
Java_br_org_bibliotecadatipologia_core_ParadeeEngine_tokenize(
    JNIEnv* env, jobject, jstring input
) {
    const char* text = env->GetStringUTFChars(input, nullptr);
    if (!text) return nullptr;

    int64_t tokens[512] = {};
    int count = phonemas_ptbr_text_to_tokens(text, tokens, 512);

    env->ReleaseStringUTFChars(input, text);

    if (count < 0 || count > 512) return nullptr;

    jlong result[512];
    for (int i = 0; i < count; i++) {
        result[i] = static_cast<jlong>(tokens[i]);
    }

    jlongArray output = env->NewLongArray(count);
    if (output) env->SetLongArrayRegion(output, 0, count, result);
    return output;
}
