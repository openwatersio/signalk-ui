import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loaded, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { queries } from '@/server/queries'
import { dataLogs } from '@/settings/server'
import { ServerSettingsForm } from '@/settings/ServerSettingsForm'
import { BOAT_ADDRESS } from '@/settings/pages'

/** Files that connections and plugins record, and how they're kept. */
export function DataLogsPage() {
  const files = useQuery(queries.dataLogs)
  return (
    <Page title="Data logs" back={BOAT_ADDRESS}>
      <ServerSettingsForm form={dataLogs} name="Data log settings" />
      <Section
        title="Files"
        action={
          files.data?.length ? (
            <ButtonLink href="/skServer/ziplogs" download variant="secondary" size="sm">
              <Download /> Download all
            </ButtonLink>
          ) : undefined
        }
      >
        <Loaded query={files} what="the data logs">
          {(list) =>
            list.length ? (
              <Card>
                {list
                  .toSorted()
                  .toReversed()
                  .map((name) => (
                    <Row
                      key={name}
                      title={name}
                      end={
                        <a
                          href={`/skServer/logfiles/${encodeURIComponent(name)}`}
                          download
                          aria-label={`Download ${name}`}
                          title="Download"
                          className="rounded-full p-2 text-primary hover:bg-muted"
                        >
                          <Download className="size-5" />
                        </a>
                      }
                    />
                  ))}
              </Card>
            ) : (
              <Message title="No data logs">
                Enable “Keep a data log” for a connection or a plugin to record one.
              </Message>
            )
          }
        </Loaded>
      </Section>
    </Page>
  )
}
