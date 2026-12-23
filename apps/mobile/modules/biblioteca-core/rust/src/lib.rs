use serde::Deserialize;
use std::sync::{Mutex, OnceLock};
use unicode_normalization::UnicodeNormalization;

#[derive(Deserialize)]
struct Book {
    id: String,
    title: String,
    authors: Vec<String>,
    translators: Vec<String>,
    topics: Vec<String>,
    schools: Vec<String>,
}

struct Entry {
    id: String,
    text: String,
    topics: Vec<String>,
    schools: Vec<String>,
}

fn normalize(s: &str) -> String {
    // Match the shared TypeScript catalogue's NFD search semantics.
    s.nfd().filter(|c| !('\u{0300}'..='\u{036f}').contains(c))
        .collect::<String>().to_lowercase()
}

#[derive(Default)]
struct Index {
    raw: String,
    entries: Vec<Entry>,
}

impl Index {
    fn search(&mut self, raw: &str, query: &str, topic: &str, school: &str) -> Result<String, serde_json::Error> {
        if raw != self.raw {
            let books: Vec<Book> = serde_json::from_str(raw)?;
            self.entries = books.into_iter().map(|b| {
                let text = normalize(&std::iter::once(b.title)
                    .chain(b.authors).chain(b.translators).collect::<Vec<_>>().join(" "));
                Entry { id: b.id, text, topics: b.topics, schools: b.schools }
            }).collect();
            self.raw = raw.to_owned();
        }
        let normalized = normalize(query);
        let terms: Vec<_> = normalized.split_whitespace().collect();
        let ids: Vec<_> = self.entries.iter().filter(|b|
            (topic.is_empty() || b.topics.iter().any(|x| x == topic)) &&
            (school.is_empty() || b.schools.iter().any(|x| x == school)) &&
            terms.iter().all(|word| b.text.contains(word))
        ).map(|b| &b.id).collect();
        serde_json::to_string(&ids)
    }
}

static INDEX: OnceLock<Mutex<Index>> = OnceLock::new();

pub fn search_catalogue(raw: &str, query: &str, topic: &str, school: &str) -> Option<String> {
    INDEX.get_or_init(|| Mutex::new(Index::default())).lock().ok()?
        .search(raw, query, topic, school).ok()
}

#[cfg(any(target_os = "android", test))]
mod android {
    use super::search_catalogue;
    use jni::{JNIEnv, objects::{JObject, JString}, sys::jstring};
    use std::ptr::null_mut;

    #[no_mangle]
    pub extern "system" fn Java_br_org_bibliotecadatipologia_core_NativeRust_search(
        mut env: JNIEnv, _this: JObject, raw: JString, query: JString,
        topic: JString, school: JString,
    ) -> jstring {
        let run = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Option<jstring> {
            let raw: String = env.get_string(&raw).ok()?.into();
            let query: String = env.get_string(&query).ok()?.into();
            let topic: String = env.get_string(&topic).ok()?.into();
            let school: String = env.get_string(&school).ok()?.into();
            let result = search_catalogue(&raw, &query, &topic, &school)?;
            Some(env.new_string(result).ok()?.into_raw())
        }));
        run.ok().flatten().unwrap_or(null_mut())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const BOOKS: &str = r#"[{"id":"a","title":"Caráter e Neurose","authors":["Claudio Naranjo"],"translators":["Vitória"],"topics":["eneagrama"],"schools":[]},{"id":"b","title":"Соционика","authors":[],"translators":[],"topics":["socionics"],"schools":["SHS"]}]"#;
    #[test]
    fn accents_and_multiple_terms() {
        let mut index = Index::default();
        assert_eq!(index.search(BOOKS, "  CARATER vitoria ", "eneagrama", "").unwrap(), r#"["a"]"#);
        assert_eq!(index.search(BOOKS, "соци", "socionics", "SHS").unwrap(), r#"["b"]"#);
        assert_eq!(index.search(BOOKS, "", "socionics", "SSS").unwrap(), "[]");
        assert_eq!(index.search("[]", "", "", "").unwrap(), "[]");
        assert!(index.search("malformed", "", "", "").is_err());
    }
}
