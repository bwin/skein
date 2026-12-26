// Side-effect module for unit tests: put a memory backend, seeded from
// `globalThis.__skeinSeed`, behind the app's storage before a store module is
// imported. Load it before that module in the same `loadTs([...])` call.
import { installMemoryStorage } from '../../src/storage.ts'

installMemoryStorage(globalThis.__skeinSeed ?? {})
