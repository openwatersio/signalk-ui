import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loaded, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { queries } from '@/server/queries'

/** Files a connection records when its logging is on. */
export function DataLogsPage() {
  const files = useQuery(queries.dataLogs)
  return (
    <Page
      title="Data logs"
      back="/settings/server"
      aside={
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
                        className="rounded-full p-2 text-primary hover:bg-muted"
                      >
                        <Download className="size-5" />
                      </a>
                    }
                  />
                ))}
            </Card>
          ) : (
            <Message title="No data logs">Turn on logging for a connection to record what it receives.</Message>
          )
        }
      </Loaded>
    </Page>
  )
}
