import { lazy, Suspense, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { Card, Row } from '@/components/Card'
import { Section } from '@/components/Page'
import { Spinner } from '@/components/Message'
import { queries } from '@/server/queries'
import type { StoreDetail } from '@/server/types'
import { PluginIcon } from './PluginIcon'
import { addressOf, withProblem } from './PluginList'
import { hasChecks, isTested } from './checks'
import { webAddress, type Plugin } from './model'
import { Screenshots } from './Screenshots'
import { useNamedBy } from './useInstallOf'
import { usePlugins } from './usePlugins'

const Readme = lazy(() => import('./Readme'))

/** Screenshots, the author's description, and the facts. Details sit beside the rest when there's room. */
export function About({ plugin: e }: { plugin: Plugin }) {
  const detail = useQuery(queries.detail(e.id))
  const named = useNamedBy(e)
  const website = websiteOf(e, detail.data)
  const { changelog, changelogFormat, indicators, pluginCi } = detail.data ?? {}
  const hasChanges = changelogFormat === 'markdown' && !!changelog?.trim()
  const showsChecks = hasChecks(detail.data)
  const tests = e.starts ? 'Installs and starts' : <span className="text-destructive">Problems found</span>
  return (
    <div
      className={cn(
        '@3xl:grid @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:gap-x-8 @[88rem]:grid-cols-[minmax(0,1fr)_26rem]',
        // Right under a page's title, each column starts where anything else would. Under a notice it keeps its distance.
        '[div:has(h1)+&>div:first-child>:first-child]:mt-0 @3xl:[div:has(h1)+&>div>:first-child]:mt-0'
      )}
    >
      <div className="min-w-0">
        <Screenshots name={e.name} urls={detail.data?.screenshots ?? e.screenshots} />
        <SavedNotice detail={detail.data} />
        <Section title="About">
          <Description id={e.id} plugin={e} />
        </Section>
      </div>
      <div>
        <Section title="Details">
          <Card className="divide-y">
            {/* The list still knows how the registry's tests went when the details can't be loaded. */}
            {e.starts !== undefined && !showsChecks && !detail.isPending && <Fact label="Checks">{tests}</Fact>}
            {e.author && <Fact label="Author">{e.author}</Fact>}
            {e.updated && (
              <Fact label="Updated">{new Date(e.updated).toLocaleDateString(undefined, { dateStyle: 'long' })}</Fact>
            )}
            <Fact label="Version">{e.installed?.version ?? e.version}</Fact>
            {e.installed?.blockedUpdate && (
              <Fact label="Newest version">{e.installed.blockedUpdate}, but updates are disabled on this server</Fact>
            )}
            {e.kind && <Fact label="Type">{KINDS[e.kind] + (e.isWasm ? ', built as WebAssembly' : '')}</Fact>}
            {e.categories.length > 0 && <Fact label="Categories">{e.categories.join(', ')}</Fact>}
            <Fact label="Package">
              {e.npm ? (
                <a href={e.npm} target="_blank" rel="noreferrer" className={LINK}>
                  {e.id}
                </a>
              ) : (
                e.id
              )}
            </Fact>
            {website && (
              <Fact label="Website">
                <a href={website} target="_blank" rel="noreferrer" className={LINK}>
                  {new URL(website).hostname.replace('www.', '')}
                </a>
              </Fact>
            )}
          </Card>
          {(showsChecks || hasChanges) && (
            <Card className="mt-4">
              {showsChecks && (
                <Row
                  title="Checks"
                  to={addressOf(e, 'checks')}
                  // Details that hold only the server's own reading say nothing about how the tests went.
                  end={e.starts !== undefined && (isTested(indicators?.checks ?? []) || !!pluginCi) && tests}
                />
              )}
              {hasChanges && <Row title="What’s new" to={addressOf(e, 'changes')} />}
            </Card>
          )}
        </Section>
        <Others title="Required plugins" description="Installed along with it." ids={named.requires} />
        <Others title="Recommended plugins" ids={named.recommends} />
      </div>
    </div>
  )
}

const websiteOf = (plugin?: Plugin, detail?: StoreDetail) => webAddress(detail?.githubUrl) ?? plugin?.website

/** What the plugin's author says about it: its README, or its one line in the catalog. */
export function Description({ id, plugin }: { id: string; plugin?: Plugin }) {
  const { data: detail, isPending } = useQuery(queries.detail(id))
  if (isPending) return <Spinner />
  if (!detail?.readme) return <p className="max-w-prose px-1 leading-relaxed">{plugin?.about || 'No description'}</p>
  return (
    <Suspense fallback={<Spinner />}>
      <Readme text={detail.readme} website={websiteOf(plugin, detail)} />
    </Suspense>
  )
}

/** Other plugins this one names. One the catalog doesn't know is only a name. */
function Others({ title, description, ids }: { title: string; description?: string; ids: string[] }) {
  const { all } = usePlugins()
  if (!ids.length) return null
  return (
    <Section title={title} description={description}>
      <Card>
        {ids.map((id) => {
          const other = all.find((e) => e.id === id)
          return other ? (
            <Row
              key={id}
              to={addressOf(other)}
              media={<PluginIcon plugin={other} />}
              title={other.name}
              line={other.line}
              end={withProblem(other, other.installed && 'Installed')}
            />
          ) : (
            <Row key={id} title={id} />
          )
        })}
      </Card>
    </Section>
  )
}

/** Says when the server couldn't reach the catalog and answered from what it had saved. */
export function SavedNotice({ detail }: { detail?: StoreDetail }) {
  if (!detail?.fromCache || detail.storeAvailable !== false) return null
  return (
    <p className="mt-6 px-1 text-muted-foreground">
      The plugin store can’t be reached. These details were saved{' '}
      {detail.fetchedAt
        ? `on ${new Date(detail.fetchedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}`
        : 'earlier'}{' '}
      and may be out of date.
    </p>
  )
}

const KINDS = { plugin: 'Plugin', app: 'App', both: 'Plugin with an app' }

const LINK = '-my-2.5 inline-flex min-h-11 items-center font-medium text-primary'

export const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-12 items-center justify-between gap-6 px-4 py-2.5">
    <span className="flex-none">{label}</span>
    <span className="min-w-0 text-right break-words text-muted-foreground">{children}</span>
  </div>
)
