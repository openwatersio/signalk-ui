import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { queries, useSaveCourseSource, useSavePriorities } from '@/server/queries'
import type { Priorities, SourceGroup } from '@/server/types'
import { groupTitle, move, prioritiesToServer, timeoutsSchema, timeoutsToForm, timeoutsToServer } from '@/settings/data'
import { COURSE_API_ONLY } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { SwitchSetting } from '@/settings/SwitchSetting'

const DEFAULT_FALLBACK_MS = 15_000

const timeouts = { schema: () => timeoutsSchema, toForm: timeoutsToForm, toServer: timeoutsToServer }

export const TimeoutsPage = () => (
  <Page title="Data timeouts" back="/settings">
    <p className="mb-4 px-1 text-muted-foreground">
      How long a value counts as current after it stops arriving. Changes take effect when Signal K restarts.
    </p>
    <ServerSettingsForm form={timeouts} name="Data timeouts" />
  </Page>
)

export function PriorityPage() {
  const priorities = useQuery(queries.priorities)
  const groups = useQuery(queries.sourceGroups)
  return (
    <Page title="Source priority" back="/settings">
      <p className="mb-6 px-1 text-muted-foreground">
        When more than one device reports the same thing, such as the position, Signal K uses the first one in the list
        that is working.
      </p>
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
        <Message title="Nothing to choose between">
          Each thing is reported by only one device. When two report the same, they show up here.
        </Message>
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
              onSuccess: () => {
                reset()
                toast.success('Saved')
              },
              onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
            })
          }
        />
      )}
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
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-2 flex items-center gap-3 px-1">
        <h2 className="min-w-0 flex-1 text-[17px] leading-6 font-semibold" title={g.paths.join(', ')}>
          {title}
        </h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Use this order
          <Switch checked={!g.inactive} onCheckedChange={(on) => onChange({ ...g, inactive: !on })} />
        </label>
      </div>
      <Card className={g.inactive ? 'opacity-60' : undefined}>
        {g.sources.map((source, i) => (
          <Row
            key={source}
            media={<span className="w-6 text-center font-semibold text-muted-foreground tabular-nums">{i + 1}</span>}
            title={aliases[source] ?? source}
            line={aliases[source] ? source : undefined}
            end={
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${source} up`}
                  title="Move up"
                  disabled={i === 0}
                  onClick={() => onChange({ ...g, sources: move(g.sources, i, -1) })}
                >
                  <ArrowUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${source} down`}
                  title="Move down"
                  disabled={i === g.sources.length - 1}
                  onClick={() => onChange({ ...g, sources: move(g.sources, i, 1) })}
                >
                  <ArrowDown />
                </Button>
              </>
            }
          />
        ))}
      </Card>
    </section>
  )
}
