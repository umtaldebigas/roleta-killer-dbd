import { expect, test } from '@playwright/test'
import { createBrowserBackend } from './browser-backend.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const queue = page => page.getByRole('list', { name: 'Fila pendente' }).getByRole('listitem')
const queueNames = page => queue(page).locator('strong').allTextContents()

async function login(page, backend, email) {
  await page.goto('/')
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await button(page, 'Enviar código').click()
  await expect(page.getByText('Código enviado. Confira seu e-mail.')).toBeVisible()
  await page.getByLabel('Código de acesso').fill(await backend.codeFor(email))
  await button(page, 'Entrar').click()
}

async function addPlayer(page, name) {
  await page.getByLabel('Nome do participante').fill(name)
  await button(page, 'Adicionar').click()
  await expect(button(page, `Editar ${name}`)).toBeVisible()
}

async function invite(page, email) {
  await button(page, 'Convites').click()
  await page.getByLabel('E-mail do convite').fill(email)
  await button(page, 'Cadastrar convite').click()
  await expect(page.getByText(email, { exact: true })).toBeVisible()
}

function holdNext(page, procedure, predicate = () => true) {
  const intercepted = Promise.withResolvers()
  const released = Promise.withResolvers()
  const pattern = `**/rest/v1/rpc/${procedure}`
  const handler = async route => {
    if (route.request().method() !== 'POST' || !predicate(route.request().postDataJSON())) return route.fallback()
    intercepted.resolve(route.request().postDataJSON())
    await released.promise
    await route.fallback()
  }
  return {
    setup: page.route(pattern, handler),
    intercepted: intercepted.promise,
    release: released.resolve,
  }
}

test('celular · acesso, dois clientes, fila concorrente, retomada, desfazer e placar', async ({ browser }, info) => {
  const backend = await createBrowserBackend()
  const contexts = []
  async function phone(storageState) {
    const context = await browser.newContext({ ...info.project.use, viewport: { width: 360, height: 800 }, storageState })
    contexts.push(context)
    await backend.attach(context)
    return context
  }

  try {
    const firstContext = await phone()
    const first = await firstContext.newPage()
    const second = await (await phone()).newPage()
    const outsider = await (await phone()).newPage()
    await login(first, backend, backend.emails[0])
    await expect(first.getByRole('heading', { name: 'Preparar sessão' })).toBeVisible()
    await expect(button(first, 'Fazer primeiro giro')).toBeDisabled()
    await addPlayer(first, 'Haru')
    await expect(button(first, 'Fazer primeiro giro')).toBeDisabled()
    for (const name of ['Joy', 'Wector', 'Lia', 'Ari']) await addPlayer(first, name)
    await button(first, 'Remover Ari').click()
    await expect(button(first, 'Editar Ari')).toHaveCount(0)
    await first.getByRole('radio', { name: /Sortear a cada rodada/ }).click()
    await expect(button(first, 'Fazer primeiro giro')).toBeEnabled()

    await invite(first, backend.emails[1])
    await login(second, backend, backend.emails[1])
    await expect(second.getByRole('heading', { name: 'Preparar sessão' })).toBeVisible()
    await invite(second, 'convite-adicional@example.com')
    await expect(first.getByText('convite-adicional@example.com', { exact: true })).toBeVisible()
    await login(outsider, backend, backend.emails[2])
    await expect(outsider.getByRole('heading', { name: 'Convite necessário' })).toBeVisible()

    await expect(first.getByText('Ao vivo', { exact: true })).toBeVisible()
    await expect(second.getByText('Ao vivo', { exact: true })).toBeVisible()
    const delayedStart = holdNext(second, 'start_session')
    await delayedStart.setup
    await button(second, 'Fazer primeiro giro').click()
    await delayedStart.intercepted
    await button(first, 'Fazer primeiro giro').click()
    await expect(queue(first)).toHaveCount(4)
    await expect(queue(second)).toHaveCount(4)
    delayedStart.release()
    await expect(second.getByText(/a vez ou o estado da sessão mudou/i)).toBeVisible()
    const original = await queueNames(first)
    expect(original.toSorted()).toEqual(['Haru', 'Joy', 'Lia', 'Wector'])
    expect(await queueNames(second)).toEqual(original)
    await expect(first.getByRole('heading', { name: original[0], exact: true })).toBeVisible()
    await expect(queue(first).nth(1)).toContainText(original[1])
    expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await first.screenshot({ path: info.outputPath('sessao-celular.png'), fullPage: true })

    const delayedSkip = holdNext(second, 'queue_action', body => body.p_action === 'skip')
    await delayedSkip.setup
    await button(second, 'Pular a vez').click()
    const stale = await delayedSkip.intercepted
    expect(stale.p_version).toBe(1)
    await button(first, 'Registrar 2 eliminações').click()
    await expect(queue(first)).toHaveCount(3)
    delayedSkip.release()
    await expect(second.getByText(/a vez ou o estado da sessão mudou/i)).toBeVisible()
    await expect(queue(second)).toHaveCount(3)
    expect(await queueNames(second)).toEqual(original.slice(1))

    await button(second, 'Placar').click()
    await expect(second.getByRole('row', { name: `${original[0]} 0 1 0` })).toBeVisible()
    const saved = await firstContext.storageState()
    await firstContext.close()
    const resumed = await (await phone(saved)).newPage()
    await resumed.goto('/')
    await expect(queue(resumed)).toHaveCount(3)
    await expect(button(resumed, 'Desfazer último registro')).toBeVisible()
    for (let remaining = 3; remaining >= 2; remaining--) {
      await button(resumed, 'Avançar sem registrar').click()
      await expect(queue(resumed)).toHaveCount(remaining - 1)
    }
    await button(resumed, 'Registrar 4 eliminações').click()
    await expect(button(resumed, 'Sortear próxima rodada')).toBeVisible()
    await resumed.reload()
    await expect(button(resumed, 'Sortear próxima rodada')).toBeVisible()
    await expect(button(resumed, 'Desfazer último registro')).toBeVisible()

    await button(resumed, 'Adicionar partida').click()
    await resumed.getByLabel('Killer', { exact: true }).selectOption({ label: 'Ari (fora da lista)' })
    await resumed.getByLabel('Eliminações', { exact: true }).selectOption('2')
    await button(resumed, 'Salvar partida antiga').click()
    await expect(resumed.getByText('Partida antiga adicionada.')).toBeVisible()
    await button(resumed, 'Desfazer último registro').click()
    await expect(resumed.getByRole('heading', { name: original[3], exact: true })).toBeVisible()
    await button(resumed, 'Histórico').click()
    await expect(resumed.getByText('Ari', { exact: true })).toBeVisible()
    await expect(resumed.getByText('4 eliminações', { exact: true })).toHaveCount(0)
    await button(resumed, 'Placar').click()
    await expect(resumed.getByRole('row', { name: 'Ari 0 1 0' })).toBeVisible()
    await button(resumed, 'Encerrar sessão').click()
    await button(resumed, 'Confirmar encerramento').click()
    await expect(second.getByRole('heading', { name: 'Preparar sessão' })).toBeVisible()
    await expect(button(second, 'Editar Ari')).toHaveCount(0)
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()))
    await backend.close()
  }
})
