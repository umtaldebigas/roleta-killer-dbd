import { expect, test } from '@playwright/test'
import { createBrowserBackend } from './browser-backend.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const queue = page => page.getByRole('list', { name: 'Fila pendente' }).getByRole('listitem')
const queueNames = page => queue(page).locator('strong').allTextContents()

async function login(page, backend, account) {
  await page.goto('/')
  if (backend.accounts) return
  if (account === 0) {
    await button(page, 'Entrar com Discord').click()
    return
  }
  const password = 'Password-for-browser-test-42!'
  await button(page, 'Criar conta').click()
  await page.getByLabel('E-mail', { exact: true }).fill(backend.emails[account])
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await button(page, 'Criar conta').click()
  await expect(page.getByText(/Abra o link de confirmação/)).toBeVisible()
  await button(page, 'Voltar para entrar').click()
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await button(page, 'Entrar com e-mail').click()
}

async function addPlayer(page, name) {
  await page.getByLabel('Nome do participante').fill(name)
  await button(page, 'Adicionar').click()
  await expect(button(page, `Editar ${name}`)).toBeVisible()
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
  async function phone(account, storageState = backend.accounts?.[account]?.storageState) {
    const context = await browser.newContext({ ...info.project.use, viewport: { width: 360, height: 800 }, storageState })
    contexts.push(context)
    await backend.attach(context, backend.emails[account])
    return context
  }

  try {
    const firstContext = await phone(0)
    const first = await firstContext.newPage()
    const second = await (await phone(1)).newPage()
    if (!backend.accounts) {
      await first.goto('/')
      await expect(button(first, 'Entrar com Discord')).toBeVisible()
      await first.screenshot({ path: info.outputPath('login-celular.png'), scale: 'css' })
    }
    await login(first, backend, 0)
    await expect(first.getByRole('heading', { name: 'Ao redor da fogueira' })).toBeVisible()
    await expect(button(first, 'Sortear')).toBeDisabled()
    await addPlayer(first, 'Haru')
    await expect(button(first, 'Sortear')).toBeDisabled()
    for (const name of ['Joy', 'Wector', 'Lia', 'Ari']) await addPlayer(first, name)
    await button(first, 'Remover Ari').click()
    await expect(button(first, 'Editar Ari')).toHaveCount(0)
    await first.getByRole('radio', { name: /Sortear a cada rodada/ }).click()
    await expect(button(first, 'Sortear')).toBeEnabled()

    await login(second, backend, 1)
    await expect(second.getByRole('heading', { name: 'Ao redor da fogueira' })).toBeVisible()
    await expect(button(second, 'Editar Haru')).toBeVisible()
    await expect(button(second, 'Convites')).toHaveCount(0)

    await expect(first.getByText('Ao vivo', { exact: true })).toBeVisible()
    await expect(second.getByText('Ao vivo', { exact: true })).toBeVisible()
    await first.screenshot({ path: info.outputPath('sorteio-celular.png'), fullPage: true })
    await first.setViewportSize({ width: 1440, height: 900 })
    expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(1440)
    await first.screenshot({ path: info.outputPath('sorteio-desktop.png'), fullPage: true })
    await first.setViewportSize({ width: 360, height: 800 })
    const delayedStart = holdNext(second, 'start_session')
    await delayedStart.setup
    await button(second, 'Sortear').click()
    await delayedStart.intercepted
    await button(first, 'Sortear').click()
    await expect(button(first, 'Ver a rodada')).toBeEnabled()
    await expect(first.locator('.draw-status')).toHaveText((await queueNames(second))[0])
    await first.screenshot({ path: info.outputPath('sorteado-celular.png'), fullPage: true })
    await button(first, 'Ver a rodada').click()
    await expect(queue(first)).toHaveCount(4)
    await expect(queue(second)).toHaveCount(4)
    delayedStart.release()
    await expect(second.getByText(/a vez ou o estado da sessão mudou/i)).toBeVisible()
    const original = await queueNames(first)
    expect(original.toSorted()).toEqual(['Haru', 'Joy', 'Lia', 'Wector'])
    expect(await queueNames(second)).toEqual(original)
    await expect(first.getByRole('heading', { name: original[0], exact: true })).toBeVisible()
    await expect(queue(first).nth(1)).toContainText(original[1])
    await first.getByLabel('Assassino jogado').selectOption({ label: 'A Caçadora' })
    const portrait = second.getByRole('img', { name: 'A Caçadora' })
    await expect(portrait).toBeVisible()
    await expect(portrait).toHaveAttribute('src', '/dbd/artes/huntress.webp')
    await expect.poll(() => portrait.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
    await second.reload()
    await expect(second.getByLabel('Assassino jogado')).toHaveValue('huntress')
    await expect(second.getByText('Ao vivo', { exact: true })).toBeVisible()
    expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await first.screenshot({ path: info.outputPath('sessao-celular.png'), fullPage: true })
    await first.setViewportSize({ width: 1440, height: 900 })
    await first.screenshot({ path: info.outputPath('sessao-desktop.png'), scale: 'css' })
    for (const width of [320, 390, 768, 920]) {
      await first.setViewportSize({ width, height: 820 })
      expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
    await first.setViewportSize({ width: 360, height: 800 })
    await button(first, 'Histórico').click()
    await expect(first.getByRole('heading', { name: 'Julgamentos anteriores' })).toBeInViewport()
    await button(first, 'Sessão').click()
    await expect(first.locator('.turn-identity')).toBeInViewport()

    const delayedSkip = holdNext(second, 'queue_action', body => body.p_action === 'skip')
    await delayedSkip.setup
    await button(second, 'Pular a vez').click()
    const stale = await delayedSkip.intercepted
    expect(stale.p_version).toBe(2)
    await button(first, 'Registrar 2 eliminações').click()
    await expect(queue(first)).toHaveCount(3)
    delayedSkip.release()
    await expect(second.getByText(/a vez ou o estado da sessão mudou/i)).toBeVisible()
    await expect(queue(second)).toHaveCount(3)
    expect(await queueNames(second)).toEqual(original.slice(1))
    await expect(second.getByLabel('Assassino jogado')).toHaveValue('')
    const match = second.getByRole('listitem').filter({ hasText: 'A Caçadora' })
    await expect(match).toContainText(original[0])
    await expect(match.locator('img')).toHaveAttribute('src', '/dbd/killers/huntress.webp')

    const peerMatch = first.getByRole('listitem').filter({ hasText: 'A Caçadora' })
    const edit = button(match, `Editar partida de ${original[0]}`)
    await edit.click()
    await expect(match.getByLabel('Assassino jogado')).toHaveValue('huntress')
    await expect(match.getByLabel('Eliminações')).toHaveValue('2')
    await match.getByLabel('Eliminações').selectOption('0')
    await button(match, 'Cancelar').click()
    await expect(match).toContainText('2 eliminações')
    await edit.click()
    await match.getByLabel('Assassino jogado').selectOption('trapper')
    await match.getByLabel('Eliminações').selectOption('1')
    expect(await second.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await button(match, 'Salvar alterações').click()
    const updated = first.getByRole('listitem').filter({ hasText: 'O Caçador' })
    await expect(peerMatch).toHaveCount(0)
    await expect(updated).toContainText('1 eliminação')
    await expect(updated).toContainText('Derrota')
    await expect(updated.locator('img')).toHaveAttribute('src', '/dbd/killers/trapper.webp')
    await button(second, 'Placar').click()
    await expect(second.getByRole('row', { name: `${original[0]} 0 0 1` })).toBeVisible()
    const saved = await firstContext.storageState()
    await firstContext.close()
    const resumed = await (await phone(0, saved)).newPage()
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
    await expect(resumed.locator('.results > div')).toHaveCount(2)
    await expect(resumed.locator('.results')).toContainText(original[3])
    await resumed.screenshot({ path: info.outputPath('rodada-celular.png'), scale: 'css' })
    await resumed.setViewportSize({ width: 1440, height: 900 })
    await resumed.screenshot({ path: info.outputPath('rodada-desktop.png'), scale: 'css' })
    await resumed.setViewportSize({ width: 360, height: 800 })
    await expect(button(resumed, 'Desfazer último registro')).toBeVisible()

    await button(resumed, 'Adicionar partida').click()
    await resumed.getByLabel('Jogador', { exact: true }).selectOption({ label: 'Ari (fora da lista)' })
    await resumed.getByLabel('Eliminações', { exact: true }).selectOption('2')
    await resumed.getByLabel('Assassino jogado').selectOption({ label: 'A Draga' })
    await button(resumed, 'Salvar partida antiga').click()
    await expect(resumed.getByText('Partida antiga adicionada.')).toBeVisible()
    await button(resumed, 'Desfazer último registro').click()
    await expect(resumed.getByRole('heading', { name: original[3], exact: true })).toBeVisible()
    await button(resumed, 'Histórico').click()
    await expect(resumed.getByRole('listitem').filter({ hasText: 'A Draga' })).toContainText('Ari')
    await expect(resumed.getByText('4 eliminações', { exact: true })).toHaveCount(0)
    await button(resumed, 'Placar').click()
    await expect(resumed.getByRole('row', { name: 'Ari 0 1 0' })).toBeVisible()
    await button(resumed, 'Registrar 4 eliminações').click()
    await button(resumed, 'Sortear próxima rodada').click()
    await expect(button(resumed, 'Ver a rodada')).toBeEnabled()
    await expect(queue(second)).toHaveCount(4)
    await expect(resumed.locator('.draw-status')).toHaveText((await queueNames(second))[0])
    await button(resumed, 'Ver a rodada').click()
    await expect(resumed.getByRole('heading', { name: 'Rodada 2' })).toBeVisible()
    await button(resumed, 'Encerrar sessão').click()
    await button(resumed, 'Confirmar encerramento').click()
    await expect(second.getByRole('heading', { name: 'Ao redor da fogueira' })).toBeVisible()
    await expect(button(second, 'Editar Ari')).toHaveCount(0)
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()))
    await backend.close()
  }
})

test('arte da vez independente do histórico e retrato de reserva', async ({ page, context }) => {
  test.skip(process.env.E2E_LIVE === '1', 'Usa o banco de testes descartável')
  const backend = await createBrowserBackend()
  try {
    await backend.attach(context, backend.emails[0])
    await login(page, backend, 0)
    await addPlayer(page, 'Bigas')
    await addPlayer(page, 'Joy')
    await page.getByRole('radio', { name: /Mesma ordem/ }).click()
    await button(page, 'Sortear').click()
    await button(page, 'Ver a rodada').click()
    const select = page.getByLabel('Assassino jogado')
    const art = page.locator('.turn-portrait')
    await select.selectOption('demogorgon')
    await expect(art).toHaveAttribute('src', '/dbd/artes/demogorgon.webp')
    await expect(art).toHaveCSS('object-fit', 'contain')
    await button(page, 'Registrar 2 eliminações').click()
    await expect(page.locator('.history img')).toHaveAttribute('src', '/dbd/killers/demogorgon.webp')

    await page.route('**/dbd/artes/trapper.webp', route => route.fulfill({ status: 404 }))
    await select.selectOption('trapper')
    await expect(art).toHaveAttribute('src', '/dbd/killers/trapper.webp')
    await expect.poll(() => art.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
    await page.route('**/dbd/artes/nurse.webp', route => route.fulfill({ path: 'public/dbd/cover.webp' }))
    await select.selectOption('nurse')
    await expect(art).toHaveAttribute('src', '/dbd/artes/nurse.webp')
    await expect.poll(() => art.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
    await expect(art).toHaveCSS('object-fit', 'cover')
    await expect(page.locator('.history img')).toHaveAttribute('src', '/dbd/killers/demogorgon.webp')
  } finally {
    await backend.close()
  }
})
