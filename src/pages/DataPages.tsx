import { useId, useState } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { cn } from 'cn'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loaded, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page, Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { MoveHandle, SortableList, useSortableRow } from '@/components/Sortable'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { queries, useSaveCourseSource, useSavePriorities } from '@/server/queries'
import type { Priorities, SourceGroup } from '@/server/types'
import { groupTitle, move, prioritiesToServer, timeouts } from '@/settings/data'
import { COURSE_API_ONLY } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { SwitchSetting } from '@/settings/SwitchSetting'
import { BOAT_ADDRESS } from '@/settings/pages'

const DEFAULT_FALLBACK_MS = 15_000

export const TimeoutsPage = () => (
  <Page title={timeouts.file.title} back={BOAT_ADDRESS}>
    <Lead>{timeouts.file.lead}</Lead>
    <ServerSettingsForm form={timeouts} />
  </Page>
)

export function PriorityPage() {
  const priorities = useQuery(queries.priorities)
  const groups = useQuery(queries.sourceGroups)
  return (
    <Page title="Source priority" back={BOAT_ADDRESS}>
      <Lead>Which source to prefer when several report the same data.</Lead>
      <Loaded query={priorities} what="the priorities">
        {(saved) => (
          <Loaded query={groups} what="the sources">
            {(found) => <Priority saved={saved} found={found} />}
          </Loaded>
        )}
      </Loaded>
      <Courses />
    </Page>
  )
}

/** Whether instruments can set the course, or only apps. */
function Courses() {
  const course = useQuery(queries.serverSettings).data?.courseApi
  const save = useSaveCourseSource()
  const [isAsking, setIsAsking] = useState(false)
  const set = (apiOnly: boolean) =>
    save.mutate(apiOnly, {
      onError: (problem) => toast.error('Couldn’t change it', { description: problem.message })
    })
  if (!course) return null
  return (
    <Section title="Courses">
      <Card>
        <SwitchSetting
          {...COURSE_API_ONLY}
          checked={!!course.apiOnly}
          disabled={save.isPending}
          onChange={(apiOnly) => (apiOnly ? setIsAsking(true) : set(false))}
        />
      </Card>
      <Confirm
        open={isAsking}
        title="Ignore courses from instruments?"
        action="Ignore courses"
        onConfirm={() => set(true)}
        onClose={() => setIsAsking(false)}
      >
        If a chart plotter or other instrument set the course the boat is on now, it’s cleared right away. An autopilot
        following it through Signal K loses it.
      </Confirm>
    </Section>
  )
}

function Priority({ saved, found }: { saved: Priorities; found: SourceGroup[] }) {
  const save = useSavePriorities()
  const aliases = useQuery(queries.sourceAliases).data ?? {}
  const [edits, setEdits] = useState<Record<string, SourceGroup>>({})
  /** As typed, so it can be empty while someone types a new one. */
  const [fallbackText, setFallbackText] = useState<string>()
  const groups = found.map((g) => edits[g.id] ?? g)
  const fallbackMs = saved.defaults.fallbackMs ?? DEFAULT_FALLBACK_MS
  const typed = fallbackText === undefined ? undefined : Math.round(Number(fallbackText) * 1000)
  const isValid = typed === undefined || (fallbackText !== '' && typed > 0)
  const fallback = isValid ? typed : undefined
  const isChanged = Object.keys(edits).length > 0 || (typed !== undefined && typed !== fallbackMs)
  const overrides = Object.keys(saved.overrides).length
  const change = (group: SourceGroup) => setEdits({ ...edits, [group.id]: group })
  const reset = () => {
    setEdits({})
    setFallbackText(undefined)
  }

  return (
    <>
      {groups.length ? (
        <div className="grid gap-6">
          {groups.map((g) => (
            <Group key={g.id} group={g} aliases={aliases} onChange={change} />
          ))}
        </div>
      ) : (
        <Message title="Nothing to choose between">Data shows up here when more than one source reports it.</Message>
      )}
      <Section title="Switching">
        <Card>
          <Row
            title="Delay (seconds)"
            line="Before using the next source"
            htmlFor="fallback"
            end={
              <Input
                id="fallback"
                type="number"
                min={1}
                className="w-24 text-right"
                aria-invalid={!isValid}
                value={fallbackText ?? fallbackMs / 1000}
                onChange={(event) => setFallbackText(event.target.value)}
              />
            }
          />
          {overrides > 0 && (
            <Row
              href="/admin/#/data/priorities"
              title={`${overrides} ${overrides === 1 ? 'value has' : 'values have'} an order of their own`}
              line="Change them in the standard admin UI"
            />
          )}
        </Card>
      </Section>
      {(isChanged || save.isPending) && (
        <SaveBar
          status={save.isPending ? 'Saving…' : isValid ? 'Not saved yet' : 'The delay needs to be more than 0'}
          isSaving={save.isPending}
          disabled={!isValid}
          onCancel={reset}
          onSave={() =>
            save.mutate(prioritiesToServer(saved, groups, new Set(Object.keys(edits)), fallback), {
              onSuccess: reset,
              onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
            })
          }
        />
      )}
      <LeaveGuard when={isChanged} isSaving={save.isPending} />
    </>
  )
}

function Group({
  group: g,
  aliases,
  onChange
}: {
  group: SourceGroup
  aliases: Record<string, string>
  onChange: (group: SourceGroup) => void
}) {
  const title = groupTitle(g.paths)
  const id = useId()
  const order = (sources: string[]) => onChange({ ...g, sources })
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className="mb-2 px-1 text-[17px] leading-6 font-semibold" title={g.paths.join(', ')}>
        {title}
      </h2>
      <Card>
        <Row
          title="Enabled"
          htmlFor={id}
          end={<Switch id={id} checked={!g.inactive} onCheckedChange={(on) => onChange({ ...g, inactive: !on })} />}
        />
        <SortableList ids={g.sources} onMove={(from, to) => order(arrayMove(g.sources, from, to))}>
          {g.sources.map((source, i) => (
            <Source
              key={source}
              source={source}
              name={aliases[source]}
              place={i + 1}
              isLast={i === g.sources.length - 1}
              isDimmed={!!g.inactive}
              onMove={(by) => order(move(g.sources, i, by))}
            />
          ))}
        </SortableList>
      </Card>
    </section>
  )
}

interface SourceProps {
  source: string
  /** What someone called it. */
  name?: string
  place: number
  isLast: boolean
  isDimmed: boolean
  onMove: (by: -1 | 1) => void
}

/** One source in its group's order. */
function Source({ source, name, place, isLast, isDimmed, onMove }: SourceProps) {
  const { ref, style, isDragging, grip } = useSortableRow(source)
  return (
    <Row
      ref={ref}
      style={style}
      className={cn('bg-card', isDimmed && '*:opacity-60', isDragging && 'z-10 shadow-md after:hidden')}
      media={<span className="w-6 text-center font-semibold text-muted-foreground tabular-nums">{place}</span>}
      title={name ?? source}
      line={name ? source : undefined}
      end={
        <MoveHandle name={source} index={place - 1} canUp={place > 1} canDown={!isLast} grip={grip} onMove={onMove} />
      }
    />
  )
}
