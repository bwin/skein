import { useState } from 'react'
import { REPO } from '../../fixture-kit/workspace'

export function FormTextFields({ onAction }: { onAction: (text: string) => void }) {
  const [cwd, setCwd] = useState(REPO)
  const [badPath, setBadPath] = useState('C:\\work\\missing-workspace')
  const [search, setSearch] = useState('release')

  return (
    <section className="sb-form-card">
      <div className="sb-form-head">
        <span className="sb-cell-label">text fields</span>
        <span className="sb-readout">local state</span>
      </div>
      <label className="settings-field">
        <span className="settings-label">Default working directory</span>
        <input
          className="settings-input"
          value={cwd}
          spellCheck={false}
          onChange={(event) => {
            setCwd(event.currentTarget.value)
            onAction('edited the working directory')
          }}
        />
        <span className="settings-note">
          editable locally · {cwd.length} chars
        </span>
      </label>
      <label className="settings-field">
        <span className="settings-label">Session search</span>
        <div className="session-filter">
          <input
            type="search"
            value={search}
            placeholder="filter title, project, cwd…"
            aria-label="Filter sessions"
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              onAction('filtered sessions locally')
            }}
          />
          {search ? (
            <button
              type="button"
              className="text-button"
              onClick={() => setSearch('')}
            >
              clear
            </button>
          ) : null}
        </div>
        <span className="settings-note">filter · “{search || '—'}”</span>
      </label>
      <label className="settings-field">
        <span className="settings-label">Read-only field</span>
        <input
          className="settings-input"
          value="managed by the local bridge"
          disabled
        />
        <span className="settings-note">disabled · skipped by Tab</span>
      </label>
      <label className="settings-field">
        <span className="settings-label">Workspace path · error</span>
        <input
          className="settings-input"
          value={badPath}
          aria-invalid="true"
          aria-describedby="sb-forms-path-error"
          spellCheck={false}
          onChange={(event) => {
            setBadPath(event.currentTarget.value)
            onAction('edited the invalid path')
          }}
        />
        <span
          className="settings-warning"
          id="sb-forms-path-error"
          role="alert"
        >
          Path not found. Choose an existing folder before saving.
        </span>
      </label>
    </section>
  )
}
