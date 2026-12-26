import { useState } from 'react'
import { useSessionsStore } from '../sessions'
import type { McpConsentRequest, McpServerInfo } from '../sessions'
import { Tooltip } from './Tooltip'
import { Modal } from './ui/Modal'

function commandLine(server: McpServerInfo): string {
  if (server.command) {
    return server.argsDisplay
      ? `${server.command} ${server.argsDisplay}`
      : server.command
  }
  return server.url ?? 'no command or URL'
}

/**
 * Project MCP consent sheet. Rendered once by App and driven by the store:
 * a draft's create and the first send to a session without a process await a
 * decision before their POST. Opening or selecting a session never asks.
 *
 * Default is none. "Start without" and a partial selection both add
 * `--strict-mcp-config`, so user/local config-file servers are skipped too.
 * It is a security prompt: a press on the scrim does not dismiss it.
 */
export function McpConsent() {
  const request = useSessionsStore((state) => state.mcpConsent)
  const resolve = useSessionsStore((state) => state.resolveMcpConsent)
  if (!request) return null
  // A new inspection is a new sheet: it starts with nothing approved.
  const requestKey = `${request.mode}\u0000${request.cwd}\u0000${request.info.hash ?? 'no-hash'}`
  return <ConsentSheet key={requestKey} request={request} resolve={resolve} />
}

function ConsentSheet({
  request,
  resolve,
}: {
  request: McpConsentRequest
  resolve: ReturnType<typeof useSessionsStore.getState>['resolveMcpConsent']
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const servers = request.info.servers
  const count = selected.size
  const allSelected = servers.length > 0 && count === servers.length
  const resume = request.mode === 'attach'

  const toggle = (name: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const selectAll = () => {
    setSelected(new Set(servers.map((server) => server.name)))
  }

  const clear = () => setSelected(new Set())

  const cancel = () => resolve({ cancel: true })
  const startWithout = () => resolve({ servers: [] })
  const startWith = () => {
    if (count === 0) return
    resolve({ servers: Array.from(selected) })
  }

  const title = request.info.error
    ? 'This project’s .mcp.json needs attention.'
    : `This project defines ${servers.length} MCP server${
        servers.length === 1 ? '' : 's'
      }.`
  const filePath = request.info.filePath || `${request.cwd}/.mcp.json`

  return (
    <Modal
      layer="consent"
      dismissOnScrim={false}
      onDismiss={cancel}
      labelledBy="mcp-consent-title"
      describedBy="mcp-consent-desc"
      scrimClassName="mcp-consent-scrim"
      className="mcp-consent"
    >
      <header className="mcp-consent-head">
        <div className="mcp-consent-eyebrow">
          Project MCP consent · {resume ? 'before the session resumes' : 'before the session starts'}
        </div>
        <h3 id="mcp-consent-title">{title}</h3>
        <Tooltip content={filePath}>
          <p className="mcp-consent-path">
            {filePath} · detected just now
          </p>
        </Tooltip>
      </header>

      <div className="mcp-consent-body">
        <div className="mcp-consent-sec">
          <b>claude -p loads these before asking.</b>
          <p id="mcp-consent-desc">
            Print mode skips the interactive project-MCP trust prompt, so this
            sheet is the gate. Only checked servers will run. Starting without
            project servers — or with a subset — adds{' '}
            <code>--strict-mcp-config</code>, which also skips user and local
            config-file MCP servers for this session.
          </p>
        </div>

        {request.info.error ? (
          <div className="mcp-consent-error" role="alert">
            <b>No servers can be read from this file.</b>
            <p>{request.info.error}</p>
            <p>
              Starting without project servers is still available and adds{' '}
              <code>--strict-mcp-config</code>.
            </p>
          </div>
        ) : null}

        {servers.length > 0 ? (
          <ConsentServerList
            servers={servers}
            selected={selected}
            onToggle={toggle}
          />
        ) : null}

        <div className="mcp-consent-tools">
          <span className="mcp-consent-count">
            {count} of {servers.length} approved
          </span>
          <span className="mcp-consent-spacer" />
          <button
            type="button"
            className="btn mcp-consent-mini"
            onClick={selectAll}
            disabled={servers.length === 0 || allSelected}
          >
            select all
          </button>
          <button
            type="button"
            className="btn mcp-consent-mini"
            onClick={clear}
            disabled={count === 0}
          >
            clear
          </button>
        </div>

        <p className="mcp-consent-note">
          Approval is stored app-side, keyed by project path + a hash of{' '}
          <code>.mcp.json</code>, and re-prompted when the file changes. It is
          not the CLI’s <code>hasTrustDialogAccepted</code> flag and is never
          granted because the repo is trusted. “Start without” is not saved.
        </p>
      </div>

      <ConsentFoot
        count={count}
        total={servers.length}
        resume={resume}
        onCancel={cancel}
        onStartWithout={startWithout}
        onStartWith={startWith}
      />
    </Modal>
  )
}

function ConsentServerList({
  servers,
  selected,
  onToggle,
}: {
  servers: McpServerInfo[]
  selected: Set<string>
  onToggle: (name: string) => void
}) {
  return (
    <div
      className="mcp-consent-list"
      role="group"
      aria-label="Project MCP servers"
    >
      {servers.map((server) => {
        const line = commandLine(server)
        return (
          <label key={server.name} className="mcp-consent-item">
            <input
              type="checkbox"
              className="mcp-consent-check"
              checked={selected.has(server.name)}
              onChange={() => onToggle(server.name)}
            />
            <span className="mcp-consent-main">
              <span className="mcp-consent-top">
                <span className="mcp-consent-name">{server.name}</span>
                <span className="mcp-consent-tag">project</span>
                <span className="mcp-consent-tag">{server.type}</span>
                {server.hasSecret ? (
                  <span className="mcp-consent-tag is-secret">
                    secrets hidden
                  </span>
                ) : null}
              </span>
              <Tooltip content={line}>
                <span className="mcp-consent-cmd">{line}</span>
              </Tooltip>
              <span
                className={`mcp-consent-risk${
                  server.type === 'stdio' ? ' is-high' : ''
                }`}
              >
                {server.risk}
              </span>
            </span>
          </label>
        )
      })}
    </div>
  )
}

function ConsentFoot({
  count,
  total,
  resume,
  onCancel,
  onStartWithout,
  onStartWith,
}: {
  count: number
  total: number
  resume: boolean
  onCancel: () => void
  onStartWithout: () => void
  onStartWith: () => void
}) {
  const verb = resume ? 'resume' : 'start'
  return (
    <footer className="mcp-consent-foot">
      <span className="mcp-consent-foot-count">
        {count} of {total} approved
      </span>
      <span className="mcp-consent-spacer" />
      <button type="button" className="btn" onClick={onCancel}>
        cancel
      </button>
      <button type="button" className="btn" onClick={onStartWithout}>
        {verb} without project servers
      </button>
      <Tooltip
        content={
          count === 0
            ? `Select at least one project server, or ${verb} without them`
            : undefined
        }
      >
        <button
          type="button"
          className="btn btn-primary"
          onClick={onStartWith}
          aria-disabled={count === 0 || undefined}
        >
          {verb} with {count} approved
        </button>
      </Tooltip>
    </footer>
  )
}
