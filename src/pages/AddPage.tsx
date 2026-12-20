import { useMemo, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Card, Row } from '@/components/Card'
import { SearchField } from '@/components/SearchField'
import { Button } from '@/components/ui/button'
import { CATEGORY_ICONS } from '@/extensions/ExtensionIcon'
import { ExtensionList } from '@/extensions/ExtensionList'
import { createSearch } from '@/extensions/search'
import { CATEGORIES } from '@/extensions/starterSet'
import { useCatalog } from '@/extensions/useExtensions'

/** The first page of the catalog. docs/browsing.md says what goes on it and why. */
export function AddPage() {
  const { all, rank, popular, recent, catalog } = useCatalog()
  const [params, setParams] = useSearchParams()
  // Kept in the address so that Back from an extension returns to the same results.
  const query = params.get('q') ?? ''
  const search = useMemo(() => createSearch(all, rank), [all, rank])
  const setQuery = (q: string) => setParams(q ? { q } : {}, { replace: true })
  return (
    <Page title="Add an extension" back="/extensions">
      <SearchField label="Search all extensions" value={query} onChange={setQuery} />
      <CatalogState catalog={catalog}>
        {query.trim() ? (
          <Results query={query.trim()} found={search(query)} onClear={() => setQuery('')} />
        ) : (
          <>
            {popular.length > 0 && (
              <Section title="Popular">
                <ExtensionList extensions={popular} short />
              </Section>
            )}
            <Section title="Categories">
              <Categories />
            </Section>
            {recent.length > 0 && (
              <Section title="Recently updated">
                <ExtensionList extensions={recent} short />
              </Section>
            )}
            <Section>
              <Card>
                <Row to="/extensions/add/all" title="All extensions" />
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
  found: Parameters<typeof ExtensionList>[0]['extensions']
  onClear: () => void
}) {
  if (found.length)
    return (
      <div className="mt-4">
        <ExtensionList extensions={found} />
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
          to={`/extensions/add/category/${index}`}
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
  const { inCategory, catalog } = useCatalog()
  return (
    <Page title={CATEGORIES[index] ?? 'Category'} back="/extensions/add">
      <CatalogState catalog={catalog}>
        <ExtensionList extensions={inCategory(index)} />
      </CatalogState>
    </Page>
  )
}

export function AllPage() {
  const { all, catalog } = useCatalog()
  return (
    <Page title="All extensions" back="/extensions/add">
      <CatalogState catalog={catalog}>
        <ExtensionList extensions={all} />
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
  if (catalog.isPending) return <Loading label="Loading extensions" />
  if (catalog.isOffline)
    return (
      <Message title="Can’t load the catalog" action={<Button onClick={catalog.retry}>Try again</Button>}>
        Signal K needs the internet to find new extensions. The ones you have still work.
      </Message>
    )
  return children
}
