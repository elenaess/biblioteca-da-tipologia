# Biblioteca Core — Android 2.0

The app still uses React Native views. The Expo local module bridges Kotlin to
the Rust catalogue index through JNI. Rust normalizes accents and searches
title, authors, translators, topic and school. The index is rebuilt only when
the input catalogue changes. An optional-module fallback preserves search on
platforms without the Rust library.

Kotlin uses Android SQLite to persist published catalogue records only. It
stores explicitly downloaded, published uploaded PDFs in the app's private
no-backup directory; the PDF reader prefers the local copy. Drafts and
publication bodies are not stored in that catalogue. Native image caching plus
stable object keys warm the first visible public covers.

## Build
From the Rust crate directory, with a configured Android SDK/NDK:
```sh
rustup target add aarch64-linux-android
cargo install cargo-ndk --locked
cargo test --locked
cargo ndk -t arm64-v8a -o ../android/src/main/jniLibs build --release --locked
```

The Android APK workflow performs these steps and verifies the shared library
is packaged. The first build targets ARM64, like the previous APK.

## Device verification before release
- Upgrade from the old signed APK; confirm data/session preservation.
- Browse cold online and offline, search accented titles and filter categories.
- Download an uploaded published PDF, reopen in airplane mode, remove copy.
- Confirm drafts never appear in the persisted catalogue.
- Test Google and Discord deep-link callbacks; the existing Supabase OAuth
  redirect must remain registered.
- Test reader progress, locale and cover sizing, translator reveal and order.
- Test the support link using the existing website's card/Pix payment page.

Offline quick-reader chapters and Google Drive documents are not included in
this first offline release. The support page opens in the secure system browser
rather than introducing a second payment integration. Performance gains should
be measured on-device rather than inferred from the implementation language.
