import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react'
import { EffortControl } from '../components/ui/EffortControl'
import { StatusBadge } from '../components/StatusBadge'
import { StatusDot, StatusPill } from '../components/ui/StatusDot'
import { Tooltip } from '../components/Tooltip'
import {
  COVERAGE,
  LEVELS,
  STORIES,
  STORIES_BY_ID,
  defaultVariant,
  findStory,
  storiesForLevel,
  storyHref,
  type CoverageRow,
  type Story,
  type StoryLevel,
  type StoryPlatform,
  type StoryVariant,
} from './stories'
import { installHarness, installNetworkGuard } from './harness'
import './storybook.css'

type Viewport = 'fluid' | '1200' | '800' | '480'

const VIEWPORTS: { id: Viewport; label: string }[] = [
  { id: 'fluid', label: 'Fluid' },
  { id: '1200', label: '1200' },
  { id: '800', label: '800' },
  { id: '480', label: '480' },
]

type Route =
  | { kind: 'landing' }
  | { kind: 'level'; level: StoryLevel }
  | { kind: 'story'; level: StoryLevel; story: Story }
  | { kind: 'notfound'; raw: string }

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/$/, '')
  if (!path) return { kind: 'landing' }
  const [first, second] = path.split('/')
  const level = LEVELS.find((item) => item.id === first)
  if (!level) return { kind: 'notfound', raw: path }
  if (!second) return { kind: 'level', level: level.id }
  const story = findStory(level.id, second)
  if (!story) return { kind: 'notfound', raw: path }
  return { kind: 'story', level: level.id, story }
}

function useHashRoute(): Route {
  const [hash, setHash] = useState(() =>
    typeof window === 'undefined' ? '' : window.location.hash,
  )
  useEffect(() => {
    const onHash = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return useMemo(() => parseRoute(hash), [hash])
}

function levelMeta(level: StoryLevel) {
  return LEVELS.find((item) => item.id === level) ?? LEVELS[0]
}

function StoryCanvas({
  story,
  variant,
  viewport,
  preview,
  platform,
}: {
  story: Story
  variant: string
  viewport: Viewport
  preview: boolean
  platform: StoryPlatform
}) {
  const width = preview || viewport === 'fluid' ? '100%' : `${viewport}px`
  const useFrame = !preview && (viewport === '800' || viewport === '480')
  if (useFrame) {
    const params = new URLSearchParams({
      storybook: '1',
      embed: `${story.level}/${story.id}`,
      v: variant,
      p: platform,
    })
    return (
      <div
        className="sb-canvas-frame"
        style={{ '--sb-stage-h': `${story.canvasHeight}px` } as CSSProperties}
      >
        <div className="sb-canvas-scroll">
          <div className="sb-stage-shell" style={{ width }}>
            <iframe
              className="sb-story-iframe"
              title={`${story.title} at ${viewport}px`}
              src={`?${params.toString()}`}
            />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div
      className="sb-canvas-frame"
      style={{ '--sb-stage-h': `${story.canvasHeight}px` } as CSSProperties}
    >
      <div className="sb-canvas-scroll">
        <div className="sb-stage-shell" style={{ width }}>
          <div className={`sb-stage sb-stage--${story.layout}`}>
            <div
              className={`sb-live sb-live--${story.layout}`}
              key={`${story.id}:${variant}:${platform}`}
            >
              {story.render({ variant, preview, platform })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function StoryPreview({ story }: { story: Story }) {
  const ref = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    ref.current?.setAttribute('inert', '')
  }, [story.id])
  // Some production surfaces (settings, the palette, the draft) move focus on
  // mount. A preview is a static specimen, so restore the page scroll after
  // those effects land.
  useEffect(() => {
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('.sb-main')?.scrollTo({ top: 0 })
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (second) cancelAnimationFrame(second)
    }
  }, [])
  return (
    <div
      className="sb-preview"
      ref={ref}
      aria-hidden="true"
      style={{ height: story.previewHeight }}
    >
      <StoryCanvas
        story={story}
        variant={defaultVariant(story)}
        viewport="fluid"
        preview
        platform="web"
      />
    </div>
  )
}

function StoryCard({ story }: { story: Story }) {
  return (
    <article className="sb-card">
      <a
        className="sb-card-hit"
        href={storyHref(story)}
        aria-label={`Open ${story.title}`}
      />
      <StoryPreview story={story} />
      <div className="sb-card-body">
        <div className="sb-card-meta">
          <span>{levelMeta(story.level).title}</span>
          <span>{story.id}</span>
        </div>
        <h3 className="sb-card-title">{story.title}</h3>
        <p className="sb-card-blurb">{story.blurb}</p>
        <div className="sb-card-foot">
          <span>
            {story.variants?.length
              ? `${story.variants.length} variants`
              : 'one state'}
          </span>
          <span className="sb-card-open">open story →</span>
        </div>
      </div>
    </article>
  )
}

function NavSearch({ onNavigate }: { onNavigate?: () => void }) {
  const [query, setQuery] = useState('')
  const results = useMemo(() => {
    const clean = query.trim().toLowerCase()
    if (!clean) return []
    const ranked = STORIES.map((story) => {
      const title = story.title.toLowerCase()
      const compactTitle = title.replace(/[^a-z0-9]/g, '')
      const compactQuery = clean.replace(/[^a-z0-9]/g, '')
      const id = `${story.level}/${story.id}`.toLowerCase()
      const haystack = [
        story.title,
        story.id,
        story.level,
        story.blurb,
        story.source,
        ...story.notes,
      ]
        .join(' ')
        .toLowerCase()
      if (!clean.split(/\s+/).every((part) => haystack.includes(part))) return null
      const score =
        compactTitle === compactQuery
          ? 0
          : compactTitle.includes(compactQuery)
            ? 1
            : id.includes(clean) || id.includes(compactQuery)
              ? 2
              : 3
      return { story, score }
    }).filter((entry): entry is { story: Story; score: number } => entry !== null)
    ranked.sort((left, right) => left.score - right.score)
    return ranked.slice(0, 18).map((entry) => entry.story)
  }, [query])
  const go = (story: Story) => {
    window.location.hash = storyHref(story).slice(1)
    setQuery('')
    onNavigate?.()
  }
  return (
    <div className="sb-search">
      <div className="sb-search-field">
        <span className="sb-search-mark" aria-hidden="true">
          /
        </span>
        <input
          type="search"
          value={query}
          placeholder="search stories…"
          spellCheck={false}
          aria-label="Search stories"
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results[0]) {
              event.preventDefault()
              go(results[0])
            }
            if (event.key === 'Escape') setQuery('')
          }}
        />
      </div>
      {query.trim() ? (
        <div className="sb-search-results" role="listbox" aria-label="Story search results">
          {results.length === 0 ? (
            <div className="sb-search-empty">No story matches that search.</div>
          ) : (
            results.map((story) => (
              <button
                type="button"
                className="sb-search-result"
                key={story.id}
                role="option"
                aria-selected={false}
                onClick={() => go(story)}
              >
                <span className="sb-search-result-title">{story.title}</span>
                <span className="sb-search-result-meta">
                  {levelMeta(story.level).title} · {story.id}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

function LeftNav({ route }: { route: Route }) {
  const activeLevel =
    route.kind === 'level' || route.kind === 'story' ? route.level : null
  const activeStory = route.kind === 'story' ? route.story.id : null
  return (
    <aside className="sb-nav" aria-label="Storybook navigation">
      <a className="sb-brand" href="#/">
        <span className="sb-brand-mark">skein</span>
        <span className="sb-brand-slash">/</span>
        <span className="sb-brand-tail">storybook</span>
      </a>
      <NavSearch />
      <nav className="sb-nav-levels" aria-label="Levels">
        <a
          className={`sb-nav-overview${route.kind === 'landing' ? ' is-active' : ''}`}
          href="#/"
          aria-current={route.kind === 'landing' ? 'page' : undefined}
        >
          <span>Overview</span>
          <span className="sb-nav-count">{STORIES.length}</span>
        </a>
        {LEVELS.map((level) => {
          const list = storiesForLevel(level.id)
          return (
            <div className="sb-nav-group" key={level.id}>
              <a
                className={`sb-nav-level${activeLevel === level.id ? ' is-active' : ''}`}
                href={`#/${level.id}`}
                aria-current={route.kind === 'level' ? 'page' : undefined}
              >
                <span className="sb-nav-kicker">{level.kicker}</span>
                <span>{level.title}</span>
                <span className="sb-nav-count">{list.length}</span>
              </a>
              <div className="sb-nav-stories">
                {list.map((story) => (
                  <a
                    className={`sb-nav-story${activeStory === story.id ? ' is-active' : ''}`}
                    href={storyHref(story)}
                    key={story.id}
                    aria-current={activeStory === story.id ? 'page' : undefined}
                  >
                    {story.title}
                  </a>
                ))}
              </div>
            </div>
          )
        })}
      </nav>
      <div className="sb-nav-foot">
        <div className="sb-nav-status">
          <span className="sb-live-dot" />
          <span>local fixture harness</span>
        </div>
        <div className="sb-nav-sub">
          <span>0 API requests</span>
          <span>{COVERAGE.length} files audited</span>
        </div>
      </div>
    </aside>
  )
}

function Crumbs({ route }: { route: Route }) {
  const level = route.kind === 'level' || route.kind === 'story' ? levelMeta(route.level) : null
  return (
    <nav className="sb-crumbs" aria-label="Breadcrumb">
      <a href="#/">library</a>
      {level ? (
        <>
          <span className="sb-crumb-sep">/</span>
          <a href={`#/${level.id}`}>{level.title}</a>
        </>
      ) : null}
      {route.kind === 'story' ? (
        <>
          <span className="sb-crumb-sep">/</span>
          <span className="sb-crumb-current">{route.story.title}</span>
        </>
      ) : null}
    </nav>
  )
}

function HeroSpecimen() {
  const [effort, setEffort] = useState('high')
  return (
    <aside className="sb-hero-specimen" aria-label="Live component specimen">
      <div className="sb-specimen-head">
        <span>live specimen</span>
        <span>01</span>
      </div>
      <div className="sb-specimen-body">
        <div className="sb-specimen-label">
          <span>EffortControl</span>
          <span className="sb-readout">{effort || 'CLI default'}</span>
        </div>
        <EffortControl label="Live effort specimen" value={effort} onChange={setEffort} />
        <div className="sb-specimen-divider" />
        <div className="sb-specimen-row">
          <StatusBadge status="running" />
          <span className="sb-specimen-dots">
            <StatusDot word="done" />
            <StatusDot word="failed" />
            <StatusDot word="launched" />
          </span>
        </div>
        <div className="sb-specimen-row">
          <span className="tag">depth 1</span>
          <span className="tag tag-async">async</span>
          <span className="queue-badge is-queued">queued</span>
        </div>
      </div>
      <div className="sb-specimen-foot">
        Real EffortControl + StatusBadge · state is local
      </div>
    </aside>
  )
}

function FoundationStrip() {
  const swatches = ['--accent', '--run', '--done', '--fail', '--async', '--queued']
  return (
    <section className="sb-strip" aria-labelledby="sb-strip-title">
      <div className="sb-strip-head">
        <div>
          <div className="sb-section-kicker">foundations · live styles</div>
          <h2 className="sb-strip-title" id="sb-strip-title">
            The vocabulary before the components
          </h2>
        </div>
        <a className="sb-text-link" href="#/foundations">
          open foundations →
        </a>
      </div>
      <div className="sb-strip-grid">
        <div className="sb-strip-panel">
          <div className="sb-strip-panel-label">tokens</div>
          <div className="sb-swatch-row">
            {swatches.map((token) => (
              <Tooltip key={token} content={token}>
                <span
                  className="sb-swatch"
                  style={{ background: `var(${token})` }}
                />
              </Tooltip>
            ))}
          </div>
          <div className="sb-strip-panel-foot">accent · run · done · fail · async · queued</div>
        </div>
        <div className="sb-strip-panel">
          <div className="sb-strip-panel-label">type</div>
          <div className="brand sb-strip-brand">
            skein<span className="brand-slash">/</span>sessions
          </div>
          <div className="session-title sb-strip-title-sm">
            Audit exporter dead branches
          </div>
        </div>
        <div className="sb-strip-panel">
          <div className="sb-strip-panel-label">buttons</div>
          <div className="sb-strip-buttons">
            <a className="btn btn-primary" href="#/controls/queue-panel">
              queue
            </a>
            <a className="btn" href="#/controls/effort">
              effort
            </a>
            <a className="btn" href="#/views/settings-modal">
              settings
            </a>
          </div>
          <div className="sb-strip-panel-foot">real .btn surfaces · links, not dead buttons</div>
        </div>
        <div className="sb-strip-panel">
          <div className="sb-strip-panel-label">labels & dots</div>
          <div className="sb-label-row">
            <span className="tag">depth 1</span>
            <span className="queue-badge is-queued">queued</span>
            <StatusPill word="active" />
          </div>
          <div className="sb-dot-row">
            <StatusDot word="working" />
            <span className="sb-muted">working</span>
            <StatusDot word="done" />
            <span className="sb-muted">done</span>
            <StatusDot word="failed" />
            <span className="sb-muted">failed</span>
          </div>
        </div>
      </div>
    </section>
  )
}

function LandingPage() {
  const featured = ['session-view', 'composer', 'task-card']
    .map((id) => STORIES_BY_ID.get(id))
    .filter((story): story is Story => Boolean(story))
  const covered = COVERAGE.filter((row) => row.status !== 'excluded').length
  const componentFiles = COVERAGE.filter((row) => row.file !== 'App.tsx').length
  return (
    <div className="sb-landing">
      <section className="sb-hero">
        <div className="sb-hero-copy">
          <div className="sb-eyebrow">
            <span className="sb-live-dot" />
            live component storybook · no network
          </div>
          <h1 className="sb-hero-title">
            Every surface,
            <br />
            rendered by the app itself.
          </h1>
          <p className="sb-hero-blurb">
            A first-class route over the real production components. Fixture data
            and stubbed store actions keep the app interactive while the session
            API, SSE stream and model probes stay completely out of the picture.
          </p>
          <div className="sb-hero-actions">
            <a className="btn btn-primary" href="#/views/session-view">
              open a live session
            </a>
            <a className="btn" href="#/views">
              browse all views
            </a>
            <a className="text-button" href="#/foundations">
              explore the four levels →
            </a>
          </div>
          <dl className="sb-stats">
            <div className="sb-stat">
              <dt>stories</dt>
              <dd>{STORIES.length}</dd>
            </div>
            <div className="sb-stat">
              <dt>levels</dt>
              <dd>04</dd>
            </div>
            <div className="sb-stat">
              <dt>components</dt>
              <dd>{componentFiles}</dd>
            </div>
            <div className="sb-stat">
              <dt>covered files</dt>
              <dd>
                {covered}/{COVERAGE.length}
              </dd>
            </div>
          </dl>
        </div>
        <HeroSpecimen />
      </section>

      <FoundationStrip />

      <section className="sb-levels" aria-labelledby="sb-levels-title">
        <div className="sb-section-head">
          <div>
            <div className="sb-section-kicker">the four levels</div>
            <h2 className="sb-section-title" id="sb-levels-title">
              From a token to a whole session
            </h2>
          </div>
          <div className="sb-section-meta">
            {LEVELS.length} categories · {STORIES.length} stories
          </div>
        </div>
        <div className="sb-level-grid">
          {LEVELS.map((level) => {
            const list = storiesForLevel(level.id)
            return (
              <a className="sb-level-card" href={`#/${level.id}`} key={level.id}>
                <div className="sb-level-top">
                  <span className="sb-level-kicker">{level.kicker}</span>
                  <span className="sb-level-count">
                    {list.length} {list.length === 1 ? 'story' : 'stories'}
                  </span>
                </div>
                <h3 className="sb-level-title">{level.title}</h3>
                <p className="sb-level-blurb">{level.description}</p>
                <div className="sb-level-foot">
                  <span>{list[0]?.title}</span>
                  <span className="sb-level-arrow">→</span>
                </div>
              </a>
            )
          })}
        </div>
      </section>

      <section className="sb-featured" aria-labelledby="sb-featured-title">
        <div className="sb-section-head">
          <div>
            <div className="sb-section-kicker">featured · live</div>
            <h2 className="sb-section-title" id="sb-featured-title">
              Not screenshots
            </h2>
          </div>
          <div className="sb-section-meta">clipped live canvases · controls stay inert in previews</div>
        </div>
        <div className="sb-featured-grid">
          {featured.map((story) => (
            <StoryCard story={story} key={story.id} />
          ))}
        </div>
      </section>

      <CoverageTable />
    </div>
  )
}

function CoverageStatus({ row }: { row: CoverageRow }) {
  if (row.status === 'story') return <span className="sb-coverage-badge is-story">story</span>
  if (row.status === 'parent') {
    return <span className="sb-coverage-badge is-parent">covered by parent</span>
  }
  return <span className="sb-coverage-badge is-excluded">excluded</span>
}

function CoverageTable() {
  const counts = {
    story: COVERAGE.filter((row) => row.status === 'story').length,
    parent: COVERAGE.filter((row) => row.status === 'parent').length,
    excluded: COVERAGE.filter((row) => row.status === 'excluded').length,
  }
  const componentFiles = COVERAGE.filter((row) => row.file !== 'App.tsx').length
  return (
    <section className="sb-coverage" aria-labelledby="sb-coverage-title">
      <div className="sb-section-head">
        <div>
          <div className="sb-section-kicker">coverage · every file accounted for</div>
          <h2 className="sb-section-title" id="sb-coverage-title">
            The production component audit
          </h2>
        </div>
        <div className="sb-coverage-counts">
          <span className="sb-coverage-badge is-story">{counts.story} file stories</span>
          <span className="sb-coverage-badge is-parent">{counts.parent} parents</span>
          <span className="sb-coverage-badge is-excluded">{counts.excluded} excluded</span>
        </div>
      </div>
      <div className="sb-table-wrap">
        <table className="sb-coverage-table">
          <thead>
            <tr>
              <th scope="col">file</th>
              <th scope="col">coverage</th>
              <th scope="col">where</th>
              <th scope="col">note</th>
            </tr>
          </thead>
          <tbody>
            {COVERAGE.map((row) => {
              const story = row.story ? STORIES_BY_ID.get(row.story) : undefined
              return (
                <tr key={row.file}>
                  <td>
                    <code>{row.file}</code>
                  </td>
                  <td>
                    <CoverageStatus row={row} />
                  </td>
                  <td>
                    {story ? (
                      <a className="sb-table-link" href={storyHref(story)}>
                        {story.level}/{story.id}
                      </a>
                    ) : (
                      <span className="sb-muted">
                        {row.status === 'parent' ? 'parent component' : 'not shown'}
                      </span>
                    )}
                  </td>
                  <td className="sb-coverage-note">{row.note}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="sb-coverage-foot">
        All {componentFiles} files in <code>app/src/components/*.tsx</code> and the App
        shell are listed. Mock-gallery components are deliberately excluded: the
        storybook imports fixture data only, never a <code>Mock*</code> component.
      </p>
    </section>
  )
}

function LevelPage({ level }: { level: StoryLevel }) {
  const meta = levelMeta(level)
  const list = storiesForLevel(level)
  return (
    <div className="sb-level-page">
      <header className="sb-page-head">
        <div className="sb-section-kicker">level {meta.kicker}</div>
        <h1 className="sb-page-title">{meta.title}</h1>
        <p className="sb-page-blurb">{meta.description}</p>
        <div className="sb-page-meta">
          <span>{list.length} stories</span>
          <span>·</span>
          <span>real components only</span>
        </div>
      </header>
      <div className="sb-card-grid">
        {list.map((story) => (
          <StoryCard story={story} key={story.id} />
        ))}
      </div>
      <nav className="sb-level-foot-nav" aria-label="Other levels">
        <span className="sb-muted">Continue</span>
        {LEVELS.filter((item) => item.id !== level).map((item) => (
          <a href={`#/${item.id}`} key={item.id}>
            {item.title} →
          </a>
        ))}
      </nav>
    </div>
  )
}

function VariantTabs({
  story,
  value,
  onChange,
}: {
  story: Story
  value: string
  onChange: (next: string) => void
}) {
  if (!story.variants || story.variants.length === 0) return null
  return (
    <div className="sb-variant-tabs" role="group" aria-label="Story variants">
      {story.variants.map((variant: StoryVariant) => (
        <Tooltip key={variant.id} content={variant.hint}>
          <button
            type="button"
            className={`sb-variant-tab${variant.id === value ? ' is-active' : ''}`}
            aria-pressed={variant.id === value}
            onClick={() => onChange(variant.id)}
          >
            {variant.label}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

function SurfaceControl({
  value,
  onChange,
}: {
  value: StoryPlatform
  onChange: (next: StoryPlatform) => void
}) {
  return (
    <div
      className="sb-surface-control"
      role="group"
      aria-label="Preview surface"
    >
      <span className="sb-surface-label">surface</span>
      {(['web', 'app'] as const).map((platform) => (
        <button
          type="button"
          className={`sb-surface${value === platform ? ' is-active' : ''}`}
          aria-pressed={value === platform}
          onClick={() => onChange(platform)}
          key={platform}
        >
          {platform}
        </button>
      ))}
    </div>
  )
}

function ViewportControl({
  value,
  onChange,
}: {
  value: Viewport
  onChange: (next: Viewport) => void
}) {
  return (
    <div className="sb-viewport-control" role="group" aria-label="Canvas width">
      {VIEWPORTS.map((viewport) => (
        <button
          type="button"
          className={`sb-viewport${value === viewport.id ? ' is-active' : ''}`}
          aria-pressed={value === viewport.id}
          onClick={() => onChange(viewport.id)}
          key={viewport.id}
        >
          {viewport.label}
        </button>
      ))}
    </div>
  )
}

function DetailPage({ story }: { story: Story }) {
  const [variant, setVariant] = useState(() => defaultVariant(story))
  const [viewport, setViewport] = useState<Viewport>('fluid')
  const [platform, setPlatform] = useState<StoryPlatform>('web')
  useEffect(() => {
    setVariant(defaultVariant(story))
    setViewport('fluid')
    setPlatform('web')
  }, [story])
  return (
    <div className="sb-detail">
      <header className="sb-detail-head">
        <div className="sb-detail-kicker">
          {levelMeta(story.level).kicker} · {levelMeta(story.level).title}
        </div>
        <h1 className="sb-detail-title">{story.title}</h1>
        <p className="sb-detail-blurb">{story.blurb}</p>
        <div className="sb-detail-meta">
          <code>{story.source}</code>
          <span>·</span>
          <span>{story.variants?.length ?? 1} state{(story.variants?.length ?? 1) === 1 ? '' : 's'}</span>
        </div>
      </header>
      <div className="sb-detail-toolbar">
        <VariantTabs story={story} value={variant} onChange={setVariant} />
        {story.platformAware ? (
          <SurfaceControl value={platform} onChange={setPlatform} />
        ) : null}
        <span className="sb-toolbar-spacer" />
        <ViewportControl value={viewport} onChange={setViewport} />
      </div>
      <StoryCanvas
        story={story}
        variant={variant}
        viewport={viewport}
        preview={false}
        platform={platform}
      />
      <div className="sb-detail-grid">
        <section className="sb-detail-card">
          <h2>Notes</h2>
          <ul>
            {story.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
        <section className="sb-detail-card">
          <h2>Behavior</h2>
          <ul>
            {story.behavior.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="sb-detail-card">
          <h2>Accessibility</h2>
          <ul>
            {story.accessibility.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      </div>
      <div className="sb-detail-foot">
        <div className="sb-detail-source">
          <span className="sb-section-kicker">source file</span>
          <code>{story.source}</code>
        </div>
        <div className="sb-detail-used">
          <span className="sb-section-kicker">used in</span>
          <div className="sb-used-links">
            {story.usedIn.map((link) =>
              link.href ? (
                <a href={link.href} key={link.label}>
                  {link.label}
                </a>
              ) : (
                <span key={link.label}>{link.label}</span>
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function NotFoundPage({ route }: { route: Route }) {
  return (
    <div className="sb-notfound">
      <div className="sb-section-kicker">404</div>
      <h1 className="sb-page-title">No story at that route</h1>
      <p className="sb-page-blurb">
        {route.kind === 'notfound' ? (
          <>
            <code>{route.raw}</code> is not in the registry.
          </>
        ) : (
          'That route is not in the registry.'
        )}
      </p>
      <a className="btn btn-primary" href="#/">
        back to overview
      </a>
    </div>
  )
}

function MainContent({
  route,
  mainRef,
}: {
  route: Route
  mainRef: RefObject<HTMLElement>
}) {
  return (
    <main className="sb-main" ref={mainRef}>
      <div className="sb-topline">
        <Crumbs route={route} />
        <div className="sb-topline-right">
          <span className="sb-live-dot" />
          <span>local · fixture stores</span>
          <span className="sb-topline-slash">/</span>
          <span>0 API</span>
        </div>
      </div>
      {route.kind === 'landing' ? <LandingPage /> : null}
      {route.kind === 'level' ? <LevelPage level={route.level} /> : null}
      {route.kind === 'story' ? <DetailPage story={route.story} /> : null}
      {route.kind === 'notfound' ? <NotFoundPage route={route} /> : null}
      <footer className="sb-foot">
        <span>skein / storybook</span>
        <span className="sb-foot-dot">·</span>
        <span>all components live · fixtures are local</span>
        <span className="sb-foot-spacer" />
        <a href="#/foundations">foundations</a>
        <a href="#/controls">controls</a>
        <a href="#/composites">composites</a>
        <a href="#/views">views</a>
      </footer>
    </main>
  )
}

export function Storybook() {
  installHarness()
  installNetworkGuard()
  const route = useHashRoute()
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0 })
    window.scrollTo(0, 0)
  }, [route])
  useEffect(() => {
    const title =
      route.kind === 'story'
        ? `${route.story.title} · Skein storybook`
        : route.kind === 'level'
          ? `${levelMeta(route.level).title} · Skein storybook`
          : 'Skein · live component storybook'
    document.title = title
  }, [route])
  return (
    <div className="sb-root">
      <LeftNav route={route} />
      <MainContent route={route} mainRef={mainRef} />
    </div>
  )
}

/**
 * A single story in its own document. The detail page uses this only for the
 * 800 and 480 viewport presets: CSS media queries follow the iframe window, so
 * the real component sees a genuine 800/480 viewport instead of a wide browser
 * with a narrow box.
 */
export function StoryEmbed() {
  installHarness()
  installNetworkGuard()
  const params = useMemo(
    () => new URLSearchParams(window.location.search),
    [],
  )
  const raw = params.get('embed') ?? ''
  const separator = raw.indexOf('/')
  const level = separator >= 0 ? raw.slice(0, separator) : raw
  const id = separator >= 0 ? raw.slice(separator + 1) : ''
  const story = level && id ? findStory(level, id) : undefined
  const variant = params.get('v') ?? (story ? defaultVariant(story) : '')
  const platform: StoryPlatform = params.get('p') === 'app' ? 'app' : 'web'
  useEffect(() => {
    document.title = story
      ? `${story.title} · ${variant}${platform === 'app' ? ' · app' : ''} · Skein storybook`
      : 'Skein storybook embed'
  }, [story, variant, platform])
  if (!story) {
    return (
      <div className="sb-embed sb-embed-missing">
        <div className="sb-section-kicker">embed</div>
        <div className="sb-page-title">Unknown story</div>
      </div>
    )
  }
  return (
    <div className="sb-embed">
      <div className={`sb-live sb-live--${story.layout}`}>
        {story.render({ variant, preview: false, platform })}
      </div>
    </div>
  )
}

export default Storybook
