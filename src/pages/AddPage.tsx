import { useMemo, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Card, Row } from '@/components/Card'
import { SearchField } from '@/components/SearchField'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { CATEGORY_ICONS } from '@/plugins/PluginIcon'
import { PluginList } from '@/plugins/PluginList'
import { createSearch } from '@/plugins/search'
import { CATEGORIES } from '@/plugins/starterSet'
import { useCatalog } from '@/plugins/usePlugins'

/** The first page of the catalog. docs/features/plugins.md says what goes on it and why. */
export function AddPage() {
  const { all, rank, popular, recent, catalog } = useCatalog()
  const [params, setParams] = useSearchParams()
  // Kept in the address so that Back from a plugin returns to the same results.
  const query = params.get('q') ?? ''
  const search = useMemo(() => createSearch(all, rank), [all, rank])
  const setQuery = (q: string) => setParams(q ? { q } : {}, { replace: true })
  return (
    <Page wide title="Install a plugin" back="/plugins">
      <SearchField label="Search all plugins" value={query} onChange={setQuery} />
      <CatalogState catalog={catalog}>
        {query.trim() ? (
          <Results query={query.trim()} found={search(query)} onClear={() => setQuery('')} />
        ) : (
          <>
            {popular.length > 0 && (
              <Section title="Popular">
                <PluginList plugins={popular} short />
              </Section>
            )}
            <Section title="Categories">
              <Categories />
            </Section>
            {recent.length > 0 && (
              <Section title="Recently updated">
                <PluginList plugins={recent} short />
              </Section>
            )}
            <Section>
              <Card>
                <Row to="/plugins/add/all" title="All plugins" />
              </Card>
            </Section>
          </>
        )}
      </CatalogState>
    </Page>
  )
}

function Results({
  query,
  found,
  onClear
}: {
  query: string
  found: Parameters<typeof PluginList>[0]['plugins']
  onClear: () => void
}) {
  if (found.length)
    return (
      <div className="mt-4">
        <PluginList plugins={found} />
      </div>
    )
  return (
    <Message
      title={`Nothing found for “${query}”`}
      action={
        <Button variant="secondary" onClick={onClear}>
          Show categories
        </Button>
      }
    >
      Try fewer words, or look through the categories.
    </Message>
  )
}

const Categories = () => (
  <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-5 @[124rem]:grid-cols-10">
    {CATEGORIES.map((name, index) => {
      const Icon = CATEGORY_ICONS[index] ?? ChevronRight
      return (
        <Link
          key={name}
          to={`/plugins/add/category/${index}`}
          className="flex min-h-16 items-center gap-3 rounded-card bg-card px-4 py-3 shadow-card outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted @2xl:min-h-28 @2xl:flex-col @2xl:items-start @2xl:justify-between"
        >
          <Icon className="size-6 flex-none text-primary" strokeWidth={1.75} />
          <span className="text-[15px] leading-5 font-medium">{name}</span>
        </Link>
      )
    })}
  </div>
)

export function CategoryPage() {
  const index = Number(useParams().index)
  const { inCategory, rank, catalog } = useCatalog()
  const [params, setParams] = useSearchParams()
  // Kept in the address so that Back from a plugin returns to the same results.
  const query = params.get('q') ?? ''
  const name = CATEGORIES[index] ?? 'Category'
  const search = useMemo(() => createSearch(inCategory(index), rank, index), [inCategory, index, rank])
  const found = search(query)
  return (
    <Page wide title={name} back="/plugins/add">
      <SearchField
        label={`Search ${name}`}
        value={query}
        onChange={(q) => setParams(q ? { q } : {}, { replace: true })}
      />
      <CatalogState catalog={catalog}>
        {found.length > 0 && (
          <div className="mt-4">
            <PluginList plugins={found} />
          </div>
        )}
        {!found.length && query.trim() && (
          <Message
            title={`Nothing in ${name} matches “${query.trim()}”`}
            action={
              <ButtonLink to={`/plugins/add?q=${encodeURIComponent(query.trim())}`}>Search all plugins</ButtonLink>
            }
          />
        )}
      </CatalogState>
    </Page>
  )
}

export function AllPage() {
  const { all, rank, catalog } = useCatalog()
  const [params, setParams] = useSearchParams()
  // Kept in the address so that Back from a plugin returns to the same results.
  const query = params.get('q') ?? ''
  const search = useMemo(() => createSearch(all, rank), [all, rank])
  const found = search(query)
  return (
    <Page wide title="All plugins" back="/plugins/add">
      <SearchField
        label="Search all plugins"
        value={query}
        onChange={(q) => setParams(q ? { q } : {}, { replace: true })}
      />
      <CatalogState catalog={catalog}>
        {found.length > 0 && (
          <div className="mt-4">
            <PluginList plugins={found} />
          </div>
        )}
        {!found.length && query.trim() && (
          <Message title={`Nothing found for “${query.trim()}”`}>Try fewer words.</Message>
        )}
      </CatalogState>
    </Page>
  )
}

/** The catalog comes from the internet, which a boat doesn't always have. */
function CatalogState({
  catalog,
  children
}: {
  catalog: ReturnType<typeof useCatalog>['catalog']
  children: ReactNode
}) {
  if (catalog.isPending) return <Loading label="Loading plugins" />
  if (catalog.isOffline)
    return (
      <Message title="Couldn’t load the plugin store" action={<Button onClick={catalog.retry}>Try again</Button>}>
        Signal K needs the internet to find new plugins. The ones you have still work.
      </Message>
    )
  return children
}
