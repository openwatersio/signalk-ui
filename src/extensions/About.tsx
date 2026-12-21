import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, Row } from '@/components/Card'
import { Section } from '@/components/Page'
import { Spinner } from '@/components/Message'
import { queries } from '@/server/queries'
import { ExtensionIcon } from './ExtensionIcon'
import { addressOf } from './ExtensionList'
import type { Extension } from './model'
import { useExtensions } from './useExtensions'

const Readme = lazy(() => import('./Readme'))

/** Screenshots, the author's description, and the facts. Details sit beside the rest when there's room. */
export function About({ extension: e }: { extension: Extension }) {
  const detail = useQuery(queries.detail(e.id))
  const website = detail.data?.githubUrl || e.website
  return (
    <div className="@3xl:grid @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:gap-x-8 @[88rem]:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="min-w-0">
        <Screenshots name={e.name} urls={detail.data?.screenshots ?? e.screenshots} />
        <Section title="About">
          {detail.isPending ? (
            <Spinner />
          ) : detail.data?.readme ? (
            <Suspense fallback={<Spinner />}>
              <Readme text={detail.data.readme} website={website} />
            </Suspense>
          ) : (
            <p className="max-w-prose px-1 leading-relaxed">
              {e.about || 'The author hasn’t described this extension.'}
            </p>
          )}
        </Section>
      </div>
      <div>
        <Section title="Details">
          <Card className="divide-y">
            {e.starts !== undefined && (
              <Fact label="Installs and starts">
                {e.starts ? 'Yes' : <span className="text-destructive">Problems found</span>}
              </Fact>
            )}
            {e.author && <Fact label="Made by">{e.author}</Fact>}
            {e.updated && (
              <Fact label="Updated">{new Date(e.updated).toLocaleDateString(undefined, { dateStyle: 'long' })}</Fact>
            )}
            <Fact label="Version">{e.installed?.version ?? e.version}</Fact>
            {e.installed?.blockedUpdate && (
              <Fact label="Newest version">{e.installed.blockedUpdate}, but updates are turned off on this server</Fact>
            )}
            <Fact label="Package">{e.id}</Fact>
            {website && (
              <Fact label="Website">
                <a
                  href={website}
                  target="_blank"
                  rel="noreferrer"
                  className="-my-2.5 inline-flex min-h-11 items-center font-medium text-primary"
                >
                  {new URL(website).hostname.replace('www.', '')}
                </a>
              </Fact>
            )}
          </Card>
        </Section>
        <Others title="Needs" description="Installed along with it." ids={e.requires} />
        <Others title="Works well with" ids={e.recommends} />
      </div>
    </div>
  )
}

/** Other extensions this one names. One the catalog doesn't know is only a name. */
function Others({ title, description, ids }: { title: string; description?: string; ids: string[] }) {
  const { all } = useExtensions()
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
              media={<ExtensionIcon extension={other} />}
              title={other.name}
              line={other.line}
              end={other.installed && 'Installed'}
            />
          ) : (
            <Row key={id} title={id} />
          )
        })}
      </Card>
    </Section>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-12 items-center justify-between gap-6 px-4 py-2.5">
    <span className="flex-none">{label}</span>
    <span className="min-w-0 text-right break-words text-muted-foreground">{children}</span>
  </div>
)

function Screenshots({ name, urls }: { name: string; urls: string[] }) {
  const [broken, setBroken] = useState<string[]>([])
  const working = urls.filter((url) => !broken.includes(url))
  if (!working.length) return null
  return (
    <div className="-mx-4 mt-6 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:-mx-8 md:scroll-px-8 md:px-8 @3xl:mx-0 @3xl:scroll-px-0 @3xl:rounded-xl @3xl:px-0">
      {working.map((url, i) => (
        <img
          key={url}
          src={url}
          alt={`Screenshot ${i + 1} of ${name}`}
          onError={() => setBroken((list) => [...list, url])}
          className="h-56 w-auto max-w-none flex-none snap-start rounded-xl bg-muted @lg:h-72 @[88rem]:h-96"
        />
      ))}
    </div>
  )
}
