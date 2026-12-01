import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { openIsolatedPage, prepareIsolatedPage } from './support/isolated-session';

const origin = `http://127.0.0.1:${process.env.GEOGESTOR_E2E_WEB_PORT}`;
const searchViews = [
  ['/clientes', '#client-search', 'client-filter-panel'],
  ['/crm', 'input[name="crm-search"]', 'crm-funnel-filters'],
  ['/crm?view=leads', '#lead-search'],
  ['/orcamentos', '#budget-query', 'budget-filter-panel'],
  ['/projetos?visualizacao=lista', '#project-search', 'project-filter-panel'],
  ['/ambiental', 'input[name="buscaAmbiental"]'],
  ['/ambiental?tab=licenciamento', '#license-search'],
  ['/financeiro?tab=pagar', 'input[aria-label="Buscar contas a pagar"]'],
  ['/financeiro?tab=faturas', 'input[aria-label="Buscar contas a receber"]'],
  ['/calendario', '#calendar-search'],
  ['/tarefas', '#task-search', 'task-advanced-filters'],
  ['/cadastros', 'input[name="auxiliaryRegistrationSearch"]'],
  ['/propriedades', '#property-search'],
  ['/importacao/esquemas', '#schema-search'],
  ['/configuracoes', '#settings-search'],
  ['/ajuda', '#help-search'],
] as const;

async function expectStandardControl(control: Locator) {
  await expect(control).toHaveCSS('height', '44px');
  await expect(control).toHaveCSS('font-size', '14px');
  await expect(control).toHaveCSS('border-top-left-radius', '12px');
}

test.beforeAll(async () => {
  const fixture = process.env.GEOGESTOR_E2E_ROOT;
  if (!fixture || !path.resolve(fixture).startsWith(path.resolve('scratch/commercial-e2e') + path.sep)) {
    throw new Error('Banco fictício isolado obrigatório');
  }
  const requireApi = createRequire(path.resolve('apps/api/package.json'));
  const db = requireApi('@libsql/client').createClient({ url: `file:${path.join(fixture, 'geogestor.db')}` });
  try {
    await db.batch([
      {
        sql: "insert or ignore into clientes (id, nome, tipo_pessoa, situacao) values (?,?,'PF','Ativo')",
        args: ['5224c08e-0c0a-4a9c-aab2-a5f192cf8d31', 'EXEMPLO FICTÍCIO — Cliente dos filtros'],
      },
      {
        sql: "insert or ignore into projetos (id, cliente_id, nome, tipo, status) values (?,?,?,'Topografia','Em Andamento')",
        args: ['9327b343-d0fa-4afb-91b3-ddaa589ed126', '5224c08e-0c0a-4a9c-aab2-a5f192cf8d31', 'EXEMPLO FICTÍCIO — Projeto dos filtros'],
      },
    ], 'write');
  } finally {
    db.close();
  }
});

test('busca e filtros mantêm dimensões, ordem e acesso aos controles', async ({ page }) => {
  test.setTimeout(160_000);
  await prepareIsolatedPage(page);
  await page.addInitScript(() => localStorage.setItem('geogestor_theme', innerWidth <= 390 ? 'dark' : 'light'));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/))/, (route) => route.abort());

  for (const [width, theme] of [[1440, 'light'], [390, 'dark']] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, selector, panelId] of searchViews) {
      await test.step(`${width} px · ${theme} · ${route}`, async () => {
        await openIsolatedPage(page, origin + route);
        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/);
        const search = page.locator(selector);
        await expectStandardControl(search);
        const box = await search.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);

        const position = await search.evaluate((input) => {
          const toolbar = input.closest('.geo-filter-bar');
          const tablist = [...document.querySelectorAll('main nav, main [role="tablist"]')]
            .filter((nav) => nav.getBoundingClientRect().height && !nav.contains(input)
              && Boolean(nav.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1);
          const row = input.closest('.geo-filter-bar')?.querySelector(':scope > .flex');
          return {
            belowNavigation: !tablist || input.getBoundingClientRect().top >= tablist.getBoundingClientRect().bottom,
            overflow: toolbar ? toolbar.scrollWidth - toolbar.clientWidth : 0,
            gap: row ? getComputedStyle(row).columnGap : null,
          };
        });
        expect(position.belowNavigation).toBe(true);
        expect(position.overflow).toBeLessThanOrEqual(1);
        if (position.gap !== null) expect(position.gap).toBe('8px');

        if (panelId) {
          const toggle = page.locator(`button[aria-controls="${panelId}"]`);
          await expectStandardControl(toggle);
          await toggle.click();
          const panel = page.locator(`#${panelId}`);
          await expect(panel).toBeVisible();
          expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
        }
        const toolbar = search.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " geo-filter-bar ")][1]');
        const filters = toolbar.locator('button[role="combobox"]:visible, [role="combobox"].geo-dropdown-trigger:visible, button.geo-date-trigger:visible');
        for (const control of await filters.all()) await expectStandardControl(control);

        if (route === '/financeiro?tab=pagar') {
          const bar = page.getByRole('region', { name: 'Busca e filtros de contas a pagar' });
          await expect(filters).toHaveCount(8);
          for (const control of await filters.all()) {
            const bounds = await control.boundingBox();
            expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
          }
          await search.fill('EXEMPLO');
          await expect(search).toBeFocused();
          await bar.getByRole('button', { name: 'Limpar', exact: true }).click();
          await expect(search).toHaveValue('');
        }
      });
    }
  }
});
