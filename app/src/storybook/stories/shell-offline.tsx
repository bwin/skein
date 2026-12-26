import { useLayoutEffect } from 'react'
import { useSessionsStore } from '../../sessions'
import { ShellPane } from '../../components/shell/ShellPane'
import { HARNESS_DRAFT } from '../harness'
import type { Ordered, Story, StoryContext } from './types'

/** The main pane without a server: the store says so, nothing is tried. */
function OfflineStory({ variant }: StoryContext) {
  useLayoutEffect(() => {
    const { connection, selectedId, draft } = useSessionsStore.getState()
    useSessionsStore.setState({
      connection: 'unsupported',
      selectedId: null,
      draft: variant === 'draft' ? HARNESS_DRAFT : null,
    })
    return () => useSessionsStore.setState({ connection, selectedId, draft })
  }, [variant])
  return (
    <div className="sb-app-frame">
      <ShellPane railVisible={false} />
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'offline',
    order: 2500,
    level: 'views',
    title: 'Offline',
    blurb:
      'The server cannot be reached. One block says so in both places: instead of the home and the opening state, and in the empty area of a draft.',
    source: 'app/src/components/shell/AppStates.tsx',
    variants: [
      { id: 'screen', label: 'nothing open' },
      { id: 'draft', label: 'draft open' },
    ],
    layout: 'app',
    previewHeight: 360,
    canvasHeight: 800,
    notes: [
      'In a draft the empty state is hidden while the message shows. The working directory, the composer, the typed text, the files and the focus stay.',
      'An open conversation has no message: it stays readable, and only the titlebar says “session api unavailable”.',
      'The app tries again every few seconds. The message does not change while it tries.',
      'A browser without EventSource shows its own reason and no button, because trying again cannot help.',
    ],
    behavior: [
      'Press “Try again”: here the connection is back at once and the home state or the draft’s empty state returns. Nothing is requested.',
    ],
    accessibility: ['The reason is an alert; “Try again” is a native button.'],
    usedIn: [{ label: 'App shell' }],
    render: (context) => <OfflineStory {...context} />,
  },
]
