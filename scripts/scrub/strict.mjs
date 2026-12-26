// An object that is copied from a recording says which keys it may have. A key that nobody
// named is an error: a later CLI version may put anything into it.
const words = (text) => (text ? text.trim().split(/\s+/) : []);
const plain = (value) => value === null || typeof value !== 'object' || (Array.isArray(value) && value.every(plain));

/**
 * Checks the keys of one object and gives it back. `kept` pass unchanged and hold no object,
 * `made` are replaced by the caller, `empty` may only be null.
 */
export function known(value, what, { kept, made, empty }) {
  const lists = { kept: words(kept), made: words(made), empty: words(empty) };
  for (const [key, field] of Object.entries(value)) {
    if (lists.made.includes(key)) continue;
    if (lists.kept.includes(key) && plain(field)) continue;
    if (lists.empty.includes(key) && field === null) continue;
    const listed = lists.kept.includes(key) || lists.empty.includes(key);
    const error = new Error(`${listed ? 'an unexpected value in the key' : 'the unknown key'} "${key}" in ${what}; give it a rule in scripts/scrub/`);
    throw Object.assign(error, { key });
  }
  return value;
}

/** Runs the work on one line of a file (`index`, or found from the error); an error names both. */
export function located(file, index, work) {
  try {
    return work();
  } catch (error) {
    const line = (typeof index === 'function' ? index(error) : index) + 1;
    throw new Error(`${file}, line ${line}: ${error.message}`, { cause: error });
  }
}
