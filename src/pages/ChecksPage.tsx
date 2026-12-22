import { CircleAlert, CircleCheck, CircleHelp, CircleX } from 'lucide-react'
import { Card } from '@/components/Card'
import { Message } from '@/components/Message'
import { Section } from '@/components/Page'
import { Fact } from '@/addons/About'
import { byPlatform, describeCheck, isTested, type Result } from '@/addons/checks'
import { DetailPage } from '@/addons/DetailPage'
import { webAddress } from '@/addons/model'
import type { StoreDetail, TestRun } from '@/server/types'

const REGISTRY = 'https://signalk.org/signalk-plugin-registry/'
const FOR_AUTHORS =
  'https://demo.signalk.org/documentation/develop/plugins/publishing.html#ci-test-results-in-the-app-store'
const LINK = 'font-medium text-primary'

/** What automatic tests found out about an add-on. */
export function ChecksPage() {
  return (
    <DetailPage title="Checks">
      {(detail, addon) => {
        const checks = detail.indicators?.checks ?? []
        if (!checks.length && !detail.pluginCi)
          return <Message title="No checks">Nothing has tested {addon.name} automatically.</Message>
        const registry = (
          <a href={REGISTRY} target="_blank" rel="noreferrer" className={LINK}>
            Signal K plugin registry
          </a>
        )
        return (
          <>
            <p className="max-w-prose px-1 text-muted-foreground">
              {isTested(checks) || detail.pluginCi ? (
                <>
                  The {registry} tries every add-on automatically. This is what it found for {addon.name}. It says
                  whether the add-on works, not whether it suits your boat.
                </>
              ) : (
                <>
                  The {registry} hasn’t tried {addon.name} yet. This is what Signal K can tell from its package alone,
                  which says little about whether it works.
                </>
              )}
            </p>
            <Checks checks={checks} />
            {detail.pluginCi && <Tests run={detail.pluginCi} />}
            <Numbers numbers={detail.indicators?.rawMetrics ?? {}} />
          </>
        )
      }}
    </DetailPage>
  )
}

/** A link out, or plain text when the address isn't one for a web page. */
const Out = ({ to, children }: { to?: string; children: string }) =>
  webAddress(to) ? (
    <a href={to} target="_blank" rel="noreferrer" className={LINK}>
      {children}
    </a>
  ) : (
    children
  )

const ICONS: Record<Result, typeof CircleCheck> = {
  passed: CircleCheck,
  warning: CircleAlert,
  failed: CircleX,
  unknown: CircleHelp
}

const Mark = ({ result }: { result: Result }) => {
  const Icon = ICONS[result]
  return (
    <Icon
      role="img"
      aria-label={result}
      className={`size-6 flex-none ${result === 'failed' ? 'text-destructive' : result === 'passed' ? '' : 'text-muted-foreground'}`}
    />
  )
}

function Checks({ checks }: { checks: NonNullable<NonNullable<StoreDetail['indicators']>['checks']> }) {
  if (!checks.length) return null
  return (
    <Section>
      <Card>
        {checks.map((check) => {
          const { result, title, line } = describeCheck(check)
          return (
            // Not a Row, which cuts a long line short.
            <div key={check.id} className={`flex items-center gap-3 ${CELL}`}>
              <Mark result={result} />
              <div className="min-w-0">
                <p className="leading-snug font-medium">{title}</p>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{line}</p>
              </div>
            </div>
          )
        })}
      </Card>
    </Section>
  )
}

const markOf = (outcome: string): Result => (outcome === 'passed' || outcome === 'failed' ? outcome : 'unknown')

const CELL =
  'relative px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border'

/** The author's own tests, on each kind of computer Signal K runs on. */
function Tests({ run }: { run: TestRun }) {
  if (run.status !== 'ok')
    return (
      <Section title="The author’s tests">
        <p className="max-w-prose px-1 text-muted-foreground">
          {run.status === 'in-progress' ? (
            <>
              <Out to={run.workflow_run_url}>The tests</Out> of this version are still running.
            </>
          ) : (
            <>
              There are no results for this version from tests on different kinds of computer.{' '}
              <a href={FOR_AUTHORS} target="_blank" rel="noreferrer" className={LINK}>
                How authors add them
              </a>
            </>
          )}
        </p>
      </Section>
    )
  const platforms = byPlatform(run.jobs)
  return (
    <Section
      title="The author’s tests"
      description={
        <>
          <Out to={run.workflow_run_url}>Run</Out> on{' '}
          {new Date(run.tested_at).toLocaleDateString(undefined, { dateStyle: 'long' })}, against{' '}
          <Out to={run.commit_url}>this code</Out>.
        </>
      }
    >
      {platforms.length ? (
        <Card>
          {platforms.map(({ name, jobs }) => (
            <div key={name} className={CELL}>
              <p className="font-medium">{name}</p>
              <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
                {jobs.map(({ label, outcome, url }, i) => {
                  const mark = markOf(outcome)
                  const content = (
                    <>
                      <Mark result={mark} />
                      {label}
                      {mark === 'unknown' && <span className="text-muted-foreground">, {outcome}</span>}
                    </>
                  )
                  const style = 'flex items-center gap-1.5 text-foreground [&_svg]:size-5'
                  return (
                    // Two jobs can have the same label, and their order never changes.
                    <li key={i}>
                      {webAddress(url) ? (
                        <a href={url} target="_blank" rel="noreferrer" className={style}>
                          {content}
                        </a>
                      ) : (
                        <span className={style}>{content}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </Card>
      ) : (
        <p className="px-1 text-muted-foreground">The tests ran, but none of them reported a result.</p>
      )}
    </Section>
  )
}

const count = (n: number) => n.toLocaleString()

function Numbers({ numbers }: { numbers: NonNullable<NonNullable<StoreDetail['indicators']>['rawMetrics']> }) {
  const { stars, downloadsPerWeek, openIssues, contributors } = numbers
  if ([stars, downloadsPerWeek, openIssues, contributors].every((n) => n == null)) return null
  return (
    <Section title="In numbers" description="How much it’s used says little about how good it is.">
      <Card className="divide-y">
        {downloadsPerWeek != null && <Fact label="Downloads a week">{count(downloadsPerWeek)}</Fact>}
        {stars != null && <Fact label="Stars on GitHub">{count(stars)}</Fact>}
        {contributors != null && <Fact label="People who’ve worked on it">{count(contributors)}</Fact>}
        {openIssues != null && <Fact label="Open issues">{count(openIssues)}</Fact>}
      </Card>
    </Section>
  )
}
