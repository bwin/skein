import { useMemo, useState } from 'react'
import { crewOrder } from '../../components/CrewRail'
import { HeaderAgentSelect } from '../../components/HeaderAgentSelect'
import { SplitButton } from '../../components/SplitButton'
import { SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'

/** Another menu next to the split button: only one menu is open at a time. */
export function OtherMenus() {
  const [agent, setAgent] = useState(true)
  const items = useMemo(() => crewOrder(SB_MODEL), [])
  return (
    <div className="sb-split-row">
      <SplitButton
        label="Second action"
        menuLabel="Second options"
        onClick={() => {}}
        items={[{ label: 'second one', onSelect: () => {} }]}
      >
        second
      </SplitButton>
      {agent ? (
        <HeaderAgentSelect
          items={items}
          selectedTaskId={null}
          sessionStatus="active"
          sessionTitle={SB_PRIMARY_SESSION.title}
          onSelect={() => {}}
        />
      ) : null}
      <button type="button" className="btn" onClick={() => setAgent(false)}>
        remove agent selector
      </button>
    </div>
  )
}
