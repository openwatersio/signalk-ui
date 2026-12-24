import { lazy, Suspense, useState } from 'react'
import type { RJSFSchema } from '@rjsf/utils'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Card } from '@/components/Card'
import { Loaded, Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { queries, useEnableSecurity, useLogin, useSaveSecurity } from '@/server/queries'
import { explainErrors, securitySchema, securityToForm, securityToServer } from '@/settings/security'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

export function SecurityPage() {
  const { data: login } = useLogin()
  return (
    <Page title="Security" back="/settings">
      {login?.authenticationRequired ? <SecuritySettings /> : <TurnOn />}
    </Page>
  )
}

const firstAdminSchema: RJSFSchema = {
  type: 'object',
  required: ['userId', 'password'],
  properties: {
    userId: { type: 'string', title: 'Username', pattern: '^(?!new$)[^/\\\\]+$' },
    password: { type: 'string', title: 'Password' },
    allow_readonly: {
      type: 'boolean',
      title: 'Allow anyone to view data',
      description: 'Without signing in. They can’t change anything.',
      default: true
    }
  }
}

/** Security starts with one admin, and takes effect when Signal K next starts. */
function TurnOn() {
  const enable = useEnableSecurity()
  const [admin, setAdmin] = useState<string>()
  if (admin)
    return (
      <Message title="Security turns on when Signal K restarts">
        Signal K can’t restart itself until security is on, so restart it the way you normally do. Then sign in as{' '}
        {admin}.
      </Message>
    )
  return (
    <>
      <Card className="mb-6 p-4">
        <p className="font-medium">Security is off</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Anyone on the boat’s network can change settings, install add-ons and control equipment. Turn it on to have
          people sign in. You’ll be the first admin.
        </p>
      </Card>
      <Suspense fallback={<Loading />}>
        <SettingsForm
          schema={firstAdminSchema}
          uiSchema={{ password: { 'ui:widget': 'password', 'ui:options': { autocomplete: 'new-password' } } }}
          configuration={{}}
          isSaving={enable.isPending}
          isFirstTime={false}
          saveLabel="Turn on security"
          saveStatus="Not turned on yet"
          transformErrors={explainErrors}
          onSave={(form) => {
            const body = form as { userId: string; password: string; allow_readonly: boolean }
            // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
            void enable.mutateAsync(body).then(
              () => {
                needsRestartFor('Security')
                setAdmin(body.userId)
              },
              (problem: Error) => toast.error('Couldn’t turn on security', { description: problem.message })
            )
          }}
        />
      </Suspense>
    </>
  )
}

function SecuritySettings() {
  const config = useQuery(queries.security)
  const save = useSaveSecurity()
  return (
    <Loaded query={config} what="the security settings">
      {(current) =>
        current.immutableConfig ? (
          <Message title="These settings are fixed">
            Signal K was started with its admin set from outside, so security can’t be changed here.
          </Message>
        ) : (
          <Suspense fallback={<Loading />}>
            <SettingsForm
              schema={securitySchema(current)}
              configuration={securityToForm(current)}
              isSaving={save.isPending}
              isFirstTime={false}
              onSave={(form) =>
                void save.mutateAsync(securityToServer(current, form)).then(
                  () => {
                    if ((form.allowedCorsOrigins ?? '') !== (current.allowedCorsOrigins ?? ''))
                      needsRestartFor('Security')
                    toast.success('Saved')
                  },
                  (problem: Error) => toast.error('Couldn’t save', { description: problem.message })
                )
              }
            />
          </Suspense>
        )
      }
    </Loaded>
  )
}
